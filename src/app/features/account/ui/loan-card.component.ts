import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { LoanAccount } from '../data-access/account-contract';
import { TPipe } from '../../../core/i18n/t.pipe';
import { formatDay, formatNaira } from '../format';
import { CardComponent } from './card.component';
import { ProgressBarComponent } from './progress-bar.component';
import { StatusPillComponent } from './status-pill.component';

/** One loan as a card: what it is, what is owed, when the next payment is, and how far along it is. The same for every kind of loan. */
@Component({
  selector: 'app-loan-card',
  imports: [CardComponent, RouterLink, TPipe, ProgressBarComponent, StatusPillComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-card variant="elevated" padding="none"
      ><a class="card" [routerLink]="['/account/loans', loan().id]">
        <span class="top">
          <span class="kind">{{ 'account.loans.kind.' + loan().kind | t }}</span>
          <app-status-pill [tone]="tone()">{{
            'account.loans.status.' + loan().status | t
          }}</app-status-pill>
        </span>
        <span class="name">{{ loan().productName }}</span>
        <span class="row">
          <span class="owed">
            <span class="label">{{ 'account.loans.owed' | t }}</span>
            <span class="amount">{{ money(loan().outstanding) }}</span>
            @if (loan().nextDueDate) {
              <span class="next">{{
                'account.home.next.due'
                  | t
                    : {
                        amount: money(loan().monthlyRepayment),
                        when: 'account.home.next.on' | t: { date: day(loan().nextDueDate) },
                      }
              }}</span>
            }
          </span>
        </span>
        <app-progress-bar
          [fraction]="fraction()"
          [label]="'account.loan.repaid.label' | t: { percent: percent() }"
        />
        <span class="paid">{{
          'account.loans.repaid'
            | t
              : {
                  paid: money(loan().totalRepayable - loan().outstanding),
                  total: money(loan().totalRepayable),
                }
        }}</span>
      </a></app-card
    >
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .card {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        padding: var(--space-5);
        text-decoration: none;
        color: var(--ink);
        transition: background 140ms ease;
      }
      @media (hover: hover) and (pointer: fine) {
        .card:hover {
          background: var(--surface-1);
        }
      }
      .card:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
      }
      .top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
      }
      .kind {
        font: 600 var(--fs-md) var(--font-sans);
        color: var(--ink-soft);
      }
      .name {
        font-family: var(--font-display);
        font-size: var(--fs-lg);
        font-weight: 600;
        letter-spacing: -0.01em;
      }
      .row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-4);
      }
      .owed {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }
      .label {
        font-size: var(--fs-sm);
        color: var(--ink-soft);
      }
      .amount {
        font-family: var(--font-display);
        font-size: 28px;
        font-weight: 700;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
      }
      .next {
        font-size: var(--fs-sm);
        color: var(--ink-soft);
      }
      .paid {
        font-size: var(--fs-sm);
        color: var(--ink-muted);
      }
      @media (prefers-reduced-motion: reduce) {
        .card {
          transition: none;
        }
      }
    `,
  ],
})
export class LoanCardComponent {
  readonly loan = input.required<LoanAccount>();
  protected readonly money = formatNaira;
  protected readonly day = formatDay;
  /** Repayment is judged by amount: how much of the total cost has been paid. */
  protected readonly fraction = computed(() =>
    this.loan().totalRepayable > 0
      ? (this.loan().totalRepayable - this.loan().outstanding) / this.loan().totalRepayable
      : 0,
  );
  protected readonly percent = computed(() => Math.round(this.fraction() * 100));
  protected readonly tone = computed(() =>
    this.loan().status === 'overdue'
      ? 'danger'
      : this.loan().status === 'completed'
        ? 'neutral'
        : 'success',
  );
}
