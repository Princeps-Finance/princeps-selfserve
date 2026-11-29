import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ACCOUNT_API } from '../data-access/account-api';
import { formatNaira } from '../format';
import { TPipe } from '../../../core/i18n/t.pipe';
import { LoanBookService } from '../loans/loan-book.service';
import { WalletService } from '../wallet/wallet.service';

type Outcome = 'checking' | 'successful' | 'failed' | 'slow';
const TRIES = 8;
const GAP_MS = 2000;

/**
 * Where the payment partner sends the customer back after "Pay online". The address says nothing about whether the money
 * arrived (anyone can type it): this page asks our server, which hears from the payment partner directly, and shows that.
 */
@Component({
  selector: 'app-pay-return',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page" aria-live="polite">
      @switch (outcome()) {
        @case ('successful') {
          <h1 class="title">{{ 'account.pay.done.title' | t }}</h1>
          <p class="big">{{ money(amount()) }}</p>
          <p class="sub">{{ 'account.pay.done.ref' | t: { ref: reference() } }}</p>
        }
        @case ('failed') {
          <h1 class="title">{{ 'account.payreturn.failed.title' | t }}</h1>
          <p class="sub">{{ 'account.payreturn.failed.body' | t }}</p>
        }
        @case ('slow') {
          <h1 class="title">{{ 'account.payreturn.slow.title' | t }}</h1>
          <p class="sub">{{ 'account.payreturn.slow.body' | t }}</p>
        }
        @default {
          <p class="sub" role="status">{{ 'account.payreturn.checking' | t }}</p>
        }
      }
      @if (outcome() !== 'checking') {
        <button type="button" class="cta" (click)="done()">
          <span>{{ 'account.common.done' | t }}</span>
        </button>
      }
    </section>
  `,
  styles: [
    '.page { display: flex; flex-direction: column; gap: var(--space-3); padding-top: var(--space-6); max-width: 480px; } .title { margin: 0; font-family: var(--font-display); font-size: var(--fs-xl); } .big { margin: 0; font: 700 40px var(--font-display); } .sub { margin: 0; color: var(--ink-soft); }',
  ],
})
export class PayReturnComponent implements OnInit, OnDestroy {
  /** From the address (`?reference=`). */
  /** From the address the provider sends the customer back to (`?reference=`). It proves nothing: the server is asked. */
  readonly reference = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('reference') ?? '');
  private readonly api = inject(ACCOUNT_API);
  private readonly router = inject(Router);
  private readonly book = inject(LoanBookService);
  private readonly wallet = inject(WalletService);
  protected readonly money = formatNaira;
  protected readonly outcome = signal<Outcome>('checking');
  protected readonly amount = signal(0);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private gone = false;

  ngOnInit(): void {
    void this.check(0);
  }

  private async check(n: number): Promise<void> {
    if (this.gone) return;
    if (!this.reference()) {
      this.outcome.set('failed');
      return;
    }
    try {
      const r = await this.api.getPaymentStatus(this.reference());
      if (r.status === 'successful') {
        this.amount.set(r.amount);
        this.outcome.set('successful');
        void this.book.loadLoans(true);
        void this.book.loadPayments(true);
        this.wallet.refreshAll();
        return;
      }
      if (r.status === 'failed') {
        this.outcome.set('failed');
        return;
      }
    } catch {
      /* ask again */
    }
    if (n + 1 >= TRIES) {
      this.outcome.set('slow');
      return;
    }
    this.timer = setTimeout(() => void this.check(n + 1), GAP_MS);
  }

  protected done(): void {
    void this.router.navigateByUrl('/account/loans');
  }

  ngOnDestroy(): void {
    this.gone = true;
    if (this.timer) clearTimeout(this.timer);
  }
}
