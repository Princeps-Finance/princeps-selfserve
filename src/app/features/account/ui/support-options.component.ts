import { ChangeDetectionStrategy, Component } from '@angular/core';
import { APP_VERSION } from '../../../app-version';
import { TPipe } from '../../../core/i18n/t.pipe';
import {
  SUPPORT_EMAIL,
  SUPPORT_PHONE,
  telLink,
  whatsappLink,
} from '../../support/support-contacts';
import { IconComponent } from '../../../shared/components/icon.component';

/**
 * The ways to reach a person: WhatsApp, a call and an email (live chat was removed from this app). One list for the Support pill's sheet and the Help page,
 * the same contacts as the application.
 */
@Component({
  selector: 'app-support-options',
  imports: [IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="row" [attr.href]="wa" target="_blank" rel="noopener">
      <span class="row-icon" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <path
            d="M12 2a10 10 0 0 0-8.5 15.2L2 22l4.9-1.4A10 10 0 1 0 12 2zm5.5 14.3c-.2.6-1.3 1.2-1.8 1.3-.5.1-1.1.1-1.7-.1-.4-.1-1-.3-1.7-.6-3-1.3-4.9-4.4-5.1-4.6-.1-.2-1.2-1.6-1.2-3s.8-2.1 1-2.4c.3-.3.6-.4.8-.4h.6c.2 0 .4 0 .6.5.2.6.7 2 .8 2.1.1.1.1.3 0 .5s-.1.3-.3.5-.3.4-.5.6c-.1.1-.3.3-.1.6.2.3.9 1.5 2 2.4 1.4 1.2 2.6 1.6 2.9 1.7.3.2.5.1.7-.1.2-.2.8-.9 1-1.2.2-.3.4-.3.7-.2.3.1 1.9.9 2.2 1 .3.2.6.2.6.4.1.1.1.9-.1 1.5z"
          />
        </svg>
      </span>
      <span>WhatsApp</span>
    </a>
    <a class="row" [attr.href]="tel">
      <span class="row-icon" aria-hidden="true"><app-icon name="bold-call" [size]="18" /></span>
      <span>{{ 'account.help.call' | t: { phone: phone } }}</span>
    </a>
    <a class="row" [attr.href]="'mailto:' + email + '?subject=Loan%20account%20help'">
      <span class="row-icon" aria-hidden="true"><app-icon name="bold-message" [size]="18" /></span>
      <span>{{ 'account.help.email' | t }}</span>
    </a>
    <p class="version">{{ 'account.help.version' | t: { v: version } }}</p>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .row {
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: var(--space-3);
        min-height: 52px;
        padding: 0 var(--space-3);
        border-radius: var(--radius-md);
        color: var(--ink);
        text-decoration: none;
        font-weight: 500;
        text-align: left;
      }
      .row--off {
        opacity: 0.7;
        align-items: flex-start;
        padding-block: var(--space-3);
      }
      .off-text {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .off-note {
        font-size: var(--fs-xs);
        font-weight: 400;
        color: var(--ink-muted);
        line-height: 1.4;
      }
      .row-btn {
        width: 100%;
        border: 0;
        background: none;
        font: inherit;
        font-weight: 500;
        cursor: pointer;
      }
      @media (hover: hover) and (pointer: fine) {
        .row:hover {
          background: var(--surface-2);
        }
      }
      .row:focus-visible {
        outline: 2px solid transparent;
        outline-offset: 2px;
        box-shadow: var(--focus-ring);
      }
      .row-icon {
        display: inline-flex;
        flex: none;
        width: 32px;
        height: 32px;
        border-radius: 50%;
        align-items: center;
        justify-content: center;
        background: var(--surface-2);
        color: var(--ink);
      }
      .version {
        margin: var(--space-2) 0 0;
        padding: 0 var(--space-3);
        font-size: var(--fs-xs);
        color: var(--ink-muted);
      }
    `,
  ],
})
export class SupportOptionsComponent {
  protected readonly tel = telLink();
  protected readonly phone = SUPPORT_PHONE;
  protected readonly email = SUPPORT_EMAIL;
  protected readonly wa = whatsappLink('Hello Princeps, I need help with my loan account.');
  protected readonly version = APP_VERSION;
}
