import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { apiOrigin } from '../../core/api-origin';
import { ACCOUNT_ROUTES } from './account.routes';
import type { LoanAccount, LoanAccountDetail } from './data-access/account-contract';
import { HttpAccountApi } from './data-access/http-account-api';
import { LoanBookService } from './loans/loan-book.service';
import { SessionService } from './session/session.service';

const api = (path: string) => `${apiOrigin()}/api/account${path}`;
const wrapped = (data: unknown) => ({ statusCode: 200, status: 'success', code: 'SUCCESS', data });

const loan: LoanAccount = {
  id: 'ln-1',
  reference: 'PRN-8H2K4Q',
  kind: 'salary-backed',
  productName: 'IPPIS Salary Advance',
  status: 'active',
  principal: 300_000,
  totalRepayable: 360_000,
  outstanding: 240_000,
  arrears: 0,
  monthlyRepayment: 30_000,
  nextDueDate: '2026-12-25',
  instalmentsPaid: 4,
  instalmentsTotal: 12,
  ratePercent: 5,
  disbursedAt: '2026-08-01',
  topUp: { eligible: false, reason: 'too-new' },
  purchase: null,
  repaymentMethod: 'salary-deduction',
  mandateStatus: 'active',
  capabilities: {
    repayNow: true,
    repayEarly: true,
    liquidate: true,
    addCard: true,
    autoDebit: false,
    statement: true,
  },
};

const detail: LoanAccountDetail = {
  ...loan,
  schedule: [
    { number: 5, dueDate: '2026-12-25', amountDue: 30_000, amountPaid: 0, status: 'upcoming' },
  ],
  terms: {
    interestModel: 'Flat Rate',
    tenorMonths: 12,
    totalInterest: 60_000,
    totalFees: 0,
    totalRepayable: 360_000,
    fees: [],
    firstDueDate: '2026-09-25',
    lastDueDate: '2027-08-25',
    mandateReference: null,
  },
};

describe('customer account (/account)', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'account', children: ACCOUNT_ROUTES }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  /** Answers the next request to `url`, once it has been made. */
  async function answer(url: string, body: unknown, method = 'GET') {
    const request = await vi.waitFor(() => http.expectOne({ method, url }));
    request.flush(wrapped(body));
    return request;
  }

  it('sends a visitor who is not signed in to the sign-in screen, asking the server only once', async () => {
    const harness = await RouterTestingHarness.create();
    const navigation = harness.navigateByUrl('/account');
    const session = await answer(api('/session'), { customer: null });
    await navigation;
    harness.fixture.detectChanges();

    expect(session.request.withCredentials || session.request.credentials === 'include').toBe(true);
    expect(TestBed.inject(Router).url).toBe('/account/sign-in');
    expect(harness.routeNativeElement?.textContent).toContain('Sign in to your account');
    http.expectNone(api('/session'));
  });

  it('shows a signed-in customer their home with what they owe, then the loan detail from the address', async () => {
    const harness = await RouterTestingHarness.create();
    const navigation = harness.navigateByUrl('/account');
    await answer(api('/session'), { customer: { firstName: 'Ada', fullName: 'Ada Obi' } });
    await navigation;
    await answer(api('/loans'), { loans: [loan] });
    await vi.waitFor(() => {
      harness.fixture.detectChanges();
      expect(harness.fixture.nativeElement.textContent).toContain('IPPIS Salary Advance');
    });
    expect(harness.fixture.nativeElement.textContent).toContain('Ada');

    const toDetail = harness.navigateByUrl('/account/loans/ln-1');
    await answer(api('/loans/ln-1'), { loan: detail });
    await toDetail;
    await vi.waitFor(() => {
      harness.fixture.detectChanges();
      const text = harness.fixture.nativeElement.textContent;
      expect(text).toContain('₦120,000 of ₦360,000 repaid');
      expect(text).toContain('Taken from your salary each month');
    });
  });

  it('signs the customer out and back to sign-in when the server says the session ended', async () => {
    const harness = await RouterTestingHarness.create();
    const navigation = harness.navigateByUrl('/account');
    await answer(api('/session'), { customer: { firstName: 'Ada', fullName: 'Ada Obi' } });
    await navigation;
    await answer(api('/loans'), { loans: [loan] });

    const toDetail = harness.navigateByUrl('/account/loans/ln-1');
    (await vi.waitFor(() => http.expectOne(api('/loans/ln-1')))).flush(
      { error: { code: 'UNAUTHORIZED', message: 'Sign in to continue.' } },
      { status: 401, statusText: 'Unauthorized' },
    );
    await toDetail;
    await vi.waitFor(() => {
      harness.fixture.detectChanges();
      expect(TestBed.inject(Router).url).toBe('/account/sign-in');
      expect(harness.routeNativeElement?.textContent).toContain('Sign in to your account');
    });
    expect(TestBed.inject(SessionService).signedIn()).toBe(false);
    expect(TestBed.inject(LoanBookService).loans()).toEqual([]);
  });
});

describe('HttpAccountApi', () => {
  let http: HttpTestingController;
  let client: HttpAccountApi;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpAccountApi);
  });

  afterEach(() => http.verify());

  it('treats a reply that does not match the contract as the service being unavailable', async () => {
    const result = client.listLoans();
    const first = await vi.waitFor(() => http.expectOne(api('/loans')));
    first.flush(wrapped({ loans: [{ id: 'ln-1' }] }));
    await expect(result).rejects.toThrow('loans unavailable');
  });

  it('fetches a document with the bearer token, so token sessions can open documents too', async () => {
    const signIn = client.verifyCode('12345678901', '123456');
    (await vi.waitFor(() => http.expectOne(api('/sign-in/verify')))).flush(
      wrapped({ customer: { firstName: 'Ada', fullName: 'Ada Obi' } }),
      { headers: { 'x-account-session-token': 'tok-9' } },
    );
    await signIn;

    const ended = vi.fn();
    client.sessionEnded.subscribe(ended);
    const pdf = client.getDocument('ln-1.statement');
    const request = await vi.waitFor(() => http.expectOne(api('/documents/ln-1.statement')));
    expect(request.request.headers.get('Authorization')).toBe('Bearer tok-9');
    expect(request.request.responseType).toBe('blob');
    request.flush(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
    await expect(pdf).resolves.toBeInstanceOf(Blob);

    const refused = client.getDocument('ln-1.statement');
    (await vi.waitFor(() => http.expectOne(api('/documents/ln-1.statement')))).flush(
      new Blob(['{}']),
      { status: 401, statusText: 'Unauthorized' },
    );
    await expect(refused).rejects.toThrow('document unavailable');
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('reports an ended session for a signed-in call, but not for a wrong sign-in code', async () => {
    const ended = vi.fn();
    client.sessionEnded.subscribe(ended);

    const wrongCode = client.verifyCode('12345678901', '000000');
    (await vi.waitFor(() => http.expectOne(api('/sign-in/verify')))).flush(
      { status: 'wrong' },
      { status: 401, statusText: 'Unauthorized' },
    );
    await expect(wrongCode).resolves.toEqual({ status: 'wrong' });
    expect(ended).not.toHaveBeenCalled();

    const loans = client.listLoans();
    (await vi.waitFor(() => http.expectOne(api('/loans')))).flush(
      { error: { code: 'UNAUTHORIZED' } },
      { status: 401, statusText: 'Unauthorized' },
    );
    await expect(loans).rejects.toThrow();
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('reads the reason a code was refused from the error body', async () => {
    const result = client.verifyCode('12345678901', '123456');
    const request = await vi.waitFor(() => http.expectOne(api('/sign-in/verify')));
    request.flush(
      { status: 'locked', retryAfterSeconds: 90 },
      { status: 429, statusText: 'Too Many Requests' },
    );
    await expect(result).resolves.toEqual({ status: 'locked', retryAfterSeconds: 90 });
  });

  it('sends a money action once, with its idempotency key, and never retries it', async () => {
    const result = client.payLoan({
      loanId: 'ln-1',
      amount: 30_000,
      source: 'wallet',
      idempotencyKey: 'key-1',
    });
    const request = await vi.waitFor(() =>
      http.expectOne({ method: 'POST', url: api('/payments') }),
    );
    expect(request.request.headers.get('Idempotency-Key')).toBe('key-1');
    expect(request.request.body).toEqual({ loanId: 'ln-1', amount: 30_000, source: 'wallet' });
    request.flush(null, { status: 503, statusText: 'Unavailable' });
    await expect(result).resolves.toEqual({ status: 'failed', reason: 'service-down' });
  });

  it('keeps a confirmation code out of the address when removing a passkey', async () => {
    const result = client.removePasskey('pk 1', '654321');
    const request = await vi.waitFor(() =>
      http.expectOne({ method: 'DELETE', url: api('/passkeys/pk%201') }),
    );
    expect(request.request.urlWithParams).not.toContain('654321');
    expect(request.request.body).toEqual({ code: '654321' });
    request.flush(wrapped({}));
    await expect(result).resolves.toBe(true);
  });

  it('keeps the session token from sign-in in memory, sends it as a bearer token, and drops it on 401', async () => {
    const signIn = client.verifyCode('12345678901', '123456', false);
    const verify = await vi.waitFor(() => http.expectOne(api('/sign-in/verify')));
    expect(verify.request.headers.has('Authorization')).toBe(false);
    verify.flush(wrapped({ customer: { firstName: 'Ada', fullName: 'Ada Obi' } }), {
      headers: { 'x-account-session-token': 'tok-1' },
    });
    await expect(signIn).resolves.toEqual({
      status: 'ok',
      customer: { firstName: 'Ada', fullName: 'Ada Obi' },
    });

    const first = client.session();
    const withToken = await vi.waitFor(() => http.expectOne(api('/session')));
    expect(withToken.request.headers.get('Authorization')).toBe('Bearer tok-1');
    withToken.flush(
      { error: { code: 'UNAUTHORIZED', message: 'Sign in to continue.' } },
      { status: 401, statusText: 'Unauthorized' },
    );
    await expect(first).resolves.toBeNull();

    const second = client.session();
    const withoutToken = await vi.waitFor(() => http.expectOne(api('/session')));
    expect(withoutToken.request.headers.has('Authorization')).toBe(false);
    withoutToken.flush(wrapped({ customer: null }));
    await second;
  });

  it('reads a lock from a 423 whose fields sit beside an error object', async () => {
    const result = client.verifyCode('12345678901', '000000');
    const request = await vi.waitFor(() => http.expectOne(api('/sign-in/verify')));
    request.flush(
      {
        error: { code: 'LOCKED', message: 'Too many tries.' },
        status: 'locked',
        retryAfterSeconds: 60,
      },
      { status: 423, statusText: 'Locked' },
    );
    await expect(result).resolves.toEqual({ status: 'locked', retryAfterSeconds: 60 });
  });

  it('accepts a wallet that has no virtual account yet', async () => {
    const result = client.getWallet();
    const request = await vi.waitFor(() => http.expectOne(api('/wallet')));
    request.flush(wrapped({ wallet: { balance: 0, pending: 0, virtualAccount: null } }));
    await expect(result).resolves.toEqual({ balance: 0, pending: 0, virtualAccount: null });
  });

  it('accepts a successful payment that carries only its reference', async () => {
    const result = client.payLoan({
      loanId: 'ln-1',
      amount: 30_000,
      source: 'wallet',
      idempotencyKey: 'key-2',
    });
    const request = await vi.waitFor(() =>
      http.expectOne({ method: 'POST', url: api('/payments') }),
    );
    request.flush(wrapped({ status: 'successful', reference: 'PAY-1' }));
    await expect(result).resolves.toEqual({ status: 'successful', reference: 'PAY-1' });
  });
});
