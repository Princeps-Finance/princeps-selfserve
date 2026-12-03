import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** A plain progress bar (0 to 1). The words next to it carry the numbers; the bar is the picture. */
@Component({
  selector: 'app-progress-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div
    class="track"
    role="progressbar"
    aria-valuemin="0"
    aria-valuemax="100"
    [attr.aria-valuenow]="percent()"
    [attr.aria-label]="label()"
  >
    <span class="fill" [style.width.%]="percent()"></span>
  </div>`,
  styles: [
    `
      :host {
        display: block;
      }
      .track {
        height: 10px;
        border-radius: var(--radius-pill);
        background: var(--hairline-strong);
        overflow: hidden;
      }
      .fill {
        display: block;
        height: 100%;
        border-radius: var(--radius-pill);
        background: var(--action-primary);
        transition: width 500ms cubic-bezier(0.2, 0.7, 0.1, 1);
      }
      @media (prefers-reduced-motion: reduce) {
        .fill {
          transition: none;
        }
      }
    `,
  ],
})
export class ProgressBarComponent {
  readonly fraction = input(0);
  readonly label = input('');
  protected readonly percent = computed(() =>
    Math.round(Math.max(0, Math.min(1, this.fraction())) * 100),
  );
}
