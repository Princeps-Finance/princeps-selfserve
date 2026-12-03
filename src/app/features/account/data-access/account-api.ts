import { InjectionToken, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { HttpAccountApi } from './http-account-api';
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

export interface Customer {
  firstName: string;
  fullName: string;
}

/** A phone number or email tied to the BVN, masked: the customer picks which one gets the code. */
export interface ContactOption {
  id: string;
  channel: 'phone' | 'email';
  masked: string;
}

export type ContactLookup =
  | {
      status: 'ok';
      options: ContactOption[];
      /** Only on a first sign-in: the customer may give another phone number. */ canAddAlternative: boolean;
    }
  | { status: 'not-found' }
  | { status: 'service-down' };

/** Where to send the code: one of the BVN's own contacts, or another phone number the customer gives. */
export type CodeDestination = { id: string } | { alternativePhone: string };

/** A passkey saved on one of the customer's devices (Face ID, fingerprint or screen lock). */
export interface Passkey {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** What the server remembers about this browser after "Remember this device": enough to say "Welcome back" without the BVN. */
export interface TrustedDevice {
  firstName: string;
  contacts: ContactOption[];
  hasPasskey: boolean;
}

export type PasskeyResult<T> =
  | { status: 'ok'; value: T }
  | { status: 'cancelled' }
  | { status: 'unsupported' }
  | { status: 'service-down' };

export type CodeRequest =
  | { status: 'sent'; target: string; expiresInSeconds: number }
  | { status: 'rejected' }
  | { status: 'not-found' }
  | { status: 'service-down' };

export type CodeCheck =
  | { status: 'ok'; customer: Customer }
  | { status: 'wrong' }
  | { status: 'expired' }
  | { status: 'locked'; retryAfterSeconds: number }
  | { status: 'service-down' };

/**
 * Everything the account screens ask of the server (the endpoints behind each call are in docs/accounts-module.md).
 * The session itself is an httpOnly cookie the server sets: the app never holds a token, only who is signed in.
 *
 * Removing a card or changing a phone number takes a `code`: a fresh one-time code from `requestStepUp()`, or a passkey answer
 * (`passkey:...`). Payments, payoffs and top-ups take no code: they are protected by the signed-in session, an idempotency key,
 * settlement holds and limits instead. The server checks everything; the app never decides on its own that it is good.
 */
export interface AccountApi {
  /**
   * Fires when a call that needs a signed-in session is refused with 401: the session ended (idle 15 minutes, its hard limit, or
   * signed out elsewhere). Wrong codes on the sign-in calls themselves never fire it.
   */
  readonly sessionEnded: Observable<void>;
  /** The phone numbers and emails tied to the BVN, masked, so the customer can choose where the code goes. */
  getContactOptions(bvn: string): Promise<ContactLookup>;
  requestCode(bvn: string, destination?: CodeDestination): Promise<CodeRequest>;
  verifyCode(bvn: string, code: string, rememberDevice?: boolean): Promise<CodeCheck>;
  /** Set when this browser was remembered at an earlier sign-in (a server cookie): lets the customer skip typing the BVN. */
  getTrustedDevice(): Promise<TrustedDevice | null>;
  /** Sign in with a passkey: the device confirms it is the customer, nothing is texted. */
  signInWithPasskey(): Promise<PasskeyResult<Customer>>;
  /** Code request for a remembered device (no BVN typed): the server knows who it is. */
  requestDeviceCode(contactId: string): Promise<CodeRequest>;
  verifyDeviceCode(code: string): Promise<CodeCheck>;
  forgetDevice(): Promise<void>;
  /** For a sensitive action: if the customer has a passkey, asks their device to confirm and returns the proof; null when they have none or cancel (then a texted code is used). */
  getPasskeyProof(): Promise<string | null>;
  listPasskeys(): Promise<Passkey[]>;
  /** `code` is fresh step-up proof (a texted code or `passkey:...`): adding a way to sign in is a sensitive change. */
  addPasskey(name: string, code: string): Promise<PasskeyResult<Passkey>>;
  removePasskey(id: string, code: string): Promise<boolean>;
  /** Who is signed in, or null. Called when the app opens, so a reload keeps the session. */
  session(): Promise<Customer | null>;
  signOut(): Promise<void>;
  /** Texts a fresh code to the customer's phone for the next sensitive action. Resolves the masked phone, or null if it could not be sent. */
  requestStepUp(): Promise<string | null>;

  listLoans(): Promise<LoanAccount[]>;
  getLoan(id: string): Promise<LoanAccountDetail | null>;
  listPayments(): Promise<Payment[]>;
  listLoanDocuments(loanId: string): Promise<LoanDocument[]>;
  /** One document's PDF, fetched with the session like every other call. Rejects when it cannot be fetched. */
  getDocument(id: string): Promise<Blob>;

  payLoan(input: PayLoanInput): Promise<PayResult>;
  /** After an online payment: what the server says happened (it hears from the provider directly). */
  getPaymentStatus(reference: string): Promise<PaymentStatusResult>;
  getPayoffQuote(loanId: string): Promise<PayoffQuote | null>;
  liquidate(input: LiquidateInput): Promise<PayResult>;

  getWallet(): Promise<Wallet>;
  listWalletTransactions(): Promise<WalletTransaction[]>;
  /** Adds money to the wallet from a saved card. (Transfers to the virtual account arrive on their own.) */
  topUpWallet(input: TopUpInput): Promise<TopUpResult>;

  listCards(): Promise<PaymentMethodCard[]>;
  /** Starts saving a card with the payment provider (hosted fields or a redirect); the app never sees the card number. */
  startAddCard(): Promise<PaymentIntent>;
  completeAddCard(reference: string): Promise<PaymentMethodCard | null>;
  removeCard(id: string, code: string): Promise<boolean>;
  setDefaultCard(id: string): Promise<void>;

  getProfile(): Promise<Profile>;
  updateProfile(update: ProfileUpdate, code?: string): Promise<ProfileSave>;

  listBanks(): Promise<Bank[]>;
  /** The name the bank holds for an account number, so the customer can see they typed the right one. */
  resolveAccount(bankCode: string, accountNumber: string): Promise<AccountLookupResult>;
  /** "How much could I get?": the application portal's check, from the work and salary account details. */
  checkEligibility(input: EligibilityCheckInput): Promise<EligibilityCheckResult>;
}

/** The account API, created only when an account screen first needs it. The session is a server cookie; see HttpAccountApi. */
export const ACCOUNT_API = new InjectionToken<AccountApi>('ACCOUNT_API', {
  providedIn: 'root',
  factory: () => inject(HttpAccountApi),
});
