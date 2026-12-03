import { IconComponent } from '../../../shared/components/icon.component';
import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'app-promo-card',
  imports: [IconComponent, NgOptimizedImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-fluid]': 'fluid() ? "" : null' },
  template: `
    <section class="card glass" [attr.aria-labelledby]="'promo-title'">
      <div class="media">
        <img [ngSrc]="imageSrc()" [width]="664" [height]="420" [alt]="imageAlt()" />
        @if (dismissible()) {
          <button
            type="button"
            class="close"
            [attr.aria-label]="dismissLabel()"
            (click)="dismissed.emit()"
          >
            <app-icon name="bold-close" [size]="14" />
          </button>
        }
      </div>
      <div class="body">
        <h2 id="promo-title" class="title">
          {{ title() }}
          @if (badge()) {
            <span class="badge">{{ badge() }}</span>
          }
        </h2>
        <p class="desc">{{ description() }}</p>
        <button type="button" class="promo-cta" (click)="action.emit()">{{ ctaLabel() }}</button>
      </div>
    </section>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 268px;
        max-width: calc(100vw - 32px);
      }
      :host([data-fluid]) {
        width: 100%;
        max-width: none;
      }
      .card {
        border-radius: var(--radius-lg);
        box-shadow: var(--card-shadow);
        overflow: hidden;
      }
      @media (min-width: 768px) {
        :host([data-fluid]) .card {
          display: grid;
          grid-template-columns: 240px 1fr;
          align-items: center;
        }
        :host([data-fluid]) .media {
          aspect-ratio: auto;
          height: 100%;
          min-height: 150px;
        }
        :host([data-fluid]) .body {
          display: grid;
          grid-template-columns: 1fr auto;
          align-items: center;
          column-gap: var(--space-6);
          padding: var(--space-5) var(--space-6);
        }
        :host([data-fluid]) .title,
        :host([data-fluid]) .desc {
          grid-column: 1;
        }
        :host([data-fluid]) .desc {
          margin: var(--space-1) 0 0;
        }
        :host([data-fluid]) .promo-cta {
          grid-column: 2;
          grid-row: 1 / span 2;
          width: auto;
          padding: 0 var(--space-6);
        }
      }
      .media {
        position: relative;
        background: var(--grey-100);
        aspect-ratio: 664 / 420;
      }
      .media img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .close {
        position: absolute;
        top: 8px;
        right: 8px;
        width: 28px;
        height: 28px;
        border: 0;
        border-radius: 50%;
        display: grid;
        place-items: center;
        cursor: pointer;
        background: var(--scrim);
        color: var(--on-dark);
        transition: background 120ms ease;
      }
      @media (hover: hover) and (pointer: fine) {
        .close:hover {
          background: var(--scrim-strong);
        }
      }
      .close:focus-visible,
      .promo-cta:focus-visible {
        outline: 2px solid var(--focus-color);
        outline-offset: 2px;
      }
      .close:focus-visible {
        outline-color: var(--on-dark);
      }
      .body {
        padding: var(--space-4);
      }
      .title {
        display: flex;
        flex-direction: row;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-start;
        gap: var(--space-2);
        margin: 0;
        text-align: left;
        font: 600 15px/1.25 var(--font-sans);
        color: var(--text-primary);
      }
      .badge {
        padding: 1px var(--space-2);
        border-radius: var(--radius-pill);
        background: var(--badge-new-bg);
        color: var(--badge-new-text);
        font: 600 11px/16px var(--font-sans);
      }
      .desc {
        margin: var(--space-2) 0 var(--space-3);
        font: 400 13px/1.5 var(--font-sans);
        color: var(--grey-500);
      }
      .promo-cta {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 44px;
        padding: 0;
        border: 0;
        border-radius: var(--btn-radius);
        background: var(--action-primary);
        color: var(--action-on-primary);
        font: var(--btn-weight) 14px/1 var(--font-sans);
        cursor: pointer;
        transition: background 120ms ease;
      }
      @media (hover: hover) and (pointer: fine) {
        .promo-cta:hover {
          background: var(--action-primary-hover);
        }
      }
      .promo-cta:active {
        background: var(--action-primary-active);
      }
      @media (prefers-reduced-motion: reduce) {
        .close,
        .promo-cta {
          transition: none;
        }
      }
    `,
  ],
})
export class PromoCardComponent {
  readonly title = input.required<string>();
  readonly description = input.required<string>();
  readonly ctaLabel = input.required<string>();
  readonly imageSrc = input('brand/promo-illustration.svg');
  readonly imageAlt = input('');
  readonly badge = input<string>();
  readonly dismissLabel = input('Dismiss');
  readonly dismissible = input(true);
  /** Fills the width of its column instead of the small floating size. */
  readonly fluid = input(false);
  readonly action = output<void>();
  readonly dismissed = output<void>();
}
