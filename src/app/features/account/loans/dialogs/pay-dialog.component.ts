import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import type { LoanAccount, PayResult } from '../../data-access/account-contract';
import { ACCOUNT_API } from '../../data-access/account-api';
import { formatNaira } from '../../format';
import { MoneyAttempts } from '../../money-attempts.service';
import { LangService } from '../../../../core/i18n/lang.service';
import { TPipe } from '../../../../core/i18n/t.pipe';
import { LoanBookService } from '../loan-book.service';
import { WalletService } from '../../wallet/wallet.service';
import { ModalComponent } from '../../ui/modal.component';
import { PayChoice, PaySourceComponent } from '../../ui/pay-source.component';

type Phase = 'form' | 'working' | 'done' | 'failed';

/** Pay now: how much, from where, a fresh code, then the result. Every figure and the outcome come from the server. */
@Component({
  selector: 'app-pay-dialog',
  imports: [ModalComponent, PaySourceComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [open]="open()" [title]="'account.pay.title' | t" (closed)="close()">
      <div class="body">
        @switch (phase()) {
          @case ('done') {
            <h2 class="title">{{ 'account.pay.done.title' | t }}</h2>
            <p class="big">{{ money(paid()?.amount ?? amount()) }}</p>
            <p class="sub">{{ 'account.pay.done.ref' | t: { ref: paid()?.reference ?? '' } }}</p>
            <button type="button" class="cta" (click)="close()">
              <span>{{ 'account.common.done' | t }}</span>
            </button>
          }
          @default {
            <h2 class="title">{{ 'account.pay.title' | t }}</h2>
            <p class="sub">
              {{ loan().productName }} · {{ 'account.loans.owed' | t }}
              {{ money(loan().outstanding) }}
            </p>

            <div class="chips" role="group" [attr.aria-label]="'account.pay.amount' | t">
              <button
                type="button"
                class="chip"
                [attr.aria-pressed]="mode() === 'due'"
                [disabled]="locked()"
                (click)="pick('due')"
              >
                {{ 'account.pay.due' | t }} · {{ money(dueAmount()) }}
              </button>
              <button
                type="button"
                class="chip"
                [attr.aria-pressed]="mode() === 'other'"
                [disabled]="locked()"
                (click)="pick('other')"
              >
                {{ 'account.pay.other' | t }}
              </button>
            </div>
            @if (mode() === 'other') {
              <label class="label" for="pay-amount">{{ 'account.pay.amount' | t }}</label>
              <div class="amount">
                <span aria-hidden="true">₦</span>
                <input
                  id="pay-amount"
                  class="input"
                  type="text"
                  inputmode="numeric"
                  autocomplete="off"
                  [value]="typed()"
                  [disabled]="locked()"
                  (input)="onType($event)"
                />
              </div>
              @if (typed() && !valid()) {
                <p class="error" role="alert">
                  {{ 'account.pay.amount.invalid' | t: { max: money(loan().outstanding) } }}
                </p>
              }
            }

            <app-pay-source
              [walletBalance]="walletBalance()"
              [cards]="wallet.cards()"
              [amount]="amount()"
              [online]="true"
              [locked]="locked()"
              [(choice)]="choice"
            />

            @if (failure()) {
              <p class="error" role="alert">{{ failure() }}</p>
            }
            <button type="button" class="cta" [disabled]="!canPay()" (click)="pay()">
              <span>{{
                (phase() === 'working' ? 'account.pay.working' : 'account.pay.cta')
                  | t: { amount: money(amount()) }
              }}</span>
            </button>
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
      .big {
        margin: 0;
        font: 700 40px var(--font-display);
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
      }
      .chips {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
      }
      .chip {
        min-height: 44px;
        padding: 0 var(--space-4);
        border: 1px solid var(--hairline-strong);
        border-radius: var(--radius-pill);
        background: var(--surface-0);
        color: var(--ink);
        font: inherit;
        font-weight: 500;
        cursor: pointer;
      }
      .chip[aria-pressed='true'] {
        background: var(--action-primary);
        border-color: var(--action-primary);
        color: var(--action-on-primary);
      }
      .chip:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
      }
      .label {
        font-size: var(--fs-sm);
        font-weight: 500;
      }
      .amount {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: 0 var(--space-4);
        border: 1px solid var(--input-border);
        border-radius: var(--input-radius);
        background: var(--input-bg);
      }
      .amount:focus-within {
        border-color: var(--input-border-focus);
        box-shadow: var(--input-shadow-focus);
      }
      .input {
        flex: 1;
        min-width: 0;
        min-height: var(--input-height);
        border: 0;
        background: transparent;
        color: var(--ink);
        font: 600 24px var(--font-display);
        outline: none;
      }
      .error {
        margin: 0;
        color: var(--danger-text);
        font-size: var(--fs-sm);
      }
    `,
  ],
})
export class PayDialogComponent {
  readonly open = input(false);
  readonly loan = input.required<LoanAccount>();
  readonly closed = output<void>();

  private readonly api = inject(ACCOUNT_API);
  private readonly lang = inject(LangService);
  private readonly book = inject(LoanBookService);
  protected readonly wallet = inject(WalletService);
  protected readonly money = formatNaira;

  private readonly attempts = inject(MoneyAttempts);
  /** One attempt per loan: reopening this dialog finds it again. */
  private readonly attemptId = computed(() => `pay:${this.loan().id}`);
  /** An earlier payment's outcome is not known yet: it is shown as it was and can only be waited for or retried unchanged. */
  protected readonly locked = computed(() => !!this.attempts.unresolved(this.attemptId()));
  protected readonly phase = signal<Phase>('form');
  protected readonly mode = signal<'due' | 'other'>('due');
  protected readonly typed = signal('');
  protected readonly failure = signal('');
  protected readonly paid = signal<Extract<PayResult, { status: 'successful' }> | null>(null);
  protected readonly choice = signal<PayChoice>({ source: 'wallet' });

  protected readonly dueAmount = computed(() =>
    Math.min(
      this.loan().outstanding,
      this.loan().arrears > 0 ? this.loan().arrears : this.loan().monthlyRepayment,
    ),
  );
  protected readonly amount = computed(() =>
    this.mode() === 'due' ? this.dueAmount() : Number(this.typed().replace(/\D/g, '')) || 0,
  );
  protected readonly valid = computed(
    () => this.amount() >= 100 && this.amount() <= this.loan().outstanding,
  );
  protected readonly walletBalance = computed(() => this.wallet.wallet()?.balance ?? 0);
  protected readonly canPay = computed(
    () =>
      this.phase() !== 'working' &&
      this.valid() &&
      (this.choice().source !== 'wallet' || this.walletBalance() >= this.amount()),
  );

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.reset());
    });
  }

  private reset(): void {
    this.paid.set(null);
    void this.wallet.loadWallet(true);
    const pending = this.attempts.unresolved<PayResult>(this.attemptId());
    if (pending) {
      // Closing the window did not cancel that payment. Show exactly what was sent, then wait for it or offer it again as it was.
      const { amount, source, cardId } = pending.details;
      this.mode.set(amount === this.dueAmount() ? 'due' : 'other');
      this.typed.set(amount.toLocaleString('en-NG'));
      this.choice.set({ source, ...(cardId ? { cardId } : {}) });
      void this.wallet.loadCards(true);
      if (pending.running) {
        this.phase.set('working');
        this.failure.set('');
        void pending.running.then((res) => this.settle(res));
      } else {
        this.phase.set('failed');
        this.failure.set(this.lang.t('account.pay.fail.service-down'));
      }
      return;
    }
    this.phase.set('form');
    this.mode.set('due');
    this.typed.set('');
    this.failure.set('');
    void this.wallet.loadCards(true).then(() => {
      if (this.locked()) return;
      const def = this.wallet.cards().find((c) => c.isDefault);
      // Start on the wallet when it covers the amount; otherwise on the default card.
      this.choice.set(
        this.walletBalance() >= this.amount() || !def
          ? { source: 'wallet' }
          : { source: 'card', cardId: def.id },
      );
    });
  }

  protected pick(mode: 'due' | 'other'): void {
    if (this.locked()) return;
    this.mode.set(mode);
    this.failure.set('');
  }

  protected onType(evt: Event): void {
    if (this.locked()) return;
    const el = evt.target as HTMLInputElement;
    const digits = el.value.replace(/\D/g, '');
    this.typed.set(digits ? Number(digits).toLocaleString('en-NG') : '');
    el.value = this.typed();
  }

  protected async pay(): Promise<void> {
    if (!this.canPay()) return;
    this.failure.set('');
    // Locked at once: a second tap while this one runs does nothing. The attempt (and its idempotency key) outlives this window,
    // so closing and reopening it, or retrying after a dropped connection, can never charge twice.
    this.phase.set('working');
    const c = this.choice();
    const loanId = this.loan().id;
    const res = await this.attempts.run<PayResult>(
      this.attemptId(),
      { amount: this.amount(), source: c.source, ...(c.cardId ? { cardId: c.cardId } : {}) },
      (key, d) =>
        this.api.payLoan({
          loanId,
          amount: d.amount,
          source: d.source,
          ...(d.cardId ? { cardId: d.cardId } : {}),
          idempotencyKey: key,
        }),
    );
    this.settle(res);
  }

  /** Shows an answer once, whether it reached the window that sent the payment or one reopened while it ran. */
  private settle(res: PayResult): void {
    if (this.phase() !== 'working') return;
    if (res.status === 'redirect') {
      // The provider's page takes the payment; the customer comes back to a page that shows the result.
      window.location.assign(res.url);
      return;
    }
    if (res.status === 'successful') {
      this.paid.set(res);
      this.phase.set('done');
      void this.book.loadLoans(true);
      void this.book.loadPayments(true);
      this.wallet.refreshAll();
    } else {
      // A clear "no" ends the attempt; a dropped connection keeps it (see MoneyAttempts), so "try again" resends it unchanged.
      this.phase.set('failed');
      this.failure.set(this.lang.t(`account.pay.fail.${res.reason}`));
    }
  }

  protected close(): void {
    this.closed.emit();
  }
}
