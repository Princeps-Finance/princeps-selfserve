import { RouterLink } from '@angular/router';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  OnDestroy,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { APPLY_START } from '../account-routes';
import type {
  Bank,
  EligibilityCheckInput,
  EligibilityCheckResult,
  SalaryChannel,
} from '../data-access/account-contract';
import { ACCOUNT_API } from '../data-access/account-api';
import { ReferenceDataStore } from '../../apply/data-access/reference-data.store';
import { FEATURES } from '../../../core/features';
import { formatNaira } from '../format';
import { TPipe } from '../../../core/i18n/t.pipe';
import { CardComponent } from '../ui/card.component';
import { ProgressBarComponent } from '../ui/progress-bar.component';
import {
  SelectFieldComponent,
  type SelectOption,
} from '../../../shared/components/select/select-field.component';
import { SvgIconComponent } from '../ui/svg-icon.component';

type Step = 'work' | 'salary' | 'result';
type Work = 'federal' | 'state' | 'paramilitary' | 'corper' | 'private';

interface WorkOption {
  key: Work;
  label: string;
  hint: string;
}

const WORK: readonly WorkOption[] = [
  { key: 'federal', label: 'account.calc.work.federal', hint: 'account.calc.work.federal.hint' },
  { key: 'state', label: 'account.calc.work.state', hint: 'account.calc.work.state.hint' },
  {
    key: 'paramilitary',
    label: 'account.calc.work.paramilitary',
    hint: 'account.calc.work.paramilitary.hint',
  },
  { key: 'corper', label: 'account.calc.work.corper', hint: 'account.calc.work.corper.hint' },
  { key: 'private', label: 'account.calc.work.private', hint: 'account.calc.work.private.hint' },
];

/** The API turns "Other (manual review)" away on Dedukt (400), so it is never offered there. */
const isOther = (value: string) => value.trim().toLowerCase() === 'other';

/**
 * "How much could I get?" with the same questions and the same order as the application portal's check: who you work for,
 * then your salary account (bank, account number with the name shown, IPPIS number), then the result with the loans open to you.
 * The server checks the salary account and answers; the amount is never worked out on the phone.
 */
@Component({
  selector: 'app-calculator',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    TPipe,
    CardComponent,
    ProgressBarComponent,
    SelectFieldComponent,
    SvgIconComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <h1 class="title">{{ 'account.calc.title' | t }}</h1>
      <p class="sub">{{ 'account.calc.sub' | t }}</p>
      @if (step() !== 'result') {
        <div class="steps">
          <p class="step-label">
            {{ 'account.calc.step' | t: { n: step() === 'work' ? 1 : 2, total: 2 } }}
          </p>
          <app-progress-bar
            [fraction]="step() === 'work' ? 0.5 : 1"
            [label]="'account.calc.step' | t: { n: step() === 'work' ? 1 : 2, total: 2 }"
          />
        </div>
      }

      <!-- 1. Who do you work for? -->
      @if (step() === 'work') {
        <app-card variant="elevated">
          <h2 class="q">{{ 'account.calc.work.title' | t }}</h2>
          <ul class="options" role="radiogroup" [attr.aria-label]="'account.calc.work.title' | t">
            @for (o of work; track o.key) {
              <li>
                <button
                  type="button"
                  role="radio"
                  class="option"
                  [attr.aria-checked]="chosen() === o.key"
                  (click)="choose(o.key)"
                >
                  <span class="option-body"
                    ><span class="option-label">{{ o.label | t }}</span
                    ><span class="option-hint">{{ o.hint | t }}</span></span
                  >
                  <span class="mark" aria-hidden="true"></span>
                </button>
              </li>
            }
          </ul>
          @if (chosen() === 'corper') {
            <label class="label" for="months">{{ 'account.calc.corper.months' | t }}</label>
            <input
              id="months"
              class="input"
              type="number"
              inputmode="numeric"
              min="1"
              max="11"
              [formControl]="months"
              [attr.aria-invalid]="months.invalid && months.touched ? 'true' : null"
            />
            <p class="note">{{ 'account.calc.corper.hint' | t }}</p>
          }
          @if (chosen() === 'private') {
            <p class="note">{{ 'account.calc.private.note' | t }}</p>
            <a class="alt link-btn" [routerLink]="applyUrl">{{ 'account.calc.apply' | t }}</a>
          } @else {
            <button type="button" class="cta" [disabled]="!canContinue()" (click)="toSalary()">
              <span>{{ 'account.calc.continue' | t }}</span>
            </button>
          }
        </app-card>
      }

      <!-- 2. Your salary account -->
      @if (step() === 'salary') {
        <app-card variant="elevated">
          <h2 class="q">{{ salaryTitle() | t }}</h2>
          <form class="form" [formGroup]="form" (ngSubmit)="check()" novalidate>
            @if (channels().length > 1) {
              <span class="label" id="channel-label">{{ 'step.salary.channel.label' | t }}</span>
              <ul
                class="options"
                role="radiogroup"
                aria-labelledby="channel-label"
                aria-describedby="channel-hint"
              >
                @for (c of channels(); track c) {
                  <li>
                    <button
                      type="button"
                      role="radio"
                      class="option"
                      [attr.aria-checked]="channel() === c"
                      (click)="chooseChannel(c)"
                    >
                      <span class="option-body"
                        ><span class="option-label">{{
                          'step.mandate.channel.' + c | t
                        }}</span></span
                      >
                      <span class="mark" aria-hidden="true"></span>
                    </button>
                  </li>
                }
              </ul>
              <p class="note" id="channel-hint">{{ 'step.salary.channel.hint' | t }}</p>
            }
            @if (needsEmployer()) {
              <label class="label" for="employer">{{ 'account.calc.employer' | t }}</label>
              <app-select-field
                inputId="employer"
                [options]="employerOptions()"
                [searchable]="employerOptions().length > 8"
                [title]="'account.calc.employer' | t"
                [placeholder]="'account.calc.employer.placeholder' | t"
                [invalid]="form.controls.employer.invalid && form.controls.employer.touched"
                formControlName="employer"
              />
            }
            <label class="label" for="bank">{{ 'account.calc.bank' | t }}</label>
            <app-select-field
              inputId="bank"
              [options]="bankOptions()"
              [searchable]="true"
              [title]="'account.calc.bank' | t"
              [placeholder]="'account.calc.bank.placeholder' | t"
              formControlName="bankCode"
            />

            <label class="label" for="account">{{ 'account.calc.account' | t }}</label>
            <div class="clearable">
              <input
                id="account"
                class="input"
                type="text"
                inputmode="numeric"
                maxlength="10"
                autocomplete="off"
                placeholder="0123456789"
                formControlName="accountNumber"
                [attr.aria-invalid]="
                  form.controls.accountNumber.invalid && form.controls.accountNumber.touched
                    ? 'true'
                    : null
                "
              />
              @if (form.controls.accountNumber.value) {
                <button
                  type="button"
                  class="clear"
                  [attr.aria-label]="'account.calc.account.clear' | t"
                  (click)="form.controls.accountNumber.setValue('')"
                >
                  <app-svg-icon name="close" [size]="14" />
                </button>
              }
            </div>
            <div aria-live="polite">
              @switch (lookup().state) {
                @case ('loading') {
                  <p class="note">{{ 'account.calc.account.checking' | t }}</p>
                }
                @case ('ok') {
                  <p class="name-pill">
                    <app-svg-icon name="check" [size]="16" /><span>{{ lookup().name }}</span>
                  </p>
                }
                @case ('not-found') {
                  <p class="error">{{ 'account.calc.account.notfound' | t }}</p>
                }
                @case ('unavailable') {
                  <p class="note">{{ 'account.calc.account.unavailable' | t }}</p>
                }
                @default {
                  <p class="note">{{ 'account.calc.account.hint' | t }}</p>
                }
              }
            </div>

            <!-- IPPIS asks for the IPPIS number, Dedukt for the staff number. Remita needs neither: it goes by the account and BVN. -->
            @if (needsStaffNumber()) {
              <label class="label" for="ippis">{{
                (channel() === 'ippis' ? 'account.calc.ippis' : 'salary.serviceNumber') | t
              }}</label>
              <input
                id="ippis"
                class="input"
                type="text"
                [attr.inputmode]="channel() === 'ippis' ? 'numeric' : null"
                autocomplete="off"
                formControlName="ippisNumber"
                [attr.aria-invalid]="
                  form.controls.ippisNumber.invalid && form.controls.ippisNumber.touched
                    ? 'true'
                    : null
                "
              />
              @if (channel() === 'ippis') {
                <p class="note">{{ 'account.calc.ippis.hint' | t }}</p>
              }
            }

            @if (problem()) {
              <p class="error" role="alert">{{ problem() | t }}</p>
            }
            <button type="submit" class="cta" [disabled]="busy() || !lookupReady()">
              <span>{{ (busy() ? 'account.calc.checking' : 'account.calc.check') | t }}</span>
            </button>
            <button type="button" class="alt" (click)="step.set('work')">
              {{ 'account.calc.back' | t }}
            </button>
          </form>
        </app-card>
      }

      <!-- 3. The result -->
      @if (step() === 'result' && result(); as r) {
        @if (r.status === 'ok' && r.decision !== 'declined') {
          <app-card variant="elevated" aria-live="polite">
            <h2 class="q">{{ 'account.calc.result.title' | t: { amount: money(r.maxAmount) } }}</h2>
            <p class="note">{{ 'account.calc.result.sub' | t: { months: r.tenorMonths } }}</p>
            @if (r.monthlyIncome > 0) {
              <p class="income">
                {{ 'account.calc.result.income' | t: { amount: money(r.monthlyIncome) } }}
              </p>
            }
            @if (r.products.length) {
              <h3 class="sub-h">{{ 'account.calc.result.products' | t }}</h3>
              <ul class="products">
                @for (p of r.products; track p.name) {
                  <li class="product">
                    <span>{{ p.name }}</span
                    ><strong>{{ money(p.maxAmount) }}</strong>
                  </li>
                }
              </ul>
            }
            @if (expired()) {
              <p class="note note--warn" role="status">{{ 'account.calc.expired' | t }}</p>
              <button type="button" class="cta" (click)="again()">
                <span>{{ 'account.calc.again' | t }}</span>
              </button>
            } @else {
              <p class="timer" role="timer" [attr.aria-label]="'account.calc.valid.label' | t">
                {{ 'account.calc.valid' | t: { time: clock() } }}
              </p>
              <a class="cta link-btn" [routerLink]="applyUrl"
                ><span>{{ 'account.calc.result.take' | t }}</span></a
              >
              <p class="note">{{ 'account.calc.result.hint' | t }}</p>
              <button type="button" class="alt" (click)="again()">
                {{ 'account.calc.again' | t }}
              </button>
            }
          </app-card>
        } @else {
          <app-card variant="elevated" aria-live="polite">
            <h2 class="q">{{ 'account.calc.declined.title' | t }}</h2>
            <p class="note">{{ 'account.calc.declined.body' | t }}</p>
            <button type="button" class="cta" (click)="again()">
              <span>{{ 'account.calc.again' | t }}</span>
            </button>
          </app-card>
        }
      }
    </section>
  `,
  styles: [
    `
      .page {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }
      .title {
        margin: var(--space-2) 0 0;
        font-family: var(--font-display);
        font-size: var(--fs-2xl, 30px);
        letter-spacing: -0.02em;
      }
      @media (min-width: 1024px) {
        .title {
          font-size: 48px;
        }
        .page {
          max-width: 640px;
        }
      }
      .sub {
        margin: 0;
        color: var(--ink-soft);
        line-height: 1.5;
      }
      .steps {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }
      .step-label {
        margin: 0;
        font: 600 var(--fs-md) var(--font-sans);
        color: var(--ink-soft);
      }
      .q {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--fs-xl);
        font-weight: 600;
        letter-spacing: -0.01em;
      }
      .options {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }
      .option {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        width: 100%;
        min-height: 64px;
        padding: var(--space-3) var(--space-4);
        border: 2px solid transparent;
        border-radius: var(--radius-md);
        background: var(--grey-100);
        color: var(--ink);
        font: inherit;
        text-align: left;
        cursor: pointer;
      }
      .option[aria-checked='true'] {
        border-color: var(--action-primary);
        background: var(--action-primary-soft);
      }
      .option:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
      }
      .option-body {
        flex: 1;
        display: flex;
        flex-direction: column;
      }
      .option-label {
        font-weight: 600;
      }
      .option-hint {
        font-size: var(--fs-sm);
        color: var(--ink-soft);
      }
      .mark {
        flex: none;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        border: 2px solid var(--input-border);
      }
      .option[aria-checked='true'] .mark {
        border-color: var(--action-primary);
        background: radial-gradient(circle, var(--action-primary) 50%, transparent 55%);
      }
      .form {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }
      .label {
        font-size: var(--fs-sm);
        font-weight: 500;
        margin-top: var(--space-1);
      }
      .input {
        width: 100%;
        min-height: var(--input-height);
        padding: 0 var(--space-4);
        background: var(--input-bg);
        border: 1px solid var(--input-border);
        border-radius: var(--input-radius);
        font: inherit;
        font-size: 16px;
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
      .clearable {
        position: relative;
      }
      .clearable .input {
        padding-right: 52px;
      }
      .clear {
        position: absolute;
        top: 50%;
        right: 6px;
        transform: translateY(-50%);
        width: 40px;
        height: 40px;
        display: grid;
        place-items: center;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: var(--ink-soft);
        cursor: pointer;
      }
      .clear:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
      }
      .name-pill {
        margin: 0;
        align-self: flex-start;
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        padding: var(--space-2) var(--space-4) var(--space-2) var(--space-3);
        border-radius: var(--radius-pill);
        background: var(--success-soft);
        color: var(--success-text);
        font-weight: 600;
      }
      .note {
        margin: 0;
        font-size: var(--fs-sm);
        color: var(--ink-muted);
        line-height: 1.45;
      }
      .error {
        margin: 0;
        font-size: var(--fs-sm);
        color: var(--danger-text);
      }
      .income {
        margin: 0;
        font-weight: 600;
      }
      .sub-h {
        margin: var(--space-2) 0 0;
        font: 600 var(--fs-base) var(--font-display);
      }
      .timer {
        margin: 0;
        align-self: flex-start;
        padding: 6px var(--space-4);
        border-radius: var(--radius-pill);
        background: var(--surface-2);
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      .note--warn {
        color: var(--danger-text);
        font-weight: 600;
      }
      .products {
        list-style: none;
        margin: 0;
        padding: 0;
        border-top: 1px solid var(--hairline);
      }
      .product {
        display: flex;
        justify-content: space-between;
        gap: var(--space-3);
        padding: var(--space-3) 0;
        border-bottom: 1px solid var(--hairline);
        font-variant-numeric: tabular-nums;
      }
      .link-btn {
        text-decoration: none;
      }
      .cta {
        margin-top: var(--space-2) !important;
      }
    `,
  ],
})
export class CalculatorComponent implements OnInit, OnDestroy {
  private readonly api = inject(ACCOUNT_API);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly money = formatNaira;
  protected readonly applyUrl = APPLY_START;
  protected readonly work = WORK;
  private readonly reference = inject(ReferenceDataStore);
  private readonly features = inject(FEATURES);
  /**
   * On Dedukt only, who the customer works for, as the API needs it: the MDA code for state staff, the employer id from the
   * Dedukt list for federal and paramilitary staff. Both lists are the application's own (GET /api/v2/mdas and
   * /api/v2/paramilitary/employers).
   */
  protected readonly employerOptions = signal<SelectOption[]>([]);

  protected readonly step = signal<Step>('work');
  protected readonly chosen = signal<Work | null>(null);
  protected readonly months = this.fb.control(6, [
    Validators.required,
    Validators.min(1),
    Validators.max(11),
  ]);
  private readonly monthsValue = toSignal(this.months.valueChanges, {
    initialValue: this.months.value,
  });
  protected readonly banks = signal<Bank[]>([]);
  protected readonly bankOptions = computed<SelectOption[]>(() =>
    this.banks().map((b) => ({ value: b.code, label: b.name })),
  );
  protected readonly busy = signal(false);
  protected readonly problem = signal('');
  protected readonly result = signal<EligibilityCheckResult | null>(null);
  /** The answer stands for an hour (the server says how long). After that the customer checks again. */
  private readonly validUntil = signal(0);
  private readonly now = signal(Date.now());
  private tick: ReturnType<typeof setInterval> | null = null;
  protected readonly secondsLeft = computed(() =>
    Math.max(0, Math.ceil((this.validUntil() - this.now()) / 1000)),
  );
  protected readonly expired = computed(() => this.validUntil() > 0 && this.secondsLeft() === 0);
  protected readonly clock = computed(
    () =>
      `${String(Math.floor(this.secondsLeft() / 60)).padStart(2, '0')}:${String(this.secondsLeft() % 60).padStart(2, '0')}`,
  );
  protected readonly lookup = signal<{
    state: 'idle' | 'loading' | 'ok' | 'not-found' | 'unavailable';
    name?: string;
  }>({ state: 'idle' });
  /** The check waits for the account name, as in the application portal. If the lookup itself is down, the customer can still go on. */
  protected readonly lookupReady = computed(
    () => this.lookup().state === 'ok' || this.lookup().state === 'unavailable',
  );
  private lookupSeq = 0;

  protected readonly form = this.fb.group({
    employer: '',
    bankCode: ['', [Validators.required]],
    accountNumber: ['', [Validators.required, Validators.pattern(/^\d{10}$/)]],
    ippisNumber: '',
  });

  /**
   * The ways this customer's salary can be paid, the usual one first. Federal Remita follows the application's own switch, so the
   * calculator never offers a route the application cannot take yet.
   */
  protected readonly channels = computed<readonly SalaryChannel[]>(() => {
    switch (this.chosen()) {
      case 'federal':
        return this.features.remitaSalary ? ['ippis', 'remita', 'dedukt'] : ['ippis', 'dedukt'];
      case 'state':
        return ['remita', 'dedukt'];
      case 'paramilitary':
        return ['dedukt'];
      default:
        return ['remita'];
    }
  });
  private readonly picked = signal<SalaryChannel | null>(null);
  protected readonly channel = computed<SalaryChannel>(() => {
    const picked = this.picked();
    return picked && this.channels().includes(picked) ? picked : this.channels()[0];
  });
  /** Only Dedukt asks who the employer is. */
  protected readonly needsEmployer = computed(() => this.channel() === 'dedukt');
  /** IPPIS needs the IPPIS number and Dedukt the staff number; Remita needs neither. */
  protected readonly needsStaffNumber = computed(() => this.channel() !== 'remita');
  protected readonly salaryTitle = computed(() =>
    this.chosen() === 'paramilitary'
      ? 'account.calc.salary.dedukt'
      : this.channel() === 'ippis'
        ? 'account.calc.salary.ippis'
        : 'account.calc.salary.remita',
  );
  protected readonly canContinue = computed(() => {
    const w = this.chosen();
    if (!w || w === 'private') return false;
    return w !== 'corper' || (this.monthsValue() >= 1 && this.monthsValue() <= 11);
  });

  async ngOnInit(): Promise<void> {
    void this.api
      .listBanks()
      .then((b) => this.banks.set(b))
      .catch(() => undefined);
    this.watchAccount();
    // Start from what the profile already says about work.
    try {
      const p = await this.api.getProfile();
      const t = p.work.employmentType;
      this.chosen.set(
        t === 'government'
          ? 'federal'
          : t === 'paramilitary'
            ? 'paramilitary'
            : t === 'corper'
              ? 'corper'
              : t === 'private-sector'
                ? 'private'
                : null,
      );
      this.form.patchValue({ ippisNumber: p.work.ippisNumber });
    } catch {
      /* the form simply starts empty */
    }
  }

  protected choose(w: Work): void {
    this.chosen.set(w);
  }

  protected toSalary(): void {
    if (!this.canContinue()) return;
    this.picked.set(null);
    this.useChannel();
    this.step.set('salary');
  }

  protected chooseChannel(c: SalaryChannel): void {
    if (c === this.channel()) return;
    this.picked.set(c);
    this.useChannel();
  }

  /** Sets the employer and staff-number fields up for the channel now chosen. */
  private useChannel(): void {
    this.problem.set('');
    const { employer, ippisNumber } = this.form.controls;
    employer.reset('');
    employer.setValidators(this.needsEmployer() ? Validators.required : null);
    employer.updateValueAndValidity();
    ippisNumber.setValidators(this.needsStaffNumber() ? Validators.required : null);
    ippisNumber.updateValueAndValidity();
    void this.loadEmployers();
  }

  private async loadEmployers(): Promise<void> {
    const w = this.chosen();
    const c = this.channel();
    this.employerOptions.set([]);
    if (!this.needsEmployer()) return;
    const current = () => this.chosen() === w && this.channel() === c;
    try {
      const options: SelectOption[] =
        w === 'state'
          ? (await this.reference.mdas()).map((m) => ({
              value: m.code,
              label: `${m.name} · ${m.state}`,
            }))
          : (await this.reference.employers()).map((e) => ({ value: e.id, label: e.name }));
      if (current()) this.employerOptions.set(options.filter((o) => !isOther(String(o.value))));
    } catch {
      if (current()) this.problem.set('account.calc.error.down');
    }
  }

  /** Looks the account name up once a bank and all 10 digits are in; any change starts over. */
  private watchAccount(): void {
    const run = async (): Promise<void> => {
      const seq = ++this.lookupSeq;
      const { bankCode, accountNumber } = this.form.getRawValue();
      if (!bankCode || !/^\d{10}$/.test(accountNumber)) {
        this.lookup.set({ state: 'idle' });
        return;
      }
      this.lookup.set({ state: 'loading' });
      const res = await this.api
        .resolveAccount(bankCode, accountNumber)
        .catch(() => ({ status: 'service-down' as const }));
      if (seq !== this.lookupSeq) return;
      this.lookup.set(
        res.status === 'ok'
          ? { state: 'ok', name: res.accountName }
          : res.status === 'not-found'
            ? { state: 'not-found' }
            : { state: 'unavailable' },
      );
    };
    this.form.controls.bankCode.valueChanges.subscribe(() => void run());
    this.form.controls.accountNumber.valueChanges.subscribe(() => void run());
  }

  protected async check(): Promise<void> {
    this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    const w = this.chosen();
    const staffNumber = v.ippisNumber.trim();
    if (
      !w ||
      w === 'private' ||
      this.busy() ||
      this.form.controls.employer.invalid ||
      this.form.controls.bankCode.invalid ||
      this.form.controls.accountNumber.invalid ||
      (this.needsStaffNumber() && !staffNumber) ||
      !this.lookupReady()
    )
      return;
    if (this.channel() === 'ippis' && !/^\d+$/.test(staffNumber)) {
      this.problem.set('account.calc.ippis.invalid');
      return;
    }
    const input: EligibilityCheckInput = {
      employmentType:
        w === 'paramilitary' ? 'paramilitary' : w === 'corper' ? 'corper' : 'government',
      ...(w === 'federal' || w === 'state'
        ? { governmentLevel: w === 'federal' ? ('federal' as const) : ('state' as const) }
        : {}),
      ...(w === 'corper' ? { nyscMonthsRemaining: this.months.value } : {}),
      channel: this.channel(),
      bankCode: v.bankCode,
      accountNumber: v.accountNumber,
      // IPPIS: the IPPIS number. Dedukt: the staff number and the employer (MDA code for state, Dedukt employer id otherwise).
      // Remita: neither.
      ...(this.needsStaffNumber() ? { ippisNumber: staffNumber } : {}),
      ...(this.needsEmployer() ? { employer: v.employer } : {}),
    };
    this.busy.set(true);
    this.problem.set('');
    try {
      const res = await this.api.checkEligibility(input);
      if (res.status === 'ok') {
        this.result.set(res);
        this.startClock(res.status === 'ok' && res.validForSeconds ? res.validForSeconds : 3600);
        this.step.set('result');
      } else {
        this.problem.set(
          res.status === 'not-found'
            ? 'account.calc.error.notfound'
            : res.status === 'rate-limited'
              ? 'account.calc.error.limit'
              : 'account.calc.error.down',
        );
      }
    } catch {
      this.problem.set('account.calc.error.down');
    } finally {
      this.busy.set(false);
    }
  }

  private startClock(seconds: number): void {
    this.stopClock();
    this.now.set(Date.now());
    this.validUntil.set(Date.now() + seconds * 1000);
    this.tick = setInterval(() => this.now.set(Date.now()), 1000);
  }

  private stopClock(): void {
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
  }

  ngOnDestroy(): void {
    this.stopClock();
  }

  protected again(): void {
    this.stopClock();
    this.validUntil.set(0);
    this.result.set(null);
    this.problem.set('');
    this.step.set('work');
  }
}
