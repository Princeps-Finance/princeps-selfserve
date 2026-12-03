import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Subject, firstValueFrom, timeout } from 'rxjs';
import { z } from 'zod/mini';
import { apiOrigin } from '../../../core/api-origin';
import { parseApiResponse } from '../../apply/data-access/api-response';
import { logWarn } from '../log';
import type {
  AccountLookupResult,
  Bank,
  EligibilityCheckInput,
  EligibilityCheckResult,
  LiquidateInput,
  LoanAccount,
  LoanAccountDetail,
  LoanDocument,
  PayLoanInput,
  PayResult,
  Payment,
  PaymentIntent,
  PaymentMethodCard,
  PaymentStatusResult,
  PayoffQuote,
  Profile,
  ProfileSave,
  ProfileUpdate,
  TopUpInput,
  TopUpResult,
  Wallet,
  WalletTransaction,
} from './account-contract';
import {
  AccountLookupResultSchema,
  BankSchema,
  CodeSentSchema,
  ContactOptionSchema,
  CustomerSchema,
  EligibilityCheckResultSchema,
  LoanAccountDetailSchema,
  LoanAccountSchema,
  LoanDocumentSchema,
  PasskeyChallengeSchema,
  PasskeyCreationSchema,
  PasskeySchema,
  PaymentIntentSchema,
  PaymentMethodCardSchema,
  PaymentSchema,
  PaymentStatusResultSchema,
  PayoffQuoteSchema,
  PayResultSchema,
  ProfileSchema,
  TopUpResultSchema,
  TrustedDeviceSchema,
  WalletSchema,
  WalletTransactionSchema,
} from './account-schemas';
import { NG_BANKS } from './banks';
import {
  createPasskey,
  getPasskeyAssertion,
  passkeysSupported,
  proofFrom,
} from '../passkey/webauthn';
import type {
  AccountApi,
  CodeCheck,
  CodeDestination,
  CodeRequest,
  ContactLookup,
  Customer,
  Passkey,
  PasskeyResult,
  TrustedDevice,
} from './account-api';

const TIMEOUT_MS = 15_000;

interface Reply<T> {
  ok: boolean;
  status: number;
  /** The reply, checked against its schema (also read from a 4xx body, where the server explains a refusal). Null when it does not match. */
  data: T | null;
  /** A refusal's own fields (`status`, `retryAfterSeconds`), unchecked: callers read them through `refusal()`. */
  error: unknown;
}

interface CallOptions {
  body?: unknown;
  /** Reads are tried once more on a dropped connection or a server error; actions never are. */
  retry?: boolean;
  idempotencyKey?: string;
}

const RefusalSchema = z.object({
  status: z.optional(z.string()),
  retryAfterSeconds: z.optional(z.number()),
});
const CodeCheckSchema = z.object({
  status: z.optional(z.string()),
  customer: z.optional(CustomerSchema),
  retryAfterSeconds: z.optional(z.number()),
});
const CustomerReplySchema = z.object({ customer: CustomerSchema });
const NoBody = z.unknown();

/** Calls made before there is a session (options, codes, device and passkey sign-in). Their 401s are about the code, not a session. */
const SIGN_IN_PATHS = '/api/account/sign-in/';

/** The response header the API sets on a successful sign-in (see `POST /api/account/sign-in/verify` in the live Swagger). */
const SESSION_TOKEN_HEADER = 'x-account-session-token';

const asObject = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/**
 * The fields inside a refusal, whichever way the API wraps them: bare, in the `{ statusCode, data }` envelope, or beside an
 * `{ error: { code, message } }` object.
 */
function refusalBody(raw: unknown): unknown {
  const body = asObject(raw);
  if (!body) return raw;
  return { ...body, ...asObject(body['error']), ...asObject(body['data']) };
}

/**
 * The real client for the customer account. Every call goes to `${NG_APP_API_BASE_URL}/api/account/*`.
 *
 * The session: the API answers a sign-in with an `x-account-session-token` header and accepts it back as `Authorization: Bearer`.
 * When the API exposes that header to the browser, the token is held here in memory only (like the application's resume token):
 * never in storage, gone on reload or sign-out. When the API instead sets an httpOnly cookie, `credentials: 'include'` sends it.
 * Either way nothing is written to the device. Every reply is checked against its schema; one that does not match counts as the
 * service being unavailable.
 */
@Injectable({ providedIn: 'root' })
export class HttpAccountApi implements AccountApi {
  private readonly http = inject(HttpClient);
  private sessionToken: string | null = null;
  private readonly ended = new Subject<void>();
  readonly sessionEnded = this.ended.asObservable();

  private async call<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    schema: z.ZodMiniType<T>,
    options: CallOptions = {},
  ): Promise<Reply<T>> {
    const attempts = options.retry ? 2 : 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false)
        return { ok: false, status: 0, data: null, error: null };
      try {
        const res = await firstValueFrom(
          this.http
            .request<unknown>(method, `${apiOrigin()}${path}`, {
              body: options.body,
              observe: 'response',
              headers: {
                ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
                ...this.authorization(),
              },
              credentials: 'include',
              cache: 'no-store',
              redirect: 'error',
            })
            .pipe(timeout(TIMEOUT_MS)),
        );
        const token = res.headers.get(SESSION_TOKEN_HEADER);
        if (token) this.sessionToken = token;
        try {
          return {
            ok: true,
            status: res.status,
            data: parseApiResponse(res.body, schema),
            error: null,
          };
        } catch (err) {
          logWarn(`unexpected reply: ${method} ${path}`, err);
          return { ok: false, status: 0, data: null, error: null };
        }
      } catch (err) {
        if (err instanceof HttpErrorResponse && err.status > 0 && err.status < 500) {
          // 401 from a call that needs a session: it ended (idle 15 minutes, hard limit, or signed out elsewhere). Forget the token
          // and say so, so the screens sign out too. On the sign-in calls a 401 only means a wrong code.
          if (err.status === 401 && !path.startsWith(SIGN_IN_PATHS)) this.endSession();
          const error = refusalBody(err.error);
          const parsed = schema.safeParse(error);
          return {
            ok: false,
            status: err.status,
            data: parsed.success ? parsed.data : null,
            error,
          };
        }
        logWarn(`request failed: ${method} ${path}`, err);
      }
      if (attempt === 0 && options.retry) await new Promise((resolve) => setTimeout(resolve, 700));
    }
    return { ok: false, status: 0, data: null, error: null };
  }

  private refusal(r: Reply<unknown>): z.infer<typeof RefusalSchema> {
    const parsed = RefusalSchema.safeParse(r.error);
    return parsed.success ? parsed.data : {};
  }

  async getContactOptions(bvn: string): Promise<ContactLookup> {
    const r = await this.call(
      'POST',
      '/api/account/sign-in/options',
      z.object({
        options: z.array(ContactOptionSchema),
        canAddAlternative: z.optional(z.boolean()),
      }),
      { body: { bvn } },
    );
    if (r.status === 404) return { status: 'not-found' };
    if (!r.ok || !r.data) return { status: 'service-down' };
    return {
      status: 'ok',
      options: r.data.options,
      canAddAlternative: r.data.canAddAlternative === true,
    };
  }

  async requestCode(bvn: string, destination?: CodeDestination): Promise<CodeRequest> {
    return this.asCodeRequest(
      await this.call('POST', '/api/account/sign-in/code', CodeSentSchema, {
        body: { bvn, ...(destination ? { destination } : {}) },
      }),
      true,
    );
  }

  private asCodeRequest(r: Reply<z.infer<typeof CodeSentSchema>>, bvnLookup: boolean): CodeRequest {
    if (r.status === 404) return { status: bvnLookup ? 'not-found' : 'rejected' };
    if (r.status === 403 || r.status === 422) return { status: 'rejected' };
    if (!r.ok || !r.data) return { status: 'service-down' };
    return {
      status: 'sent',
      target: r.data.target,
      expiresInSeconds: r.data.expiresInSeconds ?? 300,
    };
  }

  async verifyCode(bvn: string, code: string, rememberDevice = false): Promise<CodeCheck> {
    return this.asCheck(
      await this.call('POST', '/api/account/sign-in/verify', CodeCheckSchema, {
        body: { bvn, code, rememberDevice },
      }),
    );
  }

  private asCheck(r: Reply<z.infer<typeof CodeCheckSchema>>): CodeCheck {
    if (r.ok && r.data?.customer) return { status: 'ok', customer: r.data.customer };
    const refused = this.refusal(r);
    // The live API answers expired with 410 and locked with 423, each with a `status` in the body.
    if (refused.status === 'expired' || r.status === 410) return { status: 'expired' };
    if (refused.status === 'locked' || r.status === 423)
      return { status: 'locked', retryAfterSeconds: refused.retryAfterSeconds ?? 60 };
    if (r.status === 400 || r.status === 401 || refused.status === 'wrong')
      return { status: 'wrong' };
    return { status: 'service-down' };
  }

  async getTrustedDevice(): Promise<TrustedDevice | null> {
    const r = await this.call(
      'GET',
      '/api/account/sign-in/device',
      z.object({ device: z.optional(z.nullable(TrustedDeviceSchema)) }),
    );
    return r.ok && r.data?.device ? r.data.device : null;
  }

  async requestDeviceCode(contactId: string): Promise<CodeRequest> {
    return this.asCodeRequest(
      await this.call('POST', '/api/account/sign-in/device/code', CodeSentSchema, {
        body: { contactId },
      }),
      false,
    );
  }

  async verifyDeviceCode(code: string): Promise<CodeCheck> {
    return this.asCheck(
      await this.call('POST', '/api/account/sign-in/device/verify', CodeCheckSchema, {
        body: { code },
      }),
    );
  }

  async forgetDevice(): Promise<void> {
    await this.call('POST', '/api/account/device/forget', NoBody, { body: {} });
  }

  async signInWithPasskey(): Promise<PasskeyResult<Customer>> {
    if (!passkeysSupported()) return { status: 'unsupported' };
    const o = await this.call(
      'POST',
      '/api/account/sign-in/passkey/options',
      PasskeyChallengeSchema,
      { body: {} },
    );
    if (!o.ok || !o.data) return { status: 'service-down' };
    const assertion = await getPasskeyAssertion({ challenge: o.data.challenge });
    if (!assertion) return { status: 'cancelled' };
    const v = await this.call('POST', '/api/account/sign-in/passkey/verify', CustomerReplySchema, {
      body: { challengeId: o.data.challengeId, assertion },
    });
    return v.ok && v.data ? { status: 'ok', value: v.data.customer } : { status: 'service-down' };
  }

  async getPasskeyProof(): Promise<string | null> {
    if (!passkeysSupported()) return null;
    const o = await this.call(
      'POST',
      '/api/account/step-up/passkey/options',
      PasskeyChallengeSchema,
      { body: {} },
    );
    if (!o.ok || !o.data?.allowIds?.length) return null;
    const a = await getPasskeyAssertion({ challenge: o.data.challenge, allowIds: o.data.allowIds });
    return a ? proofFrom(a, o.data.challengeId) : null;
  }

  async listPasskeys(): Promise<Passkey[]> {
    const r = await this.call(
      'GET',
      '/api/account/passkeys',
      z.object({ passkeys: z.array(PasskeySchema) }),
      { retry: true },
    );
    if (!r.ok || !r.data) throw new Error('passkeys unavailable');
    return r.data.passkeys;
  }

  async addPasskey(name: string, code: string): Promise<PasskeyResult<Passkey>> {
    if (!passkeysSupported()) return { status: 'unsupported' };
    const o = await this.call('POST', '/api/account/passkeys/options', PasskeyCreationSchema, {
      body: {},
    });
    if (!o.ok || !o.data) return { status: 'service-down' };
    const made = await createPasskey({
      challenge: o.data.challenge,
      userId: o.data.userId,
      userName: o.data.userName ?? '',
      displayName: o.data.displayName ?? '',
      excludeIds: o.data.excludeIds,
    });
    if (!made) return { status: 'cancelled' };
    const v = await this.call(
      'POST',
      '/api/account/passkeys',
      z.object({ passkey: PasskeySchema }),
      { body: { challengeId: o.data.challengeId, name, credential: made, code } },
    );
    return v.ok && v.data ? { status: 'ok', value: v.data.passkey } : { status: 'service-down' };
  }

  /** The confirmation code goes in the body, never the address: addresses end up in logs (AUTH.md). */
  async removePasskey(id: string, code: string): Promise<boolean> {
    return (
      await this.call('DELETE', `/api/account/passkeys/${encodeURIComponent(id)}`, NoBody, {
        body: { code },
      })
    ).ok;
  }

  async session(): Promise<Customer | null> {
    const r = await this.call(
      'GET',
      '/api/account/session',
      z.object({ customer: z.optional(z.nullable(CustomerSchema)) }),
    );
    return r.ok && r.data?.customer ? r.data.customer : null;
  }

  async signOut(): Promise<void> {
    try {
      await this.call('POST', '/api/account/sign-out', NoBody, { body: {} });
    } finally {
      this.sessionToken = null;
    }
  }

  async listLoans(): Promise<LoanAccount[]> {
    const r = await this.call(
      'GET',
      '/api/account/loans',
      z.object({ loans: z.array(LoanAccountSchema) }),
      { retry: true },
    );
    if (!r.ok || !r.data) throw new Error('loans unavailable');
    return r.data.loans;
  }

  async getLoan(id: string): Promise<LoanAccountDetail | null> {
    const r = await this.call(
      'GET',
      `/api/account/loans/${encodeURIComponent(id)}`,
      z.object({ loan: LoanAccountDetailSchema }),
      { retry: true },
    );
    if (r.status === 404) return null;
    if (!r.ok || !r.data) throw new Error('loan unavailable');
    return r.data.loan;
  }

  async listPayments(): Promise<Payment[]> {
    const r = await this.call(
      'GET',
      '/api/account/payments',
      z.object({ payments: z.array(PaymentSchema) }),
      { retry: true },
    );
    if (!r.ok || !r.data) throw new Error('payments unavailable');
    return r.data.payments;
  }

  async requestStepUp(): Promise<string | null> {
    const r = await this.call('POST', '/api/account/step-up', z.object({ target: z.string() }), {
      body: {},
    });
    return r.ok && r.data ? r.data.target : null;
  }

  /** The bearer token, when the API gave one this visit. (In cookie mode there is none and the cookie goes on its own.) */
  private authorization(): Record<string, string> {
    return this.sessionToken ? { Authorization: `Bearer ${this.sessionToken}` } : {};
  }

  private endSession(): void {
    this.sessionToken = null;
    this.ended.next();
  }

  /**
   * A document is fetched here, not by opening its address in a tab: a new tab would carry the cookie but never the bearer token,
   * so in token mode it would be refused.
   */
  async getDocument(id: string): Promise<Blob> {
    try {
      return await firstValueFrom(
        this.http
          .get(`${apiOrigin()}/api/account/documents/${encodeURIComponent(id)}`, {
            responseType: 'blob',
            headers: this.authorization(),
            credentials: 'include',
            cache: 'no-store',
            redirect: 'error',
          })
          .pipe(timeout(TIMEOUT_MS)),
      );
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 401) this.endSession();
      logWarn('document unavailable', err);
      throw new Error('document unavailable');
    }
  }

  async listLoanDocuments(loanId: string): Promise<LoanDocument[]> {
    const r = await this.call(
      'GET',
      `/api/account/loans/${encodeURIComponent(loanId)}/documents`,
      z.object({ documents: z.array(LoanDocumentSchema) }),
      { retry: true },
    );
    if (!r.ok || !r.data) throw new Error('documents unavailable');
    return r.data.documents;
  }

  /** What a money action answers: its own result when the server gave one, otherwise a plain failure. */
  private asPay(r: Reply<PayResult>): PayResult {
    if (r.data) return r.data;
    return {
      status: 'failed',
      reason: r.status === 401 || r.status === 403 ? 'wrong-code' : 'service-down',
    };
  }

  async payLoan(input: PayLoanInput): Promise<PayResult> {
    const { idempotencyKey, ...body } = input;
    return this.asPay(
      await this.call('POST', '/api/account/payments', PayResultSchema, { body, idempotencyKey }),
    );
  }

  async getPaymentStatus(reference: string): Promise<PaymentStatusResult> {
    const r = await this.call(
      'GET',
      `/api/account/payments/${encodeURIComponent(reference)}/status`,
      PaymentStatusResultSchema,
      { retry: true },
    );
    return r.ok && r.data ? r.data : { status: 'pending' };
  }

  async getPayoffQuote(loanId: string): Promise<PayoffQuote | null> {
    const r = await this.call(
      'POST',
      `/api/account/loans/${encodeURIComponent(loanId)}/payoff-quote`,
      z.object({ quote: PayoffQuoteSchema }),
      { body: {} },
    );
    return r.ok && r.data ? r.data.quote : null;
  }

  async liquidate(input: LiquidateInput): Promise<PayResult> {
    return this.asPay(
      await this.call(
        'POST',
        `/api/account/loans/${encodeURIComponent(input.loanId)}/liquidate`,
        PayResultSchema,
        {
          body: { quoteId: input.quoteId, source: input.source, cardId: input.cardId },
          idempotencyKey: input.idempotencyKey,
        },
      ),
    );
  }

  async getWallet(): Promise<Wallet> {
    const r = await this.call('GET', '/api/account/wallet', z.object({ wallet: WalletSchema }), {
      retry: true,
    });
    if (!r.ok || !r.data) throw new Error('wallet unavailable');
    return r.data.wallet;
  }

  async listWalletTransactions(): Promise<WalletTransaction[]> {
    const r = await this.call(
      'GET',
      '/api/account/wallet/transactions',
      z.object({ transactions: z.array(WalletTransactionSchema) }),
      { retry: true },
    );
    if (!r.ok || !r.data) throw new Error('transactions unavailable');
    return r.data.transactions;
  }

  async topUpWallet(input: TopUpInput): Promise<TopUpResult> {
    const { idempotencyKey, ...body } = input;
    const r = await this.call('POST', '/api/account/wallet/top-up', TopUpResultSchema, {
      body,
      idempotencyKey,
    });
    if (r.data) return r.data;
    return {
      status: 'failed',
      reason: r.status === 401 || r.status === 403 ? 'wrong-code' : 'service-down',
    };
  }

  async listCards(): Promise<PaymentMethodCard[]> {
    const r = await this.call(
      'GET',
      '/api/account/cards',
      z.object({ cards: z.array(PaymentMethodCardSchema) }),
      { retry: true },
    );
    if (!r.ok || !r.data) throw new Error('cards unavailable');
    return r.data.cards;
  }

  async startAddCard(): Promise<PaymentIntent> {
    const r = await this.call(
      'POST',
      '/api/account/cards',
      z.object({ intent: PaymentIntentSchema }),
      { body: {} },
    );
    if (!r.ok || !r.data) throw new Error('card setup unavailable');
    return r.data.intent;
  }

  async completeAddCard(reference: string): Promise<PaymentMethodCard | null> {
    const r = await this.call(
      'POST',
      '/api/account/cards/complete',
      z.object({ card: PaymentMethodCardSchema }),
      { body: { reference } },
    );
    return r.ok && r.data ? r.data.card : null;
  }

  async removeCard(id: string, code: string): Promise<boolean> {
    return (
      await this.call('POST', `/api/account/cards/${encodeURIComponent(id)}/remove`, NoBody, {
        body: { code },
      })
    ).ok;
  }

  async setDefaultCard(id: string): Promise<void> {
    const r = await this.call(
      'POST',
      `/api/account/cards/${encodeURIComponent(id)}/default`,
      NoBody,
      { body: {} },
    );
    if (!r.ok) throw new Error('could not change the default card');
  }

  async getProfile(): Promise<Profile> {
    const r = await this.call('GET', '/api/account/profile', z.object({ profile: ProfileSchema }), {
      retry: true,
    });
    if (!r.ok || !r.data) throw new Error('profile unavailable');
    return r.data.profile;
  }

  async updateProfile(update: ProfileUpdate, code?: string): Promise<ProfileSave> {
    const r = await this.call(
      'POST',
      '/api/account/profile',
      z.object({ profile: ProfileSchema }),
      { body: { update, ...(code ? { code } : {}) } },
    );
    if (r.ok && r.data) return { status: 'saved', profile: r.data.profile };
    if (r.status === 401 || r.status === 403) return { status: 'failed', reason: 'wrong-code' };
    return { status: 'failed', reason: r.status === 400 ? 'invalid' : 'service-down' };
  }

  async listBanks(): Promise<Bank[]> {
    const r = await this.call(
      'GET',
      '/api/account/banks',
      z.object({ banks: z.array(BankSchema) }),
      { retry: true },
    );
    // The list of banks is public reference data, so a built-in list is a safe fallback.
    return r.ok && r.data?.banks.length ? r.data.banks : NG_BANKS;
  }

  async resolveAccount(bankCode: string, accountNumber: string): Promise<AccountLookupResult> {
    const r = await this.call('POST', '/api/account/resolve-account', AccountLookupResultSchema, {
      body: { bankCode, accountNumber },
      retry: true,
    });
    return r.data && r.data.status !== 'service-down' ? r.data : { status: 'service-down' };
  }

  async checkEligibility(input: EligibilityCheckInput): Promise<EligibilityCheckResult> {
    const r = await this.call('POST', '/api/account/eligibility', EligibilityCheckResultSchema, {
      body: input,
    });
    if (r.status === 429) return { status: 'rate-limited' };
    return r.ok && r.data ? r.data : { status: 'service-down' };
  }
}
