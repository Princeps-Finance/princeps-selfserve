import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type PillTone = 'success' | 'warning' | 'danger' | 'neutral';

/** A small coloured label. The words carry the meaning; the colour only helps. */
@Component({
  selector: 'app-status-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="pill" [class]="'pill pill--' + tone()"><ng-content /></span>`,
  styles: [
    `
      .pill {
        display: inline-flex;
        align-items: center;
        height: 24px;
        padding: 0 var(--space-3);
        border-radius: var(--radius-pill);
        font-size: var(--fs-xs);
        font-weight: 600;
        white-space: nowrap;
      }
      .pill--success {
        background: var(--success-soft);
        color: var(--success-text);
      }
      .pill--warning {
        background: var(--warning-soft);
        color: var(--ink);
      }
      .pill--danger {
        background: var(--danger-soft, color-mix(in srgb, var(--danger) 14%, transparent));
        color: var(--danger-text);
      }
      .pill--neutral {
        background: var(--surface-2);
        color: var(--ink-soft);
      }
    `,
  ],
})
export class StatusPillComponent {
  readonly tone = input<PillTone>('neutral');
  protected readonly cls = computed(() => this.tone());
}
