import { Injectable, computed, inject, signal } from '@angular/core';
import type { LoanAccount, Payment } from '../data-access/account-contract';
import { ACCOUNT_API } from '../data-access/account-api';
import { SessionService } from '../session/session.service';
import { type LoadState, loadForSession } from '../session/load-for-session';

export type { LoadState };

/** The signed-in customer's loans and payments, loaded once and shared by every screen. Cleared on sign out. */
@Injectable({ providedIn: 'root' })
export class LoanBookService {
  private readonly api = inject(ACCOUNT_API);
  private readonly session = inject(SessionService);

  readonly loans = signal<LoanAccount[]>([]);
  readonly payments = signal<Payment[]>([]);
  readonly loansState = signal<LoadState>('idle');
  readonly paymentsState = signal<LoadState>('idle');

  /** Loans still being repaid: overdue first, then the soonest due. */
  readonly open = computed(() =>
    this.loans()
      .filter((l) => l.status !== 'completed')
      .sort(
        (a, b) =>
          (a.status === 'overdue' ? -1 : 0) - (b.status === 'overdue' ? -1 : 0) ||
          (a.nextDueDate ?? '9').localeCompare(b.nextDueDate ?? '9'),
      ),
  );
  readonly completed = computed(() => this.loans().filter((l) => l.status === 'completed'));
  readonly totalOutstanding = computed(() =>
    this.open().reduce((sum, l) => sum + l.outstanding, 0),
  );
  readonly totalArrears = computed(() => this.open().reduce((sum, l) => sum + l.arrears, 0));
  /** The loan whose repayment comes first. */
  readonly next = computed(() => this.open().find((l) => l.nextDueDate) ?? null);

  constructor() {
    this.session.onCustomerChange(() => this.clear());
  }

  loadLoans(force = false): Promise<void> {
    return loadForSession(
      this.session,
      this.loansState,
      this.loans,
      () => this.api.listLoans(),
      force,
    );
  }

  loadPayments(force = false): Promise<void> {
    return loadForSession(
      this.session,
      this.paymentsState,
      this.payments,
      () => this.api.listPayments(),
      force,
    );
  }

  private clear(): void {
    this.loans.set([]);
    this.payments.set([]);
    this.loansState.set('idle');
    this.paymentsState.set('idle');
  }
}
