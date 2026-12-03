import { CardComponent } from '../ui/card.component';
import { ModalComponent } from '../ui/modal.component';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { APPLY_START } from '../account-routes';
import {
  ACCOUNT_API,
  type CodeDestination,
  type ContactOption,
  type TrustedDevice,
} from '../data-access/account-api';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PasskeyOfferService } from '../passkey/passkey-offer.service';
import { HapticsService } from '../../../shared/haptics.service';
import { SessionService } from '../session/session.service';
import { BrandLogoComponent } from '../../../shared/components/brand-logo.component';
import { LanguageMenuComponent } from '../../apply/language-menu.component';
import { ThemeToggleComponent } from '../../../shared/components/theme-toggle.component';

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

type Stage = 'welcome' | 'bvn' | 'where' | 'code';
type Problem = 'notfound' | 'down' | 'wrong' | 'expired' | 'locked' | 'rejected' | 'passkey' | null;
const PHONE = /^(\+234|0)[789][01]\d{8}$/;

/**
 * Sign in with the BVN, then a code texted to the phone linked to it. The BVN is held in memory only for these two
 * steps and is never saved. One real field holds the code (so the keyboard can offer it from the text message and fill
 * all six digits) and six boxes only display it.
 */
@Component({
  selector: 'app-sign-in',
  imports: [
    RouterLink,
    CardComponent,
    ModalComponent,
    ReactiveFormsModule,
    TPipe,
    BrandLogoComponent,
    ThemeToggleComponent,
    LanguageMenuComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="page">
      <header class="bar">
        <app-brand-logo />
        <span class="tools"><app-language-menu /><app-theme-toggle /></span>
      </header>

      <app-card variant="elevated" class="card">
        @if (stage() === 'welcome') {
          <h1 class="title">
            {{ 'account.signin.welcome' | t: { name: device()?.firstName ?? '' } }}
          </h1>
          <p class="sub">{{ 'account.signin.welcome.sub' | t }}</p>
          <div class="form">
            @if (device()?.hasPasskey) {
              <button type="button" class="cta" [disabled]="busy()" (click)="usePasskey()">
                {{ 'account.signin.passkey' | t }}
              </button>
              <button type="button" class="alt" [disabled]="busy()" (click)="sendDeviceCode()">
                {{ 'account.signin.welcome.code' | t }}
              </button>
            } @else {
              <button type="button" class="cta" [disabled]="busy()" (click)="sendDeviceCode()">
                {{ (busy() ? 'account.signin.sending' : 'account.signin.welcome.code') | t }}
              </button>
            }
            @if (problem() === 'passkey') {
              <p class="msg msg--error" role="alert">{{ 'account.signin.passkey.failed' | t }}</p>
            } @else if (problem() === 'down') {
              <p class="msg msg--error" role="alert">{{ 'account.signin.down' | t }}</p>
            }
            <button type="button" class="alt" (click)="notMe()">
              {{ 'account.signin.welcome.notme' | t: { name: device()?.firstName ?? '' } }}
            </button>
          </div>
        } @else if (stage() === 'bvn' || stage() === 'where') {
          <h1 class="title">{{ 'account.signin.title' | t }}</h1>
          <p class="sub">{{ 'account.signin.sub' | t }}</p>
          <form class="form" (submit)="$event.preventDefault(); sendCode()" novalidate>
            <label class="label" for="bvn">{{ 'account.signin.bvn.label' | t }}</label>
            <input
              id="bvn"
              class="input"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              maxlength="11"
              enterkeyhint="go"
              placeholder="12345678901"
              [formControl]="bvn"
              [attr.aria-invalid]="showInvalid() ? 'true' : null"
              aria-describedby="bvn-hint"
            />
            @if (showInvalid()) {
              <p class="msg msg--error" id="bvn-hint" role="alert">
                {{ 'account.signin.bvn.invalid' | t }}
              </p>
            } @else {
              <p class="msg" id="bvn-hint">{{ 'account.signin.bvn.hint' | t }}</p>
            }
            @if (problem() === 'notfound') {
              <p class="msg msg--error" role="alert">
                {{ 'account.signin.notfound' | t }}
                <a class="link" [routerLink]="applyUrl">{{ 'account.signin.apply' | t }}</a>
              </p>
            } @else if (problem() === 'down') {
              <p class="msg msg--error" role="alert">{{ 'account.signin.down' | t }}</p>
            }
            <button type="submit" class="cta" [disabled]="busy()">
              {{ (busy() ? 'account.signin.sending' : 'account.signin.send') | t }}
            </button>
          </form>
          <div class="new">
            <p class="msg">{{ 'account.signin.noaccount' | t }}</p>
            <a class="alt" [routerLink]="applyUrl">{{ 'account.signin.takeloan' | t }}</a>
          </div>
        } @else {
          <h1 class="title">{{ 'account.signin.code.title' | t }}</h1>
          <p class="sub">{{ 'account.signin.code.sub' | t: { target: target() } }}</p>
          <form class="form" (submit)="$event.preventDefault(); verify()" novalidate>
            <div class="otp" role="group" [class.is-invalid]="!!problem()">
              <input
                #field
                class="otp-field"
                type="text"
                name="otp"
                inputmode="numeric"
                pattern="[0-9]*"
                autocomplete="one-time-code"
                enterkeyhint="done"
                autocapitalize="off"
                spellcheck="false"
                [attr.aria-label]="'account.signin.code.label' | t"
                [attr.aria-invalid]="problem() ? 'true' : null"
                (input)="onCode($event)"
                (focus)="focused.set(true)"
                (blur)="focused.set(false)"
              />
              @for (i of boxes; track i) {
                <span
                  class="otp-cell"
                  aria-hidden="true"
                  [class.is-active]="focused() && i === active()"
                  >{{ digits()[i] }}</span
                >
              }
            </div>
            @switch (problem()) {
              @case ('wrong') {
                <p class="msg msg--error" role="alert">{{ 'account.signin.code.wrong' | t }}</p>
              }
              @case ('expired') {
                <p class="msg msg--error" role="alert">{{ 'account.signin.code.expired' | t }}</p>
              }
              @case ('locked') {
                <p class="msg msg--error" role="alert">{{ 'account.signin.code.locked' | t }}</p>
              }
              @case ('down') {
                <p class="msg msg--error" role="alert">{{ 'account.signin.down' | t }}</p>
              }
              @default {
                <p class="msg">{{ 'account.signin.never' | t }}</p>
              }
            }
            <button type="submit" class="cta" [disabled]="busy() || digits().join('').length < 6">
              {{ (busy() ? 'account.signin.code.verifying' : 'account.signin.code.verify') | t }}
            </button>
            <div class="row">
              <button
                type="button"
                class="text-btn"
                [disabled]="cooldown() > 0 || busy()"
                (click)="resend()"
              >
                {{
                  (cooldown() > 0 ? 'account.signin.code.wait' : 'account.signin.code.resend')
                    | t: { seconds: cooldown() }
                }}
              </button>
            </div>
            <button type="button" class="alt" (click)="back()">
              {{ 'account.signin.code.change' | t }}
            </button>
          </form>
        }
      </app-card>

      <app-modal
        [open]="stage() === 'where'"
        [title]="'account.signin.where.title' | t"
        (closed)="closeWhere()"
      >
        <div class="where">
          <h2 class="where-title">{{ 'account.signin.where.title' | t }}</h2>
          <p class="sub">{{ 'account.signin.where.sub' | t }}</p>
          <form class="form" (submit)="$event.preventDefault(); sendCode()" novalidate>
            <div
              class="choices"
              role="radiogroup"
              [attr.aria-label]="'account.signin.where.title' | t"
            >
              @for (o of options(); track o.id) {
                <button
                  type="button"
                  role="radio"
                  class="choice"
                  [attr.aria-checked]="chosen() === o.id"
                  (click)="choose(o.id)"
                >
                  <span class="choice-text"
                    ><span class="choice-kind">{{
                      (o.channel === 'phone'
                        ? 'account.signin.where.phone'
                        : 'account.signin.where.email'
                      ) | t
                    }}</span
                    ><span class="choice-value">{{ o.masked }}</span></span
                  >
                  <span class="mark" aria-hidden="true"></span>
                </button>
              }
              @if (canAdd()) {
                <button
                  type="button"
                  role="radio"
                  class="choice"
                  [attr.aria-checked]="chosen() === 'other'"
                  (click)="choose('other')"
                >
                  <span class="choice-text"
                    ><span class="choice-kind">{{ 'account.signin.where.other' | t }}</span
                    ><span class="choice-value">{{
                      'account.signin.where.other.hint' | t
                    }}</span></span
                  >
                  <span class="mark" aria-hidden="true"></span>
                </button>
              }
            </div>
            @if (chosen() === 'other') {
              <label class="label" for="alt-phone">{{ 'account.signin.alt.phone' | t }}</label>
              <input
                id="alt-phone"
                class="input"
                type="tel"
                inputmode="tel"
                autocomplete="tel"
                placeholder="08012345678"
                [formControl]="altPhone"
                [attr.aria-invalid]="altInvalid() ? 'true' : null"
              />
              @if (altInvalid()) {
                <p class="msg msg--error" role="alert">{{ 'account.signin.alt.invalid' | t }}</p>
              }
            }
            <label class="remember"
              ><input
                type="checkbox"
                [checked]="remember()"
                (change)="remember.set($any($event.target).checked)"
              />
              <span>{{ 'account.signin.remember' | t }}</span></label
            >
            @if (problem() === 'rejected') {
              <p class="msg msg--error" role="alert">{{ 'account.signin.alt.rejected' | t }}</p>
            } @else if (problem() === 'down') {
              <p class="msg msg--error" role="alert">{{ 'account.signin.down' | t }}</p>
            }
            <button type="submit" class="cta" [disabled]="busy()">
              {{ (busy() ? 'account.signin.sending' : 'account.signin.send') | t }}
            </button>
          </form>
        </div>
      </app-modal>
    </main>
  `,
  styles: [
    `
      :host {
        display: block;
        min-height: calc(100dvh - var(--demo-h, 0px));
        background: var(--canvas);
        color: var(--ink);
      }
      .page {
        min-height: calc(100dvh - var(--demo-h, 0px));
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-6);
        padding: var(--space-4);
        padding-top: calc(var(--space-4) + env(safe-area-inset-top));
        padding-bottom: calc(var(--space-8) + env(safe-area-inset-bottom));
        box-sizing: border-box;
      }
      .bar {
        width: 100%;
        max-width: 440px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        height: 44px;
      }
      .tools {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
      }
      .card {
        width: 100%;
        max-width: 440px;
        margin-block: auto;
      }
      .title {
        margin: 0;
        font-family: var(--font-display);
        font-size: clamp(26px, 7vw, 32px);
        letter-spacing: -0.02em;
        line-height: 1.1;
      }
      .sub {
        margin: 0;
        color: var(--ink-soft);
        line-height: 1.5;
      }
      .demo {
        margin: 0;
        align-self: flex-start;
        padding: var(--space-1) var(--space-3);
        border-radius: var(--radius-pill);
        background: var(--info-soft);
        color: var(--text-accent);
        font-size: var(--fs-sm);
      }
      .form {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        margin-top: var(--space-2);
      }
      .label {
        font-size: var(--fs-sm);
        font-weight: 500;
      }
      .input {
        width: 100%;
        min-height: var(--input-height);
        padding: 0 var(--space-4);
        background: var(--input-bg);
        border: 1px solid var(--input-border);
        border-radius: var(--input-radius);
        font: inherit;
        font-size: var(--fs-base);
        color: var(--ink);
        box-sizing: border-box;
      }
      .input:focus-visible {
        outline: 2px solid transparent;
        border-color: var(--input-border-focus);
        box-shadow: var(--input-shadow-focus);
      }
      .input[aria-invalid='true'] {
        border-color: var(--danger-text);
      }
      .msg {
        margin: 0;
        font-size: var(--fs-sm);
        line-height: 1.45;
        color: var(--ink-muted);
      }
      .msg--error {
        color: var(--danger-text);
      }
      .link,
      .text-btn {
        color: var(--text-accent);
        font-weight: 500;
        text-underline-offset: 3px;
      }
      .text-btn {
        border: 0;
        background: none;
        padding: 0;
        min-height: var(--tap-min);
        font: inherit;
        font-weight: 500;
        text-decoration: underline;
        cursor: pointer;
      }
      .text-btn:disabled {
        color: var(--ink-muted);
        text-decoration: none;
        cursor: default;
      }
      .new {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        margin-top: var(--space-2);
        padding-top: var(--space-4);
        border-top: 1px solid var(--hairline);
        text-align: center;
      }
      .where {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }
      .where-title {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--fs-xl);
        font-weight: 600;
        letter-spacing: -0.01em;
      }
      .row {
        display: flex;
        justify-content: space-between;
        gap: var(--space-3);
        flex-wrap: wrap;
      }
      .remember {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-height: var(--tap-min);
        font-size: var(--fs-md);
        cursor: pointer;
      }
      .remember input {
        width: 20px;
        height: 20px;
        accent-color: var(--action-primary);
      }
      .choices {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }
      .choice {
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
      .choice[aria-checked='true'] {
        border-color: var(--action-primary);
        background: var(--action-primary-soft);
      }
      .choice:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
      }
      .choice-text {
        flex: 1;
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .choice-kind {
        font-size: var(--fs-sm);
        color: var(--ink-soft);
      }
      .choice-value {
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      .mark {
        flex: none;
        width: 26px;
        height: 26px;
        border-radius: 50%;
        border: 2px solid var(--input-border);
      }
      .choice[aria-checked='true'] .mark {
        border-color: var(--action-primary);
        background: radial-gradient(circle, var(--action-primary) 50%, transparent 55%);
      }
      .otp {
        position: relative;
        display: grid;
        grid-template-columns: repeat(6, 1fr);
        gap: var(--space-2);
      }
      .otp-field {
        position: absolute;
        inset: 0;
        z-index: 1;
        width: 100%;
        height: 100%;
        margin: 0;
        padding: 0;
        border: 0;
        background: transparent;
        color: transparent;
        caret-color: transparent;
        font-size: 16px;
        cursor: text;
      }
      .otp-field:focus {
        outline: none;
      }
      .otp-cell {
        display: flex;
        align-items: center;
        justify-content: center;
        aspect-ratio: 1 / 1;
        border-radius: var(--input-radius);
        background: var(--input-bg);
        border: 1px solid var(--input-border);
        font-family: var(--font-display);
        font-size: clamp(22px, 5vw, 28px);
        font-weight: 600;
      }
      .otp-cell.is-active {
        border-color: var(--input-border-focus);
        box-shadow: var(--input-shadow-focus);
      }
      .otp.is-invalid .otp-cell {
        border-color: var(--danger-text);
      }
    `,
  ],
})
export class SignInComponent implements OnInit, OnDestroy {
  private readonly api = inject(ACCOUNT_API);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly haptics = inject(HapticsService);
  private readonly passkeyOffer = inject(PasskeyOfferService);

  protected readonly applyUrl = APPLY_START;
  protected readonly stage = signal<Stage>('bvn');
  protected readonly busy = signal(false);
  protected readonly problem = signal<Problem>(null);
  protected readonly target = signal('');
  protected readonly cooldown = signal(0);
  protected readonly focused = signal(false);
  protected readonly boxes = Array.from({ length: CODE_LENGTH }, (_, i) => i);
  protected readonly digits = signal<string[]>(Array(CODE_LENGTH).fill(''));
  protected readonly active = computed(() =>
    Math.min(this.digits().join('').length, CODE_LENGTH - 1),
  );
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  protected readonly device = signal<TrustedDevice | null>(null);
  protected readonly remember = signal(true);
  /** True when this browser was remembered: the code request and check go by the device, no BVN typed. */
  private byDevice = false;
  protected readonly options = signal<ContactOption[]>([]);
  protected readonly canAdd = signal(false);
  protected readonly chosen = signal<string>('');
  protected readonly altPhone = new FormControl('', { nonNullable: true });
  protected readonly altInvalid = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      const d = await this.api.getTrustedDevice();
      if (d && this.stage() === 'bvn') {
        this.device.set(d);
        this.byDevice = true;
        this.stage.set('welcome');
      }
    } catch {
      /* no remembered device: the BVN screen it is */
    }
  }

  protected async usePasskey(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.problem.set(null);
    try {
      const res = await this.api.signInWithPasskey();
      if (res.status === 'ok') {
        this.haptics.success();
        this.session.start(res.value);
        await this.router.navigateByUrl('/account');
        return;
      }
      if (res.status !== 'cancelled') this.problem.set('passkey');
    } catch {
      this.problem.set('passkey');
    } finally {
      this.busy.set(false);
    }
  }

  protected async sendDeviceCode(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.problem.set(null);
    try {
      const res = await this.api.requestDeviceCode(this.device()?.contacts[0]?.id ?? '');
      if (res.status === 'sent') {
        this.target.set(res.target);
        this.stage.set('code');
        this.startCooldown();
        queueMicrotask(() => this.field()?.nativeElement.focus());
      } else {
        this.problem.set('down');
      }
    } catch {
      this.problem.set('down');
    } finally {
      this.busy.set(false);
    }
  }

  protected notMe(): void {
    this.byDevice = false;
    this.problem.set(null);
    this.stage.set('bvn');
  }

  /** The window was dismissed (Close, Escape or the backdrop): back to the BVN field. Ignored when it closed because the code was sent. */
  protected closeWhere(): void {
    if (this.stage() !== 'where') return;
    this.stage.set('bvn');
    this.problem.set(null);
  }

  protected choose(id: string): void {
    this.chosen.set(id);
    this.problem.set(null);
  }

  protected readonly bvn = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^\d{11}$/)],
  });
  private readonly bvnValue = toSignal(this.bvn.valueChanges, { initialValue: '' });
  private readonly attempted = signal(false);
  protected readonly showInvalid = computed(
    () => this.attempted() && !/^\d{11}$/.test(this.bvnValue()),
  );
  private timer: ReturnType<typeof setInterval> | null = null;

  protected async sendCode(): Promise<void> {
    if (this.busy()) return;
    if (this.stage() === 'where') {
      await this.request(false);
      return;
    }
    this.attempted.set(true);
    if (this.bvn.invalid) return;
    this.busy.set(true);
    this.problem.set(null);
    try {
      const res = await this.api.getContactOptions(this.bvn.value);
      if (res.status === 'ok') {
        this.options.set(res.options);
        this.canAdd.set(res.canAddAlternative);
        this.chosen.set(res.options[0]?.id ?? (res.canAddAlternative ? 'other' : ''));
        this.stage.set('where');
      } else {
        this.problem.set(res.status === 'not-found' ? 'notfound' : 'down');
        this.haptics.error();
      }
    } catch {
      this.problem.set('down');
    } finally {
      this.busy.set(false);
    }
  }

  /** Where the code goes: one of the BVN's own contacts, or another number proved with the date of birth. */
  private destination(): CodeDestination | null {
    if (this.chosen() === 'other') {
      const phone = this.altPhone.value.replace(/\s/g, '');
      if (!PHONE.test(phone)) {
        this.altInvalid.set(true);
        return null;
      }
      this.altInvalid.set(false);
      return { alternativePhone: phone };
    }
    return this.chosen() ? { id: this.chosen() } : null;
  }

  private async request(resend: boolean): Promise<void> {
    this.busy.set(true);
    this.problem.set(null);
    try {
      const dest = this.destination();
      if (!dest) {
        this.busy.set(false);
        return;
      }
      const res = await this.api.requestCode(this.bvn.value, dest);
      if (res.status === 'sent') {
        this.target.set(res.target);
        this.stage.set('code');
        this.startCooldown();
        if (resend) this.resetCode();
        queueMicrotask(() => this.field()?.nativeElement.focus());
      } else {
        this.problem.set(
          res.status === 'not-found' ? 'notfound' : res.status === 'rejected' ? 'rejected' : 'down',
        );
        this.haptics.error();
      }
    } catch {
      this.problem.set('down');
    } finally {
      this.busy.set(false);
    }
  }

  protected onCode(evt: Event): void {
    const input = evt.target as HTMLInputElement;
    const clean = input.value.replace(/\D/g, '').slice(0, CODE_LENGTH);
    if (input.value !== clean) input.value = clean;
    const next = Array(CODE_LENGTH).fill('') as string[];
    clean.split('').forEach((d, i) => (next[i] = d));
    this.digits.set(next);
    this.problem.set(null);
    if (clean.length === CODE_LENGTH) void this.verify();
  }

  protected async verify(): Promise<void> {
    const code = this.digits().join('');
    if (this.busy() || code.length < CODE_LENGTH) return;
    this.busy.set(true);
    try {
      const res = this.byDevice
        ? await this.api.verifyDeviceCode(code)
        : await this.api.verifyCode(this.bvn.value, code, this.remember());
      if (res.status === 'ok') {
        this.haptics.success();
        this.session.start(res.customer);
        void this.passkeyOffer.arm();
        // The BVN has done its job: drop it before leaving the screen.
        this.bvn.setValue('');
        await this.router.navigateByUrl('/account');
        return;
      }
      this.haptics.error();
      this.problem.set(res.status === 'service-down' ? 'down' : res.status);
      this.resetCode();
    } catch {
      this.problem.set('down');
    } finally {
      this.busy.set(false);
    }
  }

  protected resend(): void {
    if (this.cooldown() > 0 || this.busy()) return;
    if (this.byDevice) {
      void this.sendDeviceCode();
      return;
    }
    void this.request(true);
  }

  protected back(): void {
    this.stage.set(
      this.byDevice && this.stage() === 'code'
        ? 'welcome'
        : this.stage() === 'code'
          ? 'where'
          : 'bvn',
    );
    this.resetCode();
    this.problem.set(null);
  }

  private resetCode(): void {
    this.digits.set(Array(CODE_LENGTH).fill(''));
    const f = this.field()?.nativeElement;
    if (f) {
      f.value = '';
      f.focus();
    }
  }

  private startCooldown(): void {
    if (this.timer) clearInterval(this.timer);
    this.cooldown.set(RESEND_SECONDS);
    this.timer = setInterval(() => {
      this.cooldown.update((s) => Math.max(0, s - 1));
      if (this.cooldown() === 0 && this.timer) clearInterval(this.timer);
    }, 1000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.bvn.setValue('');
  }
}
