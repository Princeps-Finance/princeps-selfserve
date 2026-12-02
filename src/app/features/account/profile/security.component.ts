import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ACCOUNT_API, type Passkey } from '../data-access/account-api';
import { formatDay } from '../format';
import { LangService } from '../../../core/i18n/lang.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { deviceName, passkeysSupported } from '../passkey/webauthn';
import { StepUpService } from '../step-up/step-up.service';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { CardComponent } from '../ui/card.component';

/**
 * Security settings: passkeys (sign in and confirm sensitive changes with Face ID, a fingerprint or the screen lock, nothing
 * texted) and the remembered device. The private key of a passkey never leaves the phone or computer; we keep only the public part.
 */
@Component({
  selector: 'app-security',
  imports: [CardComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-card id="s-security">
      <h2 class="sec">{{ 'account.security.title' | t }}</h2>

      <h3 class="sub">{{ 'account.security.passkeys' | t }}</h3>
      <p class="note">{{ 'account.security.passkeys.about' | t }}</p>
      @if (!supported) {
        <p class="note" role="status">{{ 'account.security.passkeys.unsupported' | t }}</p>
      } @else {
        @if (state() === 'error') {
          <p class="error" role="alert">{{ 'account.security.error' | t }}</p>
        }
        <ul class="keys">
          @for (k of passkeys(); track k.id) {
            <li class="key">
              <span class="key-main"
                ><span class="key-name">{{ k.name }}</span
                ><span class="key-meta"
                  >{{ 'account.security.added' | t: { date: day(k.createdAt) }
                  }}{{
                    k.lastUsedAt
                      ? ' · ' + ('account.security.used' | t: { date: day(k.lastUsedAt) })
                      : ''
                  }}</span
                ></span
              >
              <button type="button" class="link" (click)="remove(k)">
                {{ 'account.security.remove' | t }}
              </button>
            </li>
          } @empty {
            @if (state() === 'ready') {
              <li class="note">{{ 'account.security.passkeys.none' | t }}</li>
            }
          }
        </ul>
        @if (failure()) {
          <p class="error" role="alert">{{ failure() }}</p>
        }
        <button type="button" class="alt" [disabled]="busy()" (click)="add()">
          {{ (busy() ? 'account.security.adding' : 'account.security.add') | t }}
        </button>
      }

      <h3 class="sub">{{ 'account.security.device' | t }}</h3>
      @if (remembered()) {
        <p class="note">{{ 'account.security.device.on' | t }}</p>
        <button type="button" class="alt" (click)="forget()">
          {{ 'account.security.device.forget' | t }}
        </button>
      } @else {
        <p class="note">{{ 'account.security.device.off' | t }}</p>
      }

      <h3 class="sub">{{ 'account.security.payments' | t }}</h3>
      <p class="note">{{ 'account.security.payments.about' | t }}</p>
    </app-card>
  `,
  styles: [
    `
      .sec {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--fs-lg);
        font-weight: 600;
      }
      .sub {
        margin: var(--space-3) 0 0;
        font-size: var(--fs-md);
        font-weight: 600;
      }
      .note {
        margin: 0;
        color: var(--ink-soft);
        font-size: var(--fs-md);
        line-height: 1.5;
      }
      .error {
        margin: 0;
        color: var(--danger-text);
        font-size: var(--fs-sm);
      }
      .keys {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
      }
      .key {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        padding: var(--space-3) 0;
        border-top: 1px solid var(--hairline);
      }
      .key-main {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .key-name {
        font-weight: 600;
      }
      .key-meta {
        font-size: var(--fs-sm);
        color: var(--ink-soft);
      }
      .link {
        border: 0;
        background: none;
        padding: 0;
        min-height: var(--tap-min);
        color: var(--danger-text);
        font: inherit;
        font-weight: 600;
        text-decoration: underline;
        text-underline-offset: 3px;
        cursor: pointer;
      }
      .link:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
        border-radius: var(--radius-sm);
      }
    `,
  ],
})
export class SecurityComponent implements OnInit {
  private readonly api = inject(ACCOUNT_API);
  private readonly stepUp = inject(StepUpService);
  private readonly toast = inject(ToastService);
  private readonly lang = inject(LangService);
  protected readonly supported = passkeysSupported();
  protected readonly day = formatDay;
  protected readonly passkeys = signal<Passkey[]>([]);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly busy = signal(false);
  protected readonly failure = signal('');
  protected readonly remembered = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      this.remembered.set((await this.api.getTrustedDevice()) !== null);
    } catch {
      /* the device line just stays off */
    }
    await this.load();
  }

  private async load(): Promise<void> {
    try {
      this.passkeys.set(await this.api.listPasskeys());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected async add(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.failure.set('');
    try {
      // Adding a way to sign in needs fresh proof: an existing passkey, or a code texted to a contact on the BVN.
      const proof = await this.stepUp.ask(this.lang.t('account.security.add'));
      if (!proof) return;
      const res = await this.api.addPasskey(deviceName(), proof);
      if (res.status === 'ok') {
        this.toast.success(this.lang.t('account.security.added.toast'), 3500);
        await this.load();
      } else if (res.status !== 'cancelled') {
        this.failure.set(
          this.lang.t(
            res.status === 'unsupported'
              ? 'account.security.passkeys.unsupported'
              : 'account.security.error',
          ),
        );
      }
    } catch {
      this.failure.set(this.lang.t('account.security.error'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(k: Passkey): Promise<void> {
    const proof = await this.stepUp.ask(
      this.lang.t('account.security.remove.confirm').replace('{name}', k.name),
    );
    if (!proof) return;
    try {
      if (await this.api.removePasskey(k.id, proof)) await this.load();
      else this.failure.set(this.lang.t('account.security.error'));
    } catch {
      this.failure.set(this.lang.t('account.security.error'));
    }
  }

  protected async forget(): Promise<void> {
    await this.api.forgetDevice();
    this.remembered.set(false);
    this.toast.success(this.lang.t('account.security.device.forgotten'), 3500);
  }
}
