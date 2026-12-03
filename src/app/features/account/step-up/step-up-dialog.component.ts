import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ACCOUNT_API } from '../data-access/account-api';
import { TPipe } from '../../../core/i18n/t.pipe';
import { ModalComponent } from '../ui/modal.component';
import { StepUpService } from './step-up.service';

const LENGTH = 6;

/** The "enter the code we texted you" window for sensitive actions. One real field holds the code so the keyboard can offer it from the text. */
@Component({
  selector: 'app-step-up-dialog',
  imports: [ModalComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal
      [open]="step.purpose() !== null"
      [title]="'account.stepup.title' | t"
      (closed)="cancel()"
    >
      <div class="body">
        <h2 class="title">{{ 'account.stepup.title' | t }}</h2>
        <p class="purpose">{{ step.purpose() }}</p>
        <p class="sub">
          {{
            (target() ? 'account.stepup.sent' : 'account.stepup.sending') | t: { target: target() }
          }}
        </p>
        <div class="otp">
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
            (input)="onInput($event)"
            (focus)="focused.set(true)"
            (blur)="focused.set(false)"
          />
          @for (i of boxes; track i) {
            <span
              class="cell"
              aria-hidden="true"
              [class.is-active]="focused() && i === digits().length"
              >{{ digits()[i] }}</span
            >
          }
        </div>
        @if (failed()) {
          <p class="error" role="alert">{{ 'account.stepup.failed' | t }}</p>
        }
        <button type="button" class="cta" [disabled]="digits().length < 6" (click)="confirm()">
          <span>{{ 'account.stepup.confirm' | t }}</span>
        </button>
        <button type="button" class="text-btn" [disabled]="cooldown() > 0" (click)="send()">
          {{
            (cooldown() > 0 ? 'account.signin.code.wait' : 'account.signin.code.resend')
              | t: { seconds: cooldown() }
          }}
        </button>
      </div>
    </app-modal>
  `,
  styles: [
    `
      .body {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }
      .title {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--fs-xl);
        font-weight: 600;
      }
      .purpose {
        margin: 0;
        font-weight: 600;
      }
      .sub {
        margin: 0;
        color: var(--ink-soft);
      }
      .error {
        margin: 0;
        color: var(--danger-text);
        font-size: var(--fs-sm);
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
      }
      .otp-field:focus {
        outline: none;
      }
      .cell {
        display: flex;
        align-items: center;
        justify-content: center;
        aspect-ratio: 1 / 1;
        border-radius: var(--input-radius);
        background: var(--input-bg);
        border: 1px solid var(--input-border);
        font: 600 24px var(--font-display);
      }
      .cell.is-active {
        border-color: var(--input-border-focus);
        box-shadow: var(--input-shadow-focus);
      }
      .text-btn {
        align-self: flex-start;
        border: 0;
        background: none;
        padding: 0;
        min-height: var(--tap-min);
        color: var(--text-accent);
        font: inherit;
        font-weight: 500;
        text-decoration: underline;
        text-underline-offset: 3px;
        cursor: pointer;
      }
      .text-btn:disabled {
        color: var(--ink-muted);
        text-decoration: none;
        cursor: default;
      }
    `,
  ],
})
export class StepUpDialogComponent implements OnDestroy {
  protected readonly step = inject(StepUpService);
  private readonly api = inject(ACCOUNT_API);
  protected readonly boxes = Array.from({ length: LENGTH }, (_, i) => i);
  protected readonly digits = signal<string[]>([]);
  protected readonly target = signal('');
  protected readonly focused = signal(false);
  protected readonly failed = signal(false);
  protected readonly cooldown = signal(0);
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    // Every time a question opens: start clean and text a code.
    effect(() => {
      if (this.step.purpose() !== null) untracked(() => void this.begin());
    });
  }

  private async begin(): Promise<void> {
    this.digits.set([]);
    this.failed.set(false);
    this.target.set('');
    queueMicrotask(() => this.field()?.nativeElement.focus());
    await this.send();
  }

  protected async send(): Promise<void> {
    if (this.cooldown() > 0) return;
    this.startCooldown();
    try {
      const to = await this.api.requestStepUp();
      if (to) this.target.set(to);
      else this.failed.set(true);
    } catch {
      this.failed.set(true);
    }
  }

  protected onInput(evt: Event): void {
    const input = evt.target as HTMLInputElement;
    const clean = input.value.replace(/\D/g, '').slice(0, LENGTH);
    if (input.value !== clean) input.value = clean;
    this.digits.set(clean.split(''));
    this.failed.set(false);
    if (clean.length === LENGTH) this.confirm();
  }

  protected confirm(): void {
    if (this.digits().length === LENGTH) this.step.answer(this.digits().join(''));
  }

  protected cancel(): void {
    this.step.answer(null);
  }

  private startCooldown(): void {
    if (this.timer) clearInterval(this.timer);
    this.cooldown.set(30);
    this.timer = setInterval(() => {
      this.cooldown.update((s) => Math.max(0, s - 1));
      if (this.cooldown() === 0 && this.timer) clearInterval(this.timer);
    }, 1000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
