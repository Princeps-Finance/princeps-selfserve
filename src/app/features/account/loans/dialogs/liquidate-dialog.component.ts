import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import type { LoanAccount, PayResult, PayoffQuote } from '../../data-access/account-contract';
import { ACCOUNT_API } from '../../data-access/account-api';
import { formatNaira } from '../../format';
import { MoneyAttempts } from '../../money-attempts.service';
import { LangService } from '../../../../core/i18n/lang.service';
import { TPipe } from '../../../../core/i18n/t.pipe';
import { LoanBookService } from '../loan-book.service';
import { WalletService } from '../../wallet/wallet.service';
import { ModalComponent } from '../../ui/modal.component';
import { PayChoice, PaySourceComponent } from '../../ui/pay-source.component';

type Phase = 'loading' | 'quote' | 'unavailable' | 'working' | 'done';

/**
 * Pay off a loan. The server prices the payoff (a quote with an id and an expiry); the customer pays exactly that amount.
 * When the quote runs out the app asks for a fresh one; it never works out the figure itself.
 */
@Component({
  selector: 'app-liquidate-dialog',
  imports: [ModalComponent, PaySourceComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [open]="open()" [title]="'account.liq.title' | t" (closed)="close()">
      <div class="body">
        @switch (phase()) {
          @case ('loading') {
            <p class="sub" role="status">{{ 'account.liq.loading' | t }}</p>
          }
          @case ('unavailable') {
            <h2 class="title">{{ 'account.liq.title' | t }}</h2>
            <p class="error" role="alert">{{ 'account.liq.unavailable' | t }}</p>
            <button type="button" class="alt" (click)="load()">
              {{ 'account.common.retry' | t }}
            </button>
          }
          @case ('done') {
            <h2 class="title">{{ 'account.liq.done.title' | t }}</h2>
            <p class="big">{{ money(paid()?.amount ?? quote()?.amount ?? 0) }}</p>
            <p class="sub">{{ 'account.liq.done.body' | t: { name: loan().productName } }}</p>
            <p class="sub">{{ 'account.pay.done.ref' | t: { ref: paid()?.reference ?? '' } }}</p>
            <button type="button" class="cta" (click)="close()">
              <span>{{ 'account.common.done' | t }}</span>
            </button>
          }
          @default {
            @if (quote(); as q) {
              <h2 class="title">{{ 'account.liq.title' | t }}</h2>
              <p class="sub">{{ loan().productName }}</p>
              <p class="label">{{ 'account.liq.amount' | t }}</p>
              <p class="big">{{ money(q.amount) }}</p>
              <dl class="rows">
                <div>
                  <dt>{{ 'account.liq.principal' | t }}</dt>
                  <dd>{{ money(q.breakdown.principal) }}</dd>
                </div>
                <div>
                  <dt>{{ 'account.liq.interest' | t }}</dt>
                  <dd>{{ money(q.breakdown.interest) }}</dd>
                </div>
                @if (q.breakdown.fees > 0) {
                  <div>
                    <dt>{{ 'account.liq.fees' | t }}</dt>
                    <dd>{{ money(q.breakdown.fees) }}</dd>
                  </div>
                }
                @if (q.breakdown.penalties > 0) {
                  <div>
                    <dt>{{ 'account.liq.penalties' | t }}</dt>
                    <dd>{{ money(q.breakdown.penalties) }}</dd>
                  </div>
                }
                @if (q.breakdown.earlySettlementFee > 0) {
                  <div>
                    <dt>{{ 'account.liq.early' | t }}</dt>
                    <dd>{{ money(q.breakdown.earlySettlementFee) }}</dd>
                  </div>
                }
                @if (q.breakdown.rebate > 0) {
                  <div>
                    <dt>{{ 'account.liq.rebate' | t }}</dt>
                    <dd>−{{ money(q.breakdown.rebate) }}</dd>
                  </div>
                }
              </dl>
              @if (expired()) {
                <p class="error" role="alert">{{ 'account.liq.expired' | t }}</p>
                <button type="button" class="alt" (click)="load()">
                  {{ 'account.liq.refresh' | t }}
                </button>
              } @else {
                <p class="note">{{ 'account.liq.valid' | t: { time: remaining() } }}</p>
                <app-pay-source
                  [walletBalance]="walletBalance()"
                  [cards]="wallet.cards()"
                  [amount]="q.amount"
                  [locked]="locked()"
                  [(choice)]="choice"
                />
                @if (failure()) {
                  <p class="error" role="alert">{{ failure() }}</p>
                }
                <button type="button" class="cta" [disabled]="!canPay()" (click)="pay()">
                  <span>{{
                    (phase() === 'working' ? 'account.pay.working' : 'account.liq.cta')
                      | t: { amount: money(q.amount) }
                  }}</span>
                </button>
              }
            }
          }
        }
      </div>
    </app-modal>
  `,
  styles: [
    `
      .body {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }
      .title {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--fs-xl);
        font-weight: 600;
      }
      .sub {
        margin: 0;
        color: var(--ink-soft);
      }
      .label {
        margin: var(--space-2) 0 0;
        color: var(--ink-soft);
        font-size: var(--fs-sm);
      }
      .big {
        margin: 0;
        font: 700 40px var(--font-display);
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
      }
      .rows {
        margin: 0;
        border-top: 1px solid var(--hairline);
      }
      .rows > div {
        display: flex;
        justify-content: space-between;
        gap: var(--space-3);
        padding: var(--space-3) 0;
        border-bottom: 1px solid var(--hairline);
      }
      .rows dt {
        color: var(--ink-soft);
      }
      .rows dd {
        margin: 0;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      .note {
        margin: 0;
        font-size: var(--fs-sm);
        color: var(--ink-muted);
      }
      .error {
        margin: 0;
        color: var(--danger-text);
        font-size: var(--fs-sm);
      }
    `,
  ],
})
export class LiquidateDialogComponent implements OnDestroy {
  readonly open = input(false);
  readonly loan = input.required<LoanAccount>();
  readonly closed = output<void>();

  private readonly api = inject(ACCOUNT_API);
  private readonly lang = inject(LangService);
  private readonly book = inject(LoanBookService);
  protected readonly wallet = inject(WalletService);
  protected readonly money = formatNaira;

  protected readonly phase = signal<Phase>('loading');
  protected readonly quote = signal<PayoffQuote | null>(null);
  protected readonly failure = signal('');
  protected readonly paid = signal<Extract<PayResult, { status: 'successful' }> | null>(null);
  protected readonly choice = signal<PayChoice>({ source: 'wallet' });
  private readonly now = signal(Date.now());
  private readonly attempts = inject(MoneyAttempts);
  /** One payoff attempt per loan: reopening this window finds it again instead of fetching a new quote. */
  private readonly attemptId = computed(() => `liq:${this.loan().id}`);
  /** An earlier payoff's outcome is not known yet: its quote is shown again and can only be waited for or retried unchanged. */
  protected readonly locked = computed(() => !!this.attempts.unresolved(this.attemptId()));
  private timer: ReturnType<typeof setInterval> | null = null;

  protected readonly expired = computed(() => {
    const q = this.quote();
    return !!q && Date.parse(q.expiresAt) <= this.now();
  });
  protected readonly remaining = computed(() => {
    const q = this.quote();
    if (!q) return '';
    const s = Math.max(0, Math.ceil((Date.parse(q.expiresAt) - this.now()) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });
  protected readonly walletBalance = computed(() => this.wallet.wallet()?.balance ?? 0);
  protected readonly canPay = computed(() => {
    const q = this.quote();
    return (
      !!q &&
      this.phase() === 'quote' &&
      // An unclear payoff is retried as it was even after its quote expired: the server then answers clearly either way.
      (!this.expired() || this.locked()) &&
      (this.choice().source === 'card' || this.walletBalance() >= q.amount)
    );
  });

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => void this.load());
      else untracked(() => this.stopTimer());
    });
  }

  protected async load(): Promise<void> {
    this.failure.set('');
    this.paid.set(null);
    void this.wallet.loadWallet(true);
    void this.wallet.loadCards(true);
    const pending = this.attempts.unresolved<PayResult>(this.attemptId());
    if (pending?.details.quote) {
      // Closing the window did not cancel that payoff. Show its quote again, then wait for it or offer it again as it was.
      const { quote, source, cardId } = pending.details;
      this.quote.set(quote);
      this.choice.set({ source, ...(cardId ? { cardId } : {}) });
      this.now.set(Date.now());
      this.startTimer();
      if (pending.running) {
        this.phase.set('working');
        void pending.running.then((res) => this.settle(res));
      } else {
        this.phase.set('quote');
        this.failure.set(this.lang.t('account.pay.fail.service-down'));
      }
      return;
    }
    this.phase.set('loading');
    this.quote.set(null);
    try {
      const q = await this.api.getPayoffQuote(this.loan().id);
      if (!q) {
        this.phase.set('unavailable');
        return;
      }
      this.quote.set(q);
      this.phase.set('quote');
      this.now.set(Date.now());
      this.startTimer();
    } catch {
      this.phase.set('unavailable');
    }
  }

  protected async pay(): Promise<void> {
    const q = this.quote();
    if (!q || !this.canPay()) return;
    this.failure.set('');
    this.phase.set('working');
    const c = this.choice();
    const loanId = this.loan().id;
    // The attempt (and its idempotency key) outlives this window: reopening it or retrying after a dropped connection never pays twice.
    const res = await this.attempts.run<PayResult>(
      this.attemptId(),
      { amount: q.amount, source: c.source, ...(c.cardId ? { cardId: c.cardId } : {}), quote: q },
      (key, d) =>
        this.api.liquidate({
          loanId,
          quoteId: d.quote?.quoteId ?? q.quoteId,
          source: d.source,
          ...(d.cardId ? { cardId: d.cardId } : {}),
          idempotencyKey: key,
        }),
    );
    this.settle(res);
  }

  /** Shows an answer once, whether it reached the window that sent the payoff or one reopened while it ran. */
  private settle(res: PayResult): void {
    if (this.phase() !== 'working') return;
    if (res.status === 'successful') {
      this.paid.set(res);
      this.phase.set('done');
      this.stopTimer();
      void this.book.loadLoans(true);
      void this.book.loadPayments(true);
      this.wallet.refreshAll();
    } else if (res.status === 'redirect') {
      window.location.assign(res.url);
    } else {
      this.phase.set('quote');
      this.failure.set(this.lang.t(`account.pay.fail.${res.reason}`));
    }
  }

  private startTimer(): void {
    this.stopTimer();
    this.timer = setInterval(() => this.now.set(Date.now()), 1000);
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  protected close(): void {
    this.stopTimer();
    this.closed.emit();
  }

  ngOnDestroy(): void {
    this.stopTimer();
  }
}
