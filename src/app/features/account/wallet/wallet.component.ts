import { CardComponent } from '../ui/card.component';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import type { PaymentMethodCard, TopUpResult } from '../data-access/account-contract';
import { ACCOUNT_API } from '../data-access/account-api';
import { formatDay, formatNaira } from '../format';
import { LangService } from '../../../core/i18n/lang.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { StepUpService } from '../step-up/step-up.service';
import { MoneyAttempts } from '../money-attempts.service';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { WalletService } from './wallet.service';
import { ModalComponent } from '../ui/modal.component';
import { PaymentCardComponent } from '../ui/payment-card.component';
import { SvgIconComponent } from '../ui/svg-icon.component';

/** The wallet: a balance, the virtual account to top it up by transfer, top-up by card (no withdrawals), saved cards, and the activity. */
/** The wallet has one top-up attempt at a time. */
const TOP_UP = 'wallet-top-up';

@Component({
  selector: 'app-wallet',
  imports: [CardComponent, PaymentCardComponent, TPipe, SvgIconComponent, ModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <h1 class="title">{{ 'account.wallet.title' | t }}</h1>

      <!-- Balance -->
      <app-card variant="elevated" class="balance">
        <p class="label" id="bal-label">{{ 'account.wallet.balance' | t }}</p>
        @switch (store.walletState()) {
          @case ('ready') {
            <p class="big">{{ money(store.wallet()?.balance ?? 0) }}</p>
            @if ((store.wallet()?.pending ?? 0) > 0) {
              <p class="note">
                {{ 'account.wallet.pending' | t: { amount: money(store.wallet()?.pending ?? 0) } }}
              </p>
            }
          }
          @case ('error') {
            <p class="error" role="alert">{{ 'account.wallet.error' | t }}</p>
            <button type="button" class="alt" (click)="store.loadWallet(true)">
              {{ 'account.common.retry' | t }}
            </button>
          }
          @default {
            <p class="msg" role="status">{{ 'account.wallet.loading' | t }}</p>
          }
        }
        <p class="note">{{ 'account.wallet.rule' | t }}</p>
        <button
          type="button"
          class="cta"
          [disabled]="store.cards().length === 0"
          (click)="openTopUp()"
        >
          <span>{{ 'account.wallet.topup' | t }}</span>
        </button>
        @if (store.cardsState() === 'ready' && store.cards().length === 0) {
          <p class="note">{{ 'account.wallet.topup.needcard' | t }}</p>
        }
      </app-card>

      <!-- Virtual account -->
      @if (store.wallet()?.virtualAccount; as va) {
        <app-card>
          <h2 class="sec" id="va-title">{{ 'account.wallet.va.title' | t }}</h2>
          <p class="note">{{ 'account.wallet.va.body' | t }}</p>
          <dl class="facts">
            <div>
              <dt>{{ 'account.wallet.va.bank' | t }}</dt>
              <dd>{{ va.bankName }}</dd>
            </div>
            <div>
              <dt>{{ 'account.wallet.va.number' | t }}</dt>
              <dd class="copy">
                <span class="mono">{{ va.accountNumber }}</span>
                <button
                  type="button"
                  class="icon-btn"
                  [attr.aria-label]="'account.wallet.va.copy' | t"
                  (click)="copy(va.accountNumber)"
                >
                  <app-svg-icon name="copy" [size]="18" />
                </button>
              </dd>
            </div>
            <div>
              <dt>{{ 'account.wallet.va.name' | t }}</dt>
              <dd>{{ va.accountName }}</dd>
            </div>
          </dl>
        </app-card>
      }

      <!-- Cards -->
      <app-card>
        <div class="sec-head">
          <h2 class="sec" id="cards-title">{{ 'account.cards.title' | t }}</h2>
          <button type="button" class="ghost" [disabled]="adding()" (click)="addCard()">
            {{ (adding() ? 'account.cards.adding' : 'account.cards.add') | t }}
          </button>
        </div>
        @switch (store.cardsState()) {
          @case ('error') {
            <p class="error" role="alert">{{ 'account.cards.error' | t }}</p>
          }
          @case ('ready') {
            @if (store.cards().length === 0) {
              <p class="msg">{{ 'account.cards.none' | t }}</p>
            } @else {
              <ul class="cards">
                @for (c of store.cards(); track c.id) {
                  <li class="card-item">
                    <app-payment-card
                      [brand]="c.brand"
                      [last4]="c.last4"
                      [expiry]="c.expiry"
                      [isDefault]="c.isDefault"
                    />
                    <span class="card-actions">
                      @if (!c.isDefault) {
                        <button type="button" class="link" (click)="makeDefault(c)">
                          {{ 'account.cards.makedefault' | t }}
                        </button>
                      }
                      <button type="button" class="link link--danger" (click)="remove(c)">
                        {{ 'account.cards.remove' | t }}
                      </button>
                    </span>
                  </li>
                }
              </ul>
            }
          }
          @default {
            <p class="msg" role="status">{{ 'account.wallet.loading' | t }}</p>
          }
        }
      </app-card>

      <!-- Activity -->
      <section aria-labelledby="act-title">
        <h2 class="sec" id="act-title">{{ 'account.wallet.activity' | t }}</h2>
        @switch (store.txState()) {
          @case ('error') {
            <p class="error" role="alert">{{ 'account.wallet.error' | t }}</p>
          }
          @case ('ready') {
            @if (store.transactions().length === 0) {
              <p class="msg">{{ 'account.wallet.activity.none' | t }}</p>
            } @else {
              <ul class="tx">
                @for (t of store.transactions(); track t.id) {
                  <li class="tx-row">
                    <span class="tx-main"
                      ><span class="tx-desc">{{ t.description }}</span
                      ><span class="tx-meta">{{ day(t.date) }} · {{ t.reference }}</span></span
                    >
                    <span class="tx-amt" [class.is-credit]="t.direction === 'credit'"
                      >{{ t.direction === 'credit' ? '+' : '−' }}{{ money(t.amount) }}</span
                    >
                  </li>
                }
              </ul>
            }
          }
          @default {
            <p class="msg" role="status">{{ 'account.wallet.loading' | t }}</p>
          }
        }
      </section>

      <!-- Top up from a card -->
      <app-modal
        [open]="topUpOpen()"
        [title]="'account.wallet.topup' | t"
        (closed)="topUpOpen.set(false)"
      >
        <div class="body">
          <h2 class="sec">{{ 'account.wallet.topup' | t }}</h2>
          <label class="label" for="tu-amount">{{ 'account.pay.amount' | t }}</label>
          <div class="amount">
            <span aria-hidden="true">₦</span
            ><input
              id="tu-amount"
              class="input"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              [value]="topUpTyped()"
              [disabled]="topUpLocked()"
              (input)="onTopUpType($event)"
            />
          </div>
          <label class="label" for="tu-card">{{ 'account.cards.title' | t }}</label>
          <select
            id="tu-card"
            class="select"
            [disabled]="topUpLocked()"
            (change)="topUpCard.set($any($event.target).value)"
          >
            @for (c of store.cards(); track c.id) {
              <option [value]="c.id" [selected]="c.id === topUpCard()">
                {{ c.brand }} •••• {{ c.last4 }}
              </option>
            }
          </select>
          @if (topUpError()) {
            <p class="error" role="alert">{{ topUpError() }}</p>
          }
          <button
            type="button"
            class="cta"
            [disabled]="topUpAmount() < 100 || topUpBusy()"
            (click)="topUp()"
          >
            <span>{{
              (topUpBusy() ? 'account.pay.working' : 'account.wallet.topup.cta')
                | t: { amount: money(topUpAmount()) }
            }}</span>
          </button>
        </div>
      </app-modal>
    </section>
  `,
  styles: [
    `
      .page {
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
      }
      .title {
        margin: var(--space-2) 0 0;
        font-family: var(--font-display);
        font-size: var(--fs-2xl, 30px);
        letter-spacing: -0.02em;
      }
      .label {
        margin: 0;
        font-size: var(--fs-sm);
        color: var(--ink-soft);
      }
      .big {
        margin: 0;
        font: 700 clamp(36px, 10vw, 48px) var(--font-display);
        letter-spacing: -0.03em;
        font-variant-numeric: tabular-nums;
      }
      .note,
      .msg {
        margin: 0;
        color: var(--ink-soft);
        font-size: var(--fs-md);
        line-height: 1.45;
      }
      .error {
        margin: 0;
        color: var(--danger-text);
        font-size: var(--fs-sm);
      }
      .sec {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--fs-lg);
        font-weight: 600;
      }
      .sec-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
      }
      .facts {
        margin: 0;
        border-top: 1px solid var(--hairline);
      }
      .facts > div {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: var(--space-4);
        padding: var(--space-3) 0;
        border-bottom: 1px solid var(--hairline);
      }
      .facts dt {
        color: var(--ink-soft);
      }
      .facts dd {
        margin: 0;
        font-weight: 600;
        text-align: right;
      }
      .copy {
        display: flex;
        align-items: center;
        gap: var(--space-2);
      }
      .mono {
        font-family: var(--font-sans);
        font-variant-numeric: tabular-nums;
        letter-spacing: 0.02em;
      }
      .icon-btn {
        width: 40px;
        height: 40px;
        display: grid;
        place-items: center;
        border: 0;
        border-radius: 50%;
        background: var(--surface-2);
        color: var(--ink);
        cursor: pointer;
      }
      .icon-btn:focus-visible,
      .link:focus-visible,
      .ghost:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
      }
      .ghost {
        min-height: 40px;
        padding: 0 var(--space-4);
        border: 1px solid var(--action-primary);
        border-radius: var(--btn-radius);
        background: transparent;
        color: var(--text-accent);
        font: inherit;
        font-weight: 600;
        cursor: pointer;
      }
      .ghost:disabled {
        opacity: 0.55;
        cursor: default;
      }
      .cards,
      .tx {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      .cards {
        display: grid;
        gap: var(--space-4);
        grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      }
      .card-item {
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
      }
      .card-actions {
        display: flex;
        gap: var(--space-4);
        padding: 0 var(--space-1);
        margin-top: calc(var(--space-1) * -1);
      }
      .card-row {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-3) 0;
        border-top: 1px solid var(--hairline);
        flex-wrap: wrap;
        color: var(--ink-soft);
      }
      .card-main {
        flex: 1;
        display: flex;
        flex-direction: column;
        min-width: 140px;
        color: var(--ink);
      }
      .card-name {
        font-weight: 600;
      }
      .card-meta {
        font-size: var(--fs-sm);
        color: var(--ink-soft);
      }
      .link {
        border: 0;
        background: none;
        padding: 0;
        min-height: var(--tap-min);
        color: var(--text-accent);
        font: inherit;
        font-weight: 500;
        text-decoration: underline;
        text-underline-offset: 3px;
        cursor: pointer;
      }
      .link--danger {
        color: var(--danger-text);
      }
      .tx {
        border-top: 1px solid var(--hairline);
        margin-top: var(--space-2);
      }
      .tx-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        padding: var(--space-3) 0;
        border-bottom: 1px solid var(--hairline);
      }
      .tx-main {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .tx-desc {
        font-weight: 500;
      }
      .tx-meta {
        font-size: var(--fs-sm);
        color: var(--ink-soft);
        overflow-wrap: anywhere;
      }
      .tx-amt {
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .tx-amt.is-credit {
        color: var(--success-text);
      }
      .body {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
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
      .select {
        min-height: var(--input-height);
        padding: 0 var(--space-4);
        border: 1px solid var(--input-border);
        border-radius: var(--input-radius);
        background: var(--input-bg);
        color: var(--ink);
        font: inherit;
      }
      @media (min-width: 1024px) {
        .page {
          display: grid;
          grid-template-columns: 1fr 1fr;
          align-items: start;
        }
        .title,
        .page > section:last-of-type,
        .page > section:nth-last-of-type(2) {
          grid-column: 1 / -1;
        }
      }
    `,
  ],
})
export class WalletComponent implements OnInit {
  protected readonly store = inject(WalletService);
  private readonly api = inject(ACCOUNT_API);
  private readonly stepUp = inject(StepUpService);
  private readonly toast = inject(ToastService);
  private readonly lang = inject(LangService);
  private readonly router = inject(Router);
  protected readonly money = formatNaira;
  protected readonly day = formatDay;

  protected readonly adding = signal(false);
  protected readonly topUpOpen = signal(false);
  protected readonly topUpTyped = signal('');
  protected readonly topUpCard = signal('');
  protected readonly topUpBusy = signal(false);
  protected readonly topUpError = signal('');
  private readonly attempts = inject(MoneyAttempts);
  /** An earlier top-up's outcome is not known yet: it can only be waited for or retried unchanged. */
  protected readonly topUpLocked = computed(() => !!this.attempts.unresolved(TOP_UP));
  protected readonly topUpAmount = computed(
    () => Number(this.topUpTyped().replace(/\D/g, '')) || 0,
  );

  ngOnInit(): void {
    void this.store.loadWallet();
    void this.store.loadCards();
    void this.store.loadTransactions();
  }

  protected async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.toast.success(this.lang.t('account.wallet.va.copied'), 2500);
    } catch {
      /* the number is on screen and can be read out */
    }
  }

  protected openTopUp(): void {
    const pending = this.attempts.unresolved<TopUpResult>(TOP_UP);
    if (pending) {
      // Closing the window did not cancel that top-up. Show exactly what was sent, then wait for it or offer it again as it was.
      this.topUpTyped.set(pending.details.amount.toLocaleString('en-NG'));
      this.topUpCard.set(pending.details.cardId ?? '');
      this.topUpOpen.set(true);
      if (pending.running) {
        this.topUpError.set('');
        this.topUpBusy.set(true);
        void pending.running.then((res) => this.settleTopUp(res));
      } else {
        this.topUpError.set(this.lang.t('account.pay.fail.service-down'));
      }
      return;
    }
    this.topUpTyped.set('');
    this.topUpError.set('');
    this.topUpCard.set(
      (this.store.cards().find((c) => c.isDefault) ?? this.store.cards()[0])?.id ?? '',
    );
    this.topUpOpen.set(true);
  }

  protected onTopUpType(evt: Event): void {
    if (this.topUpLocked()) return;
    const el = evt.target as HTMLInputElement;
    const digits = el.value.replace(/\D/g, '');
    this.topUpTyped.set(digits ? Number(digits).toLocaleString('en-NG') : '');
    el.value = this.topUpTyped();
  }

  protected async topUp(): Promise<void> {
    if (this.topUpAmount() < 100 || this.topUpBusy()) return;
    this.topUpError.set('');
    this.topUpBusy.set(true);
    // The attempt (and its idempotency key) outlives this window: reopening it or retrying after a dropped connection never charges twice.
    const res = await this.attempts.run<TopUpResult>(
      TOP_UP,
      { amount: this.topUpAmount(), source: 'card', cardId: this.topUpCard() },
      (key, d) =>
        this.api.topUpWallet({ amount: d.amount, cardId: d.cardId ?? '', idempotencyKey: key }),
    );
    this.settleTopUp(res);
  }

  /** Shows an answer once, whether it reached the window that sent the top-up or one reopened while it ran. */
  private settleTopUp(res: TopUpResult): void {
    if (!this.topUpBusy()) return;
    this.topUpBusy.set(false);
    if (res.status === 'successful') {
      this.topUpOpen.set(false);
      this.toast.success(this.lang.t('account.wallet.topup.done'), 4000);
      this.store.refreshAll();
    } else {
      // A clear "no" ends the attempt; a dropped connection keeps it (see MoneyAttempts), so "try again" resends it unchanged.
      this.topUpError.set(this.lang.t(`account.pay.fail.${res.reason}`));
    }
  }

  /** Cards are saved by the payment provider; the customer goes there and comes back to /cards/return. */
  protected async addCard(): Promise<void> {
    this.adding.set(true);
    try {
      const intent = await this.api.startAddCard();
      if (intent.action.type === 'redirect') {
        const url = intent.action.url;
        if (url.startsWith('/')) void this.router.navigateByUrl(url);
        else window.location.assign(url);
      }
    } catch {
      this.toast.error(this.lang.t('account.cards.error'), 5000);
    } finally {
      this.adding.set(false);
    }
  }

  protected async makeDefault(c: PaymentMethodCard): Promise<void> {
    try {
      await this.api.setDefaultCard(c.id);
      void this.store.loadCards(true);
    } catch {
      this.toast.error(this.lang.t('account.cards.error'));
    }
  }

  protected async remove(c: PaymentMethodCard): Promise<void> {
    const code = await this.stepUp.ask(
      this.lang.t('account.cards.remove.confirm').replace('{card}', `${c.brand} •••• ${c.last4}`),
    );
    if (!code) return;
    const ok = await this.api.removeCard(c.id, code).catch(() => false);
    if (ok) {
      this.toast.success(this.lang.t('account.cards.removed'), 3000);
      void this.store.loadCards(true);
    } else {
      this.toast.error(this.lang.t('account.pay.fail.wrong-code'));
    }
  }
}
