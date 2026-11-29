import { z } from 'zod/mini';
import type {
  AccountLookupResult,
  Bank,
  EligibilityCheckResult,
  Instalment,
  LoanAccount,
  LoanAccountDetail,
  LoanDocument,
  LoanTerms,
  Payment,
  PaymentIntent,
  PaymentMethodCard,
  PaymentStatusResult,
  PayoffQuote,
  PayResult,
  Profile,
  TopUpResult,
  Wallet,
  WalletTransaction,
} from './account-contract';
import type { ContactOption, Customer, Passkey, TrustedDevice } from './account-api';

/**
 * Runtime checks for everything /api/account/* returns. Each schema is typed against the shape the screens use, so a schema that
 * drifts from account-contract.ts fails to compile. A reply that does not match is treated as the service being unavailable:
 * the screens never show half-checked data.
 */
type Schema<T> = z.ZodMiniType<T>;

const day = z.string();
const money = z.number();

export const CustomerSchema: Schema<Customer> = z.object({
  firstName: z.string(),
  fullName: z.string(),
});

export const ContactOptionSchema: Schema<ContactOption> = z.object({
  id: z.string(),
  channel: z.enum(['phone', 'email']),
  masked: z.string(),
});

export const TrustedDeviceSchema: Schema<TrustedDevice> = z.object({
  firstName: z.string(),
  contacts: z.array(ContactOptionSchema),
  hasPasskey: z.boolean(),
});

export const PasskeySchema: Schema<Passkey> = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  lastUsedAt: z.nullable(z.string()),
});

const CapabilitiesSchema = z.object({
  repayNow: z.boolean(),
  repayEarly: z.boolean(),
  liquidate: z.boolean(),
  addCard: z.boolean(),
  autoDebit: z.boolean(),
  statement: z.boolean(),
});

const loanAccountShape = {
  id: z.string(),
  reference: z.string(),
  kind: z.enum(['salary-backed', 'bnpl', 'sme']),
  productName: z.string(),
  status: z.enum(['active', 'overdue', 'completed']),
  principal: money,
  totalRepayable: money,
  outstanding: money,
  arrears: money,
  monthlyRepayment: money,
  nextDueDate: z.nullable(day),
  instalmentsPaid: z.number(),
  instalmentsTotal: z.number(),
  ratePercent: z.number(),
  disbursedAt: z.nullable(z.string()),
  topUp: z.object({
    eligible: z.boolean(),
    reason: z.optional(z.enum(['bnpl', 'too-new', 'overdue', 'closed'])),
  }),
  purchase: z.optional(z.nullable(z.object({ merchant: z.string(), item: z.string() }))),
  repaymentMethod: z.enum(['salary-deduction', 'card-debit', 'bank-debit', 'manual']),
  mandateStatus: z.enum(['active', 'pending', 'none', 'failed']),
  capabilities: CapabilitiesSchema,
};

export const LoanAccountSchema: Schema<LoanAccount> = z.object(loanAccountShape);

const InstalmentSchema: Schema<Instalment> = z.object({
  number: z.number(),
  dueDate: day,
  amountDue: money,
  amountPaid: money,
  status: z.enum(['paid', 'due', 'overdue', 'upcoming', 'part-paid']),
});

const LoanTermsSchema: Schema<LoanTerms> = z.object({
  interestModel: z.enum(['Flat Rate', 'Reducing Balance', 'Percentage Based']),
  tenorMonths: z.number(),
  totalInterest: money,
  totalFees: money,
  totalRepayable: money,
  fees: z.array(z.object({ name: z.string(), amount: money })),
  firstDueDate: day,
  lastDueDate: day,
  mandateReference: z.nullable(z.string()),
});

export const LoanAccountDetailSchema: Schema<LoanAccountDetail> = z.object({
  ...loanAccountShape,
  schedule: z.array(InstalmentSchema),
  terms: LoanTermsSchema,
});

export const LoanDocumentSchema: Schema<LoanDocument> = z.object({
  id: z.string(),
  loanId: z.string(),
  kind: z.enum([
    'offer-letter',
    'agreement',
    'mandate',
    'statement',
    'receipt',
    'indebtedness-letter',
    'clearance-letter',
  ]),
  name: z.string(),
  issuedAt: z.string(),
  available: z.boolean(),
});

export const PaymentSchema: Schema<Payment> = z.object({
  id: z.string(),
  loanId: z.string(),
  amount: money,
  date: z.string(),
  channel: z.enum(['card', 'bank-transfer', 'ussd', 'salary-deduction', 'direct-debit', 'other']),
  status: z.enum(['pending', 'successful', 'failed', 'reversed']),
  reference: z.string(),
});

export const PaymentMethodCardSchema: Schema<PaymentMethodCard> = z.object({
  id: z.string(),
  kind: z.literal('card'),
  brand: z.string(),
  last4: z.string(),
  expiry: z.string(),
  isDefault: z.boolean(),
});

export const PaymentIntentSchema: Schema<PaymentIntent> = z.object({
  reference: z.string(),
  provider: z.string(),
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('redirect'), url: z.string() }),
    z.object({ type: z.literal('inline'), clientToken: z.string() }),
    z.object({
      type: z.literal('transfer'),
      bankName: z.string(),
      accountNumber: z.string(),
      accountName: z.string(),
      expiresAt: z.string(),
    }),
  ]),
});

export const PayoffQuoteSchema: Schema<PayoffQuote> = z.object({
  quoteId: z.string(),
  loanId: z.string(),
  amount: money,
  breakdown: z.object({
    principal: money,
    interest: money,
    fees: money,
    penalties: money,
    earlySettlementFee: money,
    rebate: money,
  }),
  expiresAt: z.string(),
});

export const PayResultSchema: Schema<PayResult> = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('successful'),
    reference: z.string(),
    amount: z.optional(money),
    date: z.optional(z.string()),
  }),
  z.object({ status: z.literal('redirect'), url: z.string() }),
  z.object({
    status: z.literal('failed'),
    reason: z.enum(['insufficient-wallet', 'declined', 'wrong-code', 'amount', 'service-down']),
  }),
]);

export const PaymentStatusResultSchema: Schema<PaymentStatusResult> = z.discriminatedUnion(
  'status',
  [
    z.object({ status: z.literal('successful'), reference: z.string(), amount: money }),
    z.object({ status: z.literal('pending') }),
    z.object({ status: z.literal('failed') }),
  ],
);

export const WalletSchema: Schema<Wallet> = z.object({
  balance: money,
  pending: money,
  virtualAccount: z.nullable(
    z.object({
      bankName: z.string(),
      accountNumber: z.string(),
      accountName: z.string(),
    }),
  ),
});

export const WalletTransactionSchema: Schema<WalletTransaction> = z.object({
  id: z.string(),
  date: z.string(),
  amount: money,
  direction: z.enum(['credit', 'debit']),
  description: z.string(),
  reference: z.string(),
});

export const TopUpResultSchema: Schema<TopUpResult> = z.discriminatedUnion('status', [
  z.object({ status: z.literal('successful'), reference: z.string() }),
  z.object({
    status: z.literal('failed'),
    reason: z.enum(['declined', 'wrong-code', 'amount', 'service-down']),
  }),
]);

export const ProfileSchema: Schema<Profile> = z.object({
  firstName: z.string(),
  lastName: z.string(),
  dateOfBirth: z.string(),
  bvnMasked: z.string(),
  phone: z.string(),
  email: z.string(),
  gender: z.enum(['female', 'male', '']),
  maritalStatus: z.enum(['single', 'married', 'divorced', 'widowed', '']),
  address: z.object({ street: z.string(), lga: z.string(), state: z.string() }),
  work: z.object({
    employmentType: z.enum([
      'government',
      'paramilitary',
      'corper',
      'private-sector',
      'self-employed',
      '',
    ]),
    employer: z.string(),
    monthlyIncome: money,
    ippisNumber: z.string(),
  }),
  nextOfKin: z.object({ name: z.string(), phone: z.string(), relationship: z.string() }),
});

export const BankSchema: Schema<Bank> = z.object({ code: z.string(), name: z.string() });

export const AccountLookupResultSchema: Schema<AccountLookupResult> = z.discriminatedUnion(
  'status',
  [
    z.object({ status: z.literal('ok'), accountName: z.string() }),
    z.object({ status: z.literal('not-found') }),
    z.object({ status: z.literal('service-down') }),
  ],
);

export const EligibilityCheckResultSchema: Schema<EligibilityCheckResult> = z.discriminatedUnion(
  'status',
  [
    z.object({
      status: z.literal('ok'),
      decision: z.enum(['approved', 'review', 'declined']),
      maxAmount: money,
      tenorMonths: z.number(),
      monthlyIncome: money,
      products: z.array(z.object({ name: z.string(), maxAmount: money })),
      validForSeconds: z.optional(z.number()),
    }),
    z.object({ status: z.literal('not-found') }),
    z.object({ status: z.literal('rate-limited') }),
    z.object({ status: z.literal('service-down') }),
  ],
);

/** A sent one-time code: where it went (masked) and how long it lasts. */
export const CodeSentSchema = z.object({
  target: z.string(),
  expiresInSeconds: z.optional(z.number()),
});

/** WebAuthn challenges from the server. */
export const PasskeyChallengeSchema = z.object({
  challengeId: z.string(),
  challenge: z.string(),
  allowIds: z.optional(z.array(z.string())),
});
export const PasskeyCreationSchema = z.object({
  challengeId: z.string(),
  challenge: z.string(),
  userId: z.string(),
  userName: z.optional(z.string()),
  displayName: z.optional(z.string()),
  excludeIds: z.optional(z.array(z.string())),
});
