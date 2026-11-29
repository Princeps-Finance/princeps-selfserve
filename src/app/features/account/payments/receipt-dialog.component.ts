import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { Payment } from '../data-access/account-contract';
import { formatDay, formatNaira } from '../format';
import { LangService } from '../../../core/i18n/lang.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { LoanBookService } from '../loans/loan-book.service';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { ModalComponent } from '../ui/modal.component';
import { StatusPillComponent } from '../ui/status-pill.component';

/** The receipt for one payment: what was paid, when, how, for which loan, and its reference. It can be copied or shared. */
@Component({
  selector: 'app-receipt-dialog',
  imports: [ModalComponent, StatusPillComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal
      [open]="payment() !== null"
      [title]="'account.receipt.title' | t"
      (closed)="closed.emit()"
    >
      @if (payment(); as p) {
        <div class="body">
          <h2 class="title">{{ 'account.receipt.title' | t }}</h2>
          <p class="big">{{ money(p.amount) }}</p>
          <app-status-pill
            [tone]="
              p.status === 'successful' ? 'success' : p.status === 'pending' ? 'warning' : 'danger'
            "
            >{{ 'account.payments.status.' + p.status | t }}</app-status-pill
          >
          <dl class="rows">
            <div>
              <dt>{{ 'account.receipt.loan' | t }}</dt>
              <dd>{{ loan()?.productName ?? '—' }}</dd>
            </div>
            <div>
              <dt>{{ 'account.receipt.loanref' | t }}</dt>
              <dd class="mono">{{ loan()?.reference ?? '—' }}</dd>
            </div>
            <div>
              <dt>{{ 'account.receipt.date' | t }}</dt>
              <dd>{{ day(p.date) }}</dd>
            </div>
            <div>
              <dt>{{ 'account.receipt.method' | t }}</dt>
              <dd>{{ 'account.payments.channel.' + p.channel | t }}</dd>
            </div>
            <div>
              <dt>{{ 'account.receipt.ref' | t }}</dt>
              <dd class="mono">{{ p.reference }}</dd>
            </div>
          </dl>
          <div class="actions">
            <button type="button" class="alt" (click)="copy(p)">
              {{ 'account.receipt.copy' | t }}
            </button>
            @if (canShare) {
              <button type="button" class="alt" (click)="share(p)">
                {{ 'account.receipt.share' | t }}
              </button>
            }
          </div>
        </div>
      }
    </app-modal>
  `,
  styles: [
    `
      .body {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        align-items: flex-start;
      }
      .title {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--fs-xl);
        font-weight: 600;
      }
      .big {
        margin: 0;
        font: 700 44px var(--font-display);
        letter-spacing: -0.03em;
        font-variant-numeric: tabular-nums;
      }
      .rows {
        margin: 0;
        width: 100%;
        border-top: 1px solid var(--hairline);
      }
      .rows > div {
        display: flex;
        justify-content: space-between;
        gap: var(--space-4);
        padding: var(--space-3) 0;
        border-bottom: 1px solid var(--hairline);
      }
      .rows dt {
        color: var(--ink-soft);
      }
      .rows dd {
        margin: 0;
        font-weight: 600;
        text-align: right;
        overflow-wrap: anywhere;
      }
      .mono {
        font-family: var(--font-sans);
        font-variant-numeric: tabular-nums;
        letter-spacing: 0.02em;
      }
      .actions {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        width: 100%;
      }
    `,
  ],
})
export class ReceiptDialogComponent {
  readonly payment = input<Payment | null>(null);
  readonly closed = output<void>();

  private readonly book = inject(LoanBookService);
  private readonly toast = inject(ToastService);
  private readonly lang = inject(LangService);
  protected readonly money = formatNaira;
  protected readonly day = formatDay;
  protected readonly canShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  protected readonly loan = computed(
    () => this.book.loans().find((l) => l.id === this.payment()?.loanId) ?? null,
  );

  private text(p: Payment): string {
    const loan = this.loan();
    return `${this.lang.t('account.receipt.title')}\n${formatNaira(p.amount)} · ${formatDay(p.date)}\n${loan ? loan.productName + ' (' + loan.reference + ')\n' : ''}${this.lang.t('account.receipt.ref')}: ${p.reference}`;
  }

  protected async copy(p: Payment): Promise<void> {
    try {
      await navigator.clipboard.writeText(p.reference);
      this.toast.success(this.lang.t('account.receipt.copied'), 2500);
    } catch {
      /* the reference is on screen and can be read out */
    }
  }

  protected async share(p: Payment): Promise<void> {
    try {
      await navigator.share({ title: this.lang.t('account.receipt.title'), text: this.text(p) });
    } catch {
      /* the customer closed the share sheet */
    }
  }
}
