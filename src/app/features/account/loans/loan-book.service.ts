import { Injectable, computed, effect, inject, signal } from '@angular/core';
import type { LoanAccount, Payment } from '../data-access/account-contract';
import { ACCOUNT_API } from '../data-access/account-api';
import { SessionService } from '../session/session.service';

export type LoadState = 'idle' | 'loading' | 'ready' | 'error';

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
    effect(() => {
      if (!this.session.signedIn()) this.clear();
    });
  }

  async loadLoans(force = false): Promise<void> {
    if (!force && (this.loansState() === 'loading' || this.loansState() === 'ready')) return;
    this.loansState.set('loading');
    try {
      this.loans.set(await this.api.listLoans());
      this.loansState.set('ready');
    } catch {
      this.loansState.set('error');
    }
  }

  async loadPayments(force = false): Promise<void> {
    if (!force && (this.paymentsState() === 'loading' || this.paymentsState() === 'ready')) return;
    this.paymentsState.set('loading');
    try {
      this.payments.set(await this.api.listPayments());
      this.paymentsState.set('ready');
    } catch {
      this.paymentsState.set('error');
    }
  }

  private clear(): void {
    this.loans.set([]);
    this.payments.set([]);
    this.loansState.set('idle');
    this.paymentsState.set('idle');
  }
}
