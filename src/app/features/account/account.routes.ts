import { Routes } from '@angular/router';
import { signedInGuard, signedOutGuard } from './session/guards';

/**
 * The customer account: where someone who already has a Princeps loan signs in to see and repay it. Mounted at /account
 * (see ACCOUNT in account-routes.ts). It has its own session (a server cookie), separate from an application in progress.
 */
export const ACCOUNT_ROUTES: Routes = [
  {
    path: 'sign-in',
    canMatch: [signedOutGuard],
    loadComponent: () => import('./sign-in/sign-in.component').then((m) => m.SignInComponent),
  },
  {
    path: '',
    canMatch: [signedInGuard],
    loadComponent: () =>
      import('./shell/account-shell.component').then((m) => m.AccountShellComponent),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./home/home.component').then((m) => m.HomeComponent),
      },
      {
        path: 'loans',
        loadComponent: () => import('./loans/loans.component').then((m) => m.LoansComponent),
      },
      {
        path: 'loans/:id',
        loadComponent: () =>
          import('./loans/loan-detail.component').then((m) => m.LoanDetailComponent),
      },
      {
        path: 'payments',
        loadComponent: () =>
          import('./payments/payments.component').then((m) => m.PaymentsComponent),
      },
      {
        path: 'wallet',
        loadComponent: () => import('./wallet/wallet.component').then((m) => m.WalletComponent),
      },
      {
        path: 'cards/return',
        loadComponent: () =>
          import('./wallet/card-return.component').then((m) => m.CardReturnComponent),
      },
      {
        path: 'pay/return',
        loadComponent: () =>
          import('./payments/pay-return.component').then((m) => m.PayReturnComponent),
      },
      {
        path: 'profile',
        loadComponent: () => import('./profile/profile.component').then((m) => m.ProfileComponent),
      },
      {
        path: 'calculator',
        loadComponent: () =>
          import('./calculator/calculator.component').then((m) => m.CalculatorComponent),
      },
      {
        path: 'search',
        loadComponent: () =>
          import('./search/search-page.component').then((m) => m.SearchPageComponent),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
