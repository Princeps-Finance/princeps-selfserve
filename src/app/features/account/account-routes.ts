/**
 * Every URL in the customer account, in one place (see APPLY in ../apply/apply-routes.ts for the application).
 * The account lives under /account so it never collides with the application's own screens.
 */
export const ACCOUNT = {
  root: '/account',
  signIn: '/account/sign-in',
  loans: '/account/loans',
  payments: '/account/payments',
  wallet: '/account/wallet',
  profile: '/account/profile',
  calculator: '/account/calculator',
  search: '/account/search',
} as const;

/** Where "Take a loan" goes: the application in this same app. Eligibility and offers are run fresh there. */
export const APPLY_START = '/apply/welcome';

export const loanRoute = (id: string): string => `${ACCOUNT.loans}/${encodeURIComponent(id)}`;
