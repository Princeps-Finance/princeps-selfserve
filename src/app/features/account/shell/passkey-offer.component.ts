import { StepUpService } from '../step-up/step-up.service';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ACCOUNT_API } from '../data-access/account-api';
import { LangService } from '../../../core/i18n/lang.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PasskeyOfferService } from '../passkey/passkey-offer.service';
import { deviceName } from '../passkey/webauthn';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { ModalComponent } from '../ui/modal.component';

/** Offers to set up a passkey right after a code sign-in, so the next visit can skip the text message. */
@Component({
  selector: 'app-passkey-offer',
  imports: [ModalComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal
      [open]="offer.open()"
      [title]="'account.passkey.offer.title' | t"
      (closed)="offer.dismiss()"
    >
      <div class="panel">
        <h2 class="title">{{ 'account.passkey.offer.title' | t }}</h2>
        <p class="body">{{ 'account.passkey.offer.body' | t }}</p>
        @if (failure()) {
          <p class="error" role="alert">{{ 'account.security.error' | t }}</p>
        }
        <button type="button" class="cta" [disabled]="busy()" (click)="setUp()">
          {{ 'account.passkey.offer.cta' | t }}
        </button>
        <button type="button" class="alt" (click)="offer.dismiss()">
          {{ 'account.passkey.offer.later' | t }}
        </button>
      </div>
    </app-modal>
  `,
  styles: [
    `
      .panel {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }
      .title {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--fs-xl);
        font-weight: 600;
        letter-spacing: -0.01em;
      }
      .body {
        margin: 0;
        color: var(--ink-soft);
        line-height: 1.5;
      }
      .error {
        margin: 0;
        font-size: var(--fs-sm);
        color: var(--danger-text);
      }
    `,
  ],
})
export class PasskeyOfferComponent {
  protected readonly offer = inject(PasskeyOfferService);
  private readonly api = inject(ACCOUNT_API);
  private readonly toast = inject(ToastService);
  private readonly lang = inject(LangService);
  private readonly stepUp = inject(StepUpService);
  protected readonly busy = signal(false);
  protected readonly failure = signal(false);

  protected async setUp(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.failure.set(false);
    try {
      // Adding a way to sign in needs fresh proof: a code texted to a contact on the BVN (the customer has no passkey yet).
      const proof = await this.stepUp.ask(this.lang.t('account.security.add'));
      if (!proof) return;
      const res = await this.api.addPasskey(deviceName(), proof);
      if (res.status === 'ok') {
        this.toast.success(this.lang.t('account.security.added.toast'), 3500);
        this.offer.dismiss();
      } else if (res.status === 'cancelled') {
        this.offer.dismiss();
      } else {
        this.failure.set(true);
      }
    } catch {
      this.failure.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
