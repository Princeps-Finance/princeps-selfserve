// The customer account: one model for every loan Princeps offers (salary backed, BNPL, SME lending). The screens work on
// these shapes and never on a product's name; what a product allows is data (`capabilities`), sent by the server.
// Amounts are in naira, dates are plain days ("YYYY-MM-DD") or ISO times. Framework-free, so the app, the server and
// the mock share it. See docs/accounts-module.md.

export type LoanKind = 'salary-backed' | 'bnpl' | 'sme';
export type LoanAccountStatus = 'active' | 'overdue' | 'completed';
export type InstalmentStatus = 'paid' | 'due' | 'overdue' | 'upcoming' | 'part-paid';

/** How the money normally comes in. It changes what "make a repayment" means for the loan. */
export type RepaymentMethod = 'salary-deduction' | 'card-debit' | 'bank-debit' | 'manual';

/** What this loan allows the customer to do. The server decides; the app only shows what is true. */
export interface LoanCapabilities {
  repayNow: boolean;
  repayEarly: boolean;
  liquidate: boolean;
  /** A card can be added (BNPL needs one; for salary-backed loans it is only used for extra payments). */
  addCard: boolean;
  /** Repayments are taken from a saved card on the due date. */
  autoDebit: boolean;
  statement: boolean;
}

export interface Instalment {
  number: number;
  dueDate: string;
  amountDue: number;
  amountPaid: number;
  status: InstalmentStatus;
}

/**
 * Whether the customer may take a top-up loan on this loan. The server decides (not BNPL, the loan was paid out more than four months
 * ago, nothing overdue); the app only shows it. The top-up itself is the normal application in the application portal: the eligibility
 * check again, how much they get, the documents and the mandate all happen there.
 */
export interface LoanTopUp {
  eligible: boolean;
  /** Why not, when not eligible. */
  reason?: 'bnpl' | 'too-new' | 'overdue' | 'closed';
}

export interface LoanAccount {
  id: string;
  reference: string;
  kind: LoanKind;
  productName: string;
  status: LoanAccountStatus;
  principal: number;
  /** Everything the loan will cost in total (principal, interest and fees). Repayment is judged by how much of this is paid. */
  totalRepayable: number;
  /** What the customer owes today (principal, interest and fees still unpaid). */
  outstanding: number;
  /** The part of the outstanding amount that is already past due. */
  arrears: number;
  monthlyRepayment: number;
  nextDueDate: string | null;
  instalmentsPaid: number;
  instalmentsTotal: number;
  ratePercent: number;
  disbursedAt: string | null;
  topUp: LoanTopUp;
  /** For Buy Now Pay Later: where it was bought and what was bought. */
  purchase?: { merchant: string; item: string } | null;
  repaymentMethod: RepaymentMethod;
  mandateStatus: 'active' | 'pending' | 'none' | 'failed';
  capabilities: LoanCapabilities;
}

export interface LoanTerms {
  interestModel: 'Flat Rate' | 'Reducing Balance' | 'Percentage Based';
  tenorMonths: number;
  totalInterest: number;
  totalFees: number;
  totalRepayable: number;
  fees: { name: string; amount: number }[];
  firstDueDate: string;
  lastDueDate: string;
  /** The deduction or debit mandate this loan is repaid through, if there is one. */
  mandateReference: string | null;
}

export interface LoanAccountDetail extends LoanAccount {
  schedule: Instalment[];
  terms: LoanTerms;
}

/** A paper the customer can open: the offer letter, the loan agreement, the repayment mandate, a statement or a receipt. */
export interface LoanDocument {
  id: string;
  loanId: string;
  kind:
    | 'offer-letter'
    | 'agreement'
    | 'mandate'
    | 'statement'
    | 'receipt'
    | 'indebtedness-letter'
    | 'clearance-letter';
  name: string;
  issuedAt: string;
  /** False for documents that only exist once the loan is closed (letter of indebtedness, clearance letter). The server decides. */
  available: boolean;
}

export type PaymentStatus = 'pending' | 'successful' | 'failed' | 'reversed';
export type PaymentChannel =
  'card' | 'bank-transfer' | 'ussd' | 'salary-deduction' | 'direct-debit' | 'other';

export interface Payment {
  id: string;
  loanId: string;
  amount: number;
  date: string;
  channel: PaymentChannel;
  status: PaymentStatus;
  reference: string;
}

export interface PaymentMethodCard {
  id: string;
  kind: 'card';
  brand: string;
  last4: string;
  /** "MM/YY" */
  expiry: string;
  isDefault: boolean;
}

/**
 * Taking a payment or saving a card is done by a payment provider, and the provider can differ by loan kind. The server
 * chooses it and hands the app one of these; the app never sees card numbers. It follows the `action` and then asks the
 * server for the outcome by `reference`.
 */
export interface PaymentIntent {
  reference: string;
  provider: string;
  action:
    | { type: 'redirect'; url: string }
    | { type: 'inline'; clientToken: string }
    | {
        type: 'transfer';
        bankName: string;
        accountNumber: string;
        accountName: string;
        expiresAt: string;
      };
}

/** The exact amount that closes a loan today, with what it is made of. Valid until `expiresAt`; interest stops growing for that time. */
export interface PayoffQuote {
  quoteId: string;
  loanId: string;
  amount: number;
  breakdown: {
    principal: number;
    interest: number;
    fees: number;
    penalties: number;
    earlySettlementFee: number;
    rebate: number;
  };
  expiresAt: string;
}

/**
 * Starting values for each kind, used by the demo and as a reference for the server. The real ones come from Caltos
 * per loan; treat these as the agreed intent to be confirmed with the business.
 */
export const DEFAULT_CAPABILITIES: Record<
  LoanKind,
  LoanCapabilities & { repaymentMethod: RepaymentMethod }
> = {
  'salary-backed': {
    repaymentMethod: 'salary-deduction',
    repayNow: true,
    repayEarly: true,
    liquidate: true,
    addCard: true,
    autoDebit: false,
    statement: true,
  },
  bnpl: {
    repaymentMethod: 'card-debit',
    repayNow: true,
    repayEarly: true,
    liquidate: true,
    addCard: true,
    autoDebit: true,
    statement: true,
  },
  sme: {
    repaymentMethod: 'bank-debit',
    repayNow: true,
    repayEarly: true,
    liquidate: true,
    addCard: true,
    autoDebit: false,
    statement: true,
  },
};

/** Where money for a payment comes from. */
/** 'online' is the provider's hosted checkout (card or bank transfer): the server sends back a link to open. */
export type PaySource = 'wallet' | 'card' | 'online';

export interface PayLoanInput {
  loanId: string;
  amount: number;
  source: PaySource;
  cardId?: string;
  /** Same key for the same attempt: the server answers a repeat with the first result and never charges twice. */
  idempotencyKey: string;
}

export type PayResult =
  /** The live API may answer with the reference only; the screens then show the amount the customer chose. */
  | { status: 'successful'; reference: string; amount?: number; date?: string }
  | { status: 'redirect'; url: string }
  | {
      status: 'failed';
      reason: 'insufficient-wallet' | 'declined' | 'wrong-code' | 'amount' | 'service-down';
    };

export interface LiquidateInput {
  loanId: string;
  quoteId: string;
  source: PaySource;
  cardId?: string;
  idempotencyKey: string;
}

/** Where an online payment stands. Asked of the server after the customer comes back; the address they return to proves nothing. */
export type PaymentStatusResult =
  | { status: 'successful'; reference: string; amount: number }
  | { status: 'pending' }
  | { status: 'failed' };

/** The customer's wallet. Money goes in (transfer to the virtual account, or a card top-up) and pays loans; it cannot be withdrawn. */
export interface Wallet {
  /** What can be spent now. */
  balance: number;
  /** Card top-ups still settling. Not spendable until the bank has really paid, so a chargeback cannot repay a loan. */
  pending: number;
  /** Null until the bank has issued one. */
  virtualAccount: { bankName: string; accountNumber: string; accountName: string } | null;
}

export interface WalletTransaction {
  id: string;
  date: string;
  amount: number;
  direction: 'credit' | 'debit';
  description: string;
  reference: string;
}

export interface TopUpInput {
  amount: number;
  cardId: string;
  idempotencyKey: string;
}

export type TopUpResult =
  | { status: 'successful'; reference: string }
  | { status: 'failed'; reason: 'declined' | 'wrong-code' | 'amount' | 'service-down' };

export interface Address {
  street: string;
  lga: string;
  state: string;
}

export type EmploymentKind =
  'government' | 'paramilitary' | 'corper' | 'private-sector' | 'self-employed';

/**
 * The customer's details. Name, date of birth and BVN come from the BVN record and cannot be edited here;
 * contact, address, work and the rest can (a new phone number needs a fresh code).
 */
export interface Profile {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  bvnMasked: string;
  phone: string;
  email: string;
  gender: 'female' | 'male' | '';
  maritalStatus: 'single' | 'married' | 'divorced' | 'widowed' | '';
  address: Address;
  work: {
    /** Empty when the lending system does not hold it. */
    employmentType: EmploymentKind | '';
    employer: string;
    monthlyIncome: number;
    ippisNumber: string;
  };
  nextOfKin: { name: string; phone: string; relationship: string };
}

/** What the API lets the customer change. Name, date of birth, BVN and gender come from the BVN record and cannot be changed. */
export type ProfileUpdate = Partial<
  Pick<Profile, 'phone' | 'email' | 'maritalStatus' | 'address' | 'work' | 'nextOfKin'>
>;

export type ProfileSave =
  | { status: 'saved'; profile: Profile }
  | { status: 'failed'; reason: 'wrong-code' | 'invalid' | 'service-down' };

export interface Bank {
  code: string;
  name: string;
}

export type SalaryChannel = 'ippis' | 'remita' | 'dedukt';

/** The same questions the application portal asks when someone only wants to know how much they could get. */
export interface EligibilityCheckInput {
  employmentType: 'government' | 'paramilitary' | 'corper';
  governmentLevel?: 'federal' | 'state';
  nyscMonthsRemaining?: number;
  channel: SalaryChannel;
  bankCode: string;
  accountNumber: string;
  ippisNumber?: string;
  employer?: string;
}

/** The server checks the salary account and answers; nothing about the amount is worked out on the phone. */
export type EligibilityCheckResult =
  | {
      status: 'ok';
      decision: 'approved' | 'review' | 'declined';
      maxAmount: number;
      tenorMonths: number;
      monthlyIncome: number;
      products: { name: string; maxAmount: number }[];
      /** How long this answer stands (one hour), set by the server. */ validForSeconds?: number;
    }
  | { status: 'not-found' }
  | { status: 'rate-limited' }
  | { status: 'service-down' };

export type AccountLookupResult =
  { status: 'ok'; accountName: string } | { status: 'not-found' } | { status: 'service-down' };
