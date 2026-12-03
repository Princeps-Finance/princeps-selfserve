import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import type { Payment } from '../data-access/account-contract';
import { formatDay, formatNaira } from '../format';
import { TPipe } from '../../../core/i18n/t.pipe';
import { LoanBookService } from '../loans/loan-book.service';
import { StatusPillComponent } from '../ui/status-pill.component';
import { ReceiptDialogComponent } from './receipt-dialog.component';

/** Every repayment across every loan, newest first. */
@Component({
  selector: 'app-payments',
  imports: [TPipe, StatusPillComponent, ReceiptDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <h1 class="title">{{ 'account.payments.title' | t }}</h1>
      <p class="sub">{{ 'account.payments.sub' | t }}</p>
      @switch (book.paymentsState()) {
        @case ('error') {
          <div class="state" role="alert">
            <p>{{ 'account.loans.error' | t }}</p>
            <button type="button" class="alt" (click)="book.loadPayments(true)">
              {{ 'account.common.retry' | t }}
            </button>
          </div>
        }
        @case ('ready') {
          @if (rows().length === 0) {
            <p class="state">{{ 'account.payments.none' | t }}</p>
          } @else {
            <ul class="list">
              @for (r of rows(); track r.id) {
                <li class="row">
                  <button type="button" class="row-btn" (click)="receipt.set(r)">
                    <span class="main">
                      <span class="amount">{{ money(r.amount) }}</span>
                      <span class="meta"
                        >{{ r.loanName }} · {{ day(r.date) }} ·
                        {{ 'account.payments.channel.' + r.channel | t }}</span
                      >
                    </span>
                    <app-status-pill
                      [tone]="
                        r.status === 'successful'
                          ? 'success'
                          : r.status === 'pending'
                            ? 'warning'
                            : 'danger'
                      "
                      >{{ 'account.payments.status.' + r.status | t }}</app-status-pill
                    >
                  </button>
                </li>
              }
            </ul>
          }
        }
        @default {
          <p class="state" role="status">{{ 'account.payments.loading' | t }}</p>
        }
      }
      <app-receipt-dialog [payment]="receipt()" (closed)="receipt.set(null)" />
    </section>
  `,
  styles: [
    `
      .page {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }
      .title {
        margin: var(--space-2) 0 0;
        font-family: var(--font-display);
        font-size: var(--fs-2xl, 30px);
        letter-spacing: -0.02em;
      }
      .sub {
        margin: 0;
        color: var(--ink-soft);
      }
      .state {
        color: var(--ink-soft);
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        align-items: flex-start;
      }
      .state p {
        margin: 0;
      }
      .list {
        list-style: none;
        margin: var(--space-2) 0 0;
        padding: 0;
        border-top: 1px solid var(--hairline);
      }
      .row {
        border-bottom: 1px solid var(--hairline);
      }
      .row-btn {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        padding: var(--space-4) 0;
        border: 0;
        background: none;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: pointer;
      }
      .row-btn:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
        border-radius: var(--radius-sm);
      }
      .main {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .amount {
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      .meta {
        font-size: var(--fs-sm);
        color: var(--ink-soft);
      }
    `,
  ],
})
export class PaymentsComponent implements OnInit {
  protected readonly receipt = signal<Payment | null>(null);
  protected readonly book = inject(LoanBookService);
  protected readonly money = formatNaira;
  protected readonly day = formatDay;
  protected readonly rows = computed(() => {
    const names = new Map(this.book.loans().map((l) => [l.id, l.productName]));
    return this.book.payments().map((p) => ({ ...p, loanName: names.get(p.loanId) ?? '' }));
  });

  ngOnInit(): void {
    void this.book.loadPayments();
    void this.book.loadLoans();
  }
}
