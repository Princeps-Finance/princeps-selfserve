import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ModalComponent } from './modal.component';
import { SupportOptionsComponent } from './support-options.component';
import { SvgIconComponent } from './svg-icon.component';

/** The Support pill: always there, bottom right. It opens the ways to reach a person. */
@Component({
  selector: 'app-support-pill',
  imports: [TPipe, ModalComponent, SvgIconComponent, SupportOptionsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="pill glass-pill"
      aria-haspopup="dialog"
      [attr.aria-expanded]="open()"
      (click)="open.set(true)"
    >
      <app-svg-icon name="help" [size]="20" />
      <span>{{ 'account.support.label' | t }}</span>
    </button>
    <app-modal [open]="open()" [title]="'account.help.dialog' | t" (closed)="open.set(false)">
      <div class="body">
        <p class="title">{{ 'account.help.title' | t }}</p>
        <p class="sub">{{ 'account.help.sub' | t }}</p>
        <app-support-options />
      </div>
    </app-modal>
  `,
  styles: [
    `
      :host {
        position: fixed;
        right: calc(var(--space-4) + env(safe-area-inset-right));
        bottom: calc(96px + env(safe-area-inset-bottom));
        z-index: 40;
      }
      .pill {
        font: var(--btn-weight) 15px/1 var(--font-sans);
      }
      .body {
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
      }
      .title {
        margin: 0;
        font-family: var(--font-display);
        font-size: 20px;
        font-weight: 600;
      }
      .sub {
        margin: 0 0 var(--space-2);
        color: var(--ink-soft);
      }
      @media (min-width: 1024px) {
        :host {
          bottom: calc(var(--space-6) + env(safe-area-inset-bottom));
          right: var(--space-6);
        }
      }
    `,
  ],
})
export class SupportPillComponent {
  protected readonly open = signal(false);
}
