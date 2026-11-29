import { ChangeDetectionStrategy, Component, input } from '@angular/core';

let nextId = 0;

/**
 * The design-system card (DESIGN-SYSTEM.md §5.4). One component for every panel in the app.
 * - `flat` (default): surface background, a hairline border, no shadow.
 * - `elevated`: no border, a soft shadow and a larger radius. For the main panel of a screen.
 * - `hero`: filled navy with light text. For a headline summary or a call to action.
 * - `accent`: a tinted panel for a note that should stand out.
 * `padding="none"` lets a link or a table fill the card edge to edge.
 */
@Component({
  selector: 'app-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[attr.data-variant]': 'variant()',
    '[attr.data-padding]': 'padding()',
    '[attr.data-tone]': 'tone()',
  },
  template: `
    <section class="card" [attr.aria-labelledby]="title() ? headingId : null">
      @if (title()) {
        <h2 class="card-title" [id]="headingId">{{ title() }}</h2>
      }
      <ng-content />
    </section>
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
      }
      .card {
        height: 100%;
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        padding: var(--space-5);
        border-radius: var(--radius-lg);
        background: var(--surface-0);
        border: 1px solid var(--hairline);
        box-sizing: border-box;
      }
      :host([data-padding='none']) .card {
        padding: 0;
        gap: 0;
        overflow: hidden;
      }
      :host([data-variant='elevated']) .card {
        border-color: transparent;
        box-shadow: var(--shadow-2);
        border-radius: var(--radius-xl);
      }
      :host([data-variant='hero']) .card {
        border-color: transparent;
        border-radius: var(--radius-xl);
        background: var(--navy-900, var(--ink));
        color: var(--on-dark, #fff);
      }
      :host([data-variant='accent']) .card {
        border-color: transparent;
        background: color-mix(in srgb, var(--action-primary) 10%, transparent);
      }
      :host([data-tone='danger']) .card {
        border-color: var(--danger-text);
        border-width: 1.5px;
      }
      .card-title {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--fs-lg);
        font-weight: 600;
        letter-spacing: -0.01em;
        color: inherit;
      }
    `,
  ],
})
export class CardComponent {
  readonly title = input<string>('');
  readonly variant = input<'flat' | 'elevated' | 'hero' | 'accent'>('flat');
  readonly padding = input<'normal' | 'none'>('normal');
  /** 'danger' outlines the card in red, for something that needs attention first (an overdue payment). */
  readonly tone = input<'default' | 'danger'>('default');
  protected readonly headingId = `card-title-${nextId++}`;
}
