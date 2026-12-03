import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { TPipe } from '../../../core/i18n/t.pipe';

/**
 * A saved payment card drawn like a real one: an orange fill with a very soft pattern and a shadow, the Princeps logo,
 * and the card network bottom right. The front shows no digits. A secondary button turns the card over to reveal the
 * details (network, last four digits, expiry). It is a picture of what the provider told us; the full number never reaches the app.
 */
@Component({
  selector: 'app-payment-card',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-flipped]': 'flipped()' },
  template: `
    <div class="scene">
      <div class="card" [class.is-flipped]="flipped()">
        <div class="face front" [attr.aria-hidden]="flipped() ? 'true' : null">
          <span class="top">
            <img
              class="logo"
              src="brand/princeps-logo-dark.svg"
              height="26"
              width="120"
              alt="Princeps"
            />
            @if (isDefault()) {
              <span class="tag">{{ 'account.cards.default' | t }}</span>
            }
          </span>
          <span class="bottom">
            <span class="chip" aria-hidden="true"></span>
            @if (key() === 'mastercard') {
              <span class="mc" aria-hidden="true"><i></i><i></i></span>
            } @else if (key() === 'visa') {
              <span class="visa" aria-hidden="true">VISA</span>
            } @else {
              <span class="other">{{ brand() }}</span>
            }
          </span>
        </div>
        <div class="face back" [attr.aria-hidden]="flipped() ? null : 'true'">
          <span class="stripe" aria-hidden="true"></span>
          <dl class="details">
            <div>
              <dt>{{ 'account.cards.detail.network' | t }}</dt>
              <dd>{{ brand() }}</dd>
            </div>
            <div>
              <dt>{{ 'account.cards.detail.ending' | t }}</dt>
              <dd class="mono">{{ last4() }}</dd>
            </div>
            <div>
              <dt>{{ 'account.cards.detail.expires' | t }}</dt>
              <dd class="mono">{{ expiry() }}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
    <button
      type="button"
      class="reveal"
      [attr.aria-pressed]="flipped()"
      (click)="flipped.set(!flipped())"
    >
      {{ (flipped() ? 'account.cards.hide' : 'account.cards.reveal') | t }}
    </button>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        --pc-fill: var(--orange-600);
      }
      .scene {
        perspective: 1000px;
      }
      .card {
        position: relative;
        aspect-ratio: 1.6 / 1;
        transform-style: preserve-3d;
        transition: transform 700ms cubic-bezier(0.2, 0.7, 0.1, 1);
      }
      .card.is-flipped {
        transform: rotateY(180deg);
      }
      .face {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        padding: var(--space-4) var(--space-5);
        border-radius: var(--radius-lg);
        background: var(--pc-fill);
        color: #fff;
        overflow: hidden;
        box-shadow: 0 12px 24px -10px rgba(120, 40, 5, 0.6);
        -webkit-backface-visibility: hidden;
        backface-visibility: hidden;
      }
      /* The pattern: two big, barely-there shapes. */
      .face::before {
        content: '';
        position: absolute;
        right: -50px;
        top: -70px;
        width: 220px;
        height: 220px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.07);
      }
      .face::after {
        content: '';
        position: absolute;
        left: -60px;
        bottom: -90px;
        width: 240px;
        height: 240px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.05);
      }
      .face > * {
        position: relative;
        z-index: 1;
      }
      .back {
        transform: rotateY(180deg);
        justify-content: flex-start;
        padding-top: var(--space-5);
        gap: var(--space-4);
      }
      .top {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      /* The logo is drawn all white so it sits on the orange. */
      .logo {
        height: 26px;
        width: auto;
        filter: brightness(0) invert(1);
      }
      .tag {
        font: 600 var(--fs-sm) var(--font-sans);
        padding: 3px 10px;
        border-radius: var(--radius-pill);
        background: rgba(255, 255, 255, 0.22);
      }
      .bottom {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
      }
      .chip {
        width: 34px;
        height: 26px;
        border-radius: 6px;
        background: linear-gradient(135deg, rgba(255, 255, 255, 0.6), rgba(255, 255, 255, 0.25));
      }
      .visa {
        font: italic 800 26px/1 var(--font-display);
        letter-spacing: -0.02em;
      }
      .other {
        font: 700 var(--fs-md) var(--font-display);
      }
      .mc {
        display: inline-flex;
      }
      .mc i {
        width: 28px;
        height: 28px;
        border-radius: 50%;
        background: #eb001b;
      }
      .mc i + i {
        margin-left: -11px;
        background: rgba(247, 158, 27, 0.95);
      }
      .stripe {
        display: block;
        height: 34px;
        margin: 0 calc(var(--space-5) * -1);
        background: rgba(0, 0, 0, 0.28);
      }
      .details {
        margin: 0;
        display: grid;
        gap: var(--space-2);
      }
      .details > div {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: var(--space-3);
      }
      .details dt {
        font-size: var(--fs-sm);
        opacity: 0.85;
      }
      .details dd {
        margin: 0;
        font-weight: 600;
      }
      .mono {
        font-family: var(--font-sans);
        font-variant-numeric: tabular-nums;
        letter-spacing: 0.02em;
      }
      .reveal {
        align-self: stretch;
        width: 100%;
        min-height: 44px;
        padding: 0 var(--space-5);
        border: 1px solid var(--hairline-strong);
        border-radius: var(--radius-pill);
        background: var(--surface-2);
        color: var(--ink);
        font: inherit;
        font-weight: 600;
        cursor: pointer;
        transition: background 160ms ease;
      }
      @media (hover: hover) and (pointer: fine) {
        .reveal:hover {
          background: var(--hairline-strong);
        }
      }
      .reveal:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
      }
      @media (prefers-reduced-motion: reduce) {
        .card {
          transition: none;
        }
      }
    `,
  ],
})
export class PaymentCardComponent {
  readonly brand = input.required<string>();
  readonly last4 = input.required<string>();
  readonly expiry = input('');
  readonly isDefault = input(false);
  protected readonly flipped = signal(false);
  protected readonly key = computed(() => this.brand().toLowerCase().replace(/\s/g, ''));
}
