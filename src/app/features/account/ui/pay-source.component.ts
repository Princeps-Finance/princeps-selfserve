import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import type { PaySource, PaymentMethodCard } from '../data-access/account-contract';
import { formatNaira } from '../format';
import { TPipe } from '../../../core/i18n/t.pipe';
import { SvgIconComponent } from './svg-icon.component';

export interface PayChoice {
  source: PaySource;
  cardId?: string;
}

/** Where the money comes from: the wallet (with its balance) or one of the saved cards. */
@Component({
  selector: 'app-pay-source',
  imports: [TPipe, SvgIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="group" role="radiogroup" [attr.aria-label]="'account.pay.source' | t">
      <button
        type="button"
        role="radio"
        class="opt"
        [attr.aria-checked]="choice().source === 'wallet'"
        [disabled]="locked()"
        (click)="choice.set({ source: 'wallet' })"
      >
        <app-svg-icon name="wallet" [size]="22" />
        <span class="text">
          <span class="name">{{ 'account.pay.source.wallet' | t }}</span>
          <span class="meta" [class.is-low]="walletBalance() < amount()">{{
            money(walletBalance())
          }}</span>
        </span>
        <span class="mark" aria-hidden="true"></span>
      </button>
      @for (c of cards(); track c.id) {
        <button
          type="button"
          role="radio"
          class="opt"
          [attr.aria-checked]="choice().source === 'card' && choice().cardId === c.id"
          [disabled]="locked()"
          (click)="choice.set({ source: 'card', cardId: c.id })"
        >
          <app-svg-icon name="card" [size]="22" />
          <span class="text"
            ><span class="name">{{ c.brand }} •••• {{ c.last4 }}</span
            ><span class="meta">{{ 'account.cards.expires' | t: { date: c.expiry } }}</span></span
          >
          <span class="mark" aria-hidden="true"></span>
        </button>
      }
      @if (online()) {
        <button
          type="button"
          role="radio"
          class="opt"
          [attr.aria-checked]="choice().source === 'online'"
          [disabled]="locked()"
          (click)="choice.set({ source: 'online' })"
        >
          <app-svg-icon name="payments" [size]="22" />
          <span class="text"
            ><span class="name">{{ 'account.pay.source.online' | t }}</span
            ><span class="meta">{{ 'account.pay.source.online.hint' | t }}</span></span
          >
          <span class="mark" aria-hidden="true"></span>
        </button>
      }
    </div>
    @if (choice().source === 'wallet' && walletBalance() < amount()) {
      <p class="low" role="status">{{ 'account.pay.wallet.low' | t }}</p>
    }
  `,
  styles: [
    `
      button:disabled {
        cursor: not-allowed;
      }
      button:disabled:not([aria-checked='true']) {
        opacity: 0.5;
      }
      .group {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }
      .opt {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        width: 100%;
        min-height: 60px;
        padding: var(--space-3) var(--space-4);
        border: 2px solid transparent;
        border-radius: var(--radius-md);
        background: var(--grey-100);
        color: var(--ink);
        font: inherit;
        text-align: left;
        cursor: pointer;
      }
      .opt[aria-checked='true'] {
        border-color: var(--action-primary);
        background: var(--action-primary-soft);
      }
      .opt:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
      }
      .text {
        flex: 1;
        display: flex;
        flex-direction: column;
      }
      .name {
        font-weight: 600;
      }
      .meta {
        font-size: var(--fs-sm);
        color: var(--ink-soft);
        font-variant-numeric: tabular-nums;
      }
      .meta.is-low {
        color: var(--danger-text);
      }
      .mark {
        flex: none;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        border: 2px solid var(--input-border);
      }
      .opt[aria-checked='true'] .mark {
        border-color: var(--action-primary);
        background: radial-gradient(circle, var(--action-primary) 50%, transparent 55%);
      }
      .low {
        margin: var(--space-2) 0 0;
        color: var(--danger-text);
        font-size: var(--fs-sm);
      }
    `,
  ],
})
export class PaySourceComponent {
  readonly walletBalance = input.required<number>();
  readonly cards = input.required<PaymentMethodCard[]>();
  readonly amount = input(0);
  /** Offer "Pay online" (the provider's hosted checkout). */
  readonly online = input(false);
  readonly choice = model.required<PayChoice>();
  /** True while an earlier payment's outcome is unknown: it must be retried as it was, so the source cannot change. */
  readonly locked = input(false);
  protected readonly money = formatNaira;
}
