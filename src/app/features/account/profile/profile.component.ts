import { CardComponent } from '../ui/card.component';
import { SecurityComponent } from './security.component';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import type { EmploymentKind, Profile, ProfileUpdate } from '../data-access/account-contract';
import { ACCOUNT_API } from '../data-access/account-api';
import { formatDay, formatNaira } from '../format';
import { LangService } from '../../../core/i18n/lang.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { NIGERIAN_STATES } from '../data-access/states';
import { SessionService } from '../session/session.service';
import { StepUpService } from '../step-up/step-up.service';
import { ToastService } from '../../../shared/components/toast/toast.service';

type Section = 'personal' | 'contact' | 'address' | 'work' | 'kin';
const EMPLOYMENT: readonly EmploymentKind[] = [
  'government',
  'paramilitary',
  'corper',
  'private-sector',
  'self-employed',
];
const PHONE = /^(\+234|0)[789][01]\d{8}$/;

/**
 * The customer's details. Name, date of birth and BVN come from the BVN record, so they are shown and not editable.
 * Everything else can be edited, a section at a time; a new phone number needs a fresh code.
 */
@Component({
  selector: 'app-profile',
  imports: [CardComponent, ReactiveFormsModule, NgTemplateOutlet, TPipe, SecurityComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <h1 class="title">{{ 'account.profile.title' | t }}</h1>
      <nav class="side" [attr.aria-label]="'account.profile.title' | t">
        <p class="side-head">{{ 'account.nav.profile' | t }}</p>
        @for (s of sections; track s.id) {
          <button type="button" class="side-link" (click)="jump(s.id)">{{ s.key | t }}</button>
        }
      </nav>
      @switch (state()) {
        @case ('loading') {
          <p class="msg" role="status">{{ 'account.profile.loading' | t }}</p>
        }
        @case ('error') {
          <div class="msg" role="alert">
            <p>{{ 'account.profile.error' | t }}</p>
            <button type="button" class="alt" (click)="load()">
              {{ 'account.common.retry' | t }}
            </button>
          </div>
        }
        @case ('ready') {
          @if (profile(); as p) {
            <div class="hero">
              <span class="avatar" aria-hidden="true">{{ p.firstName.charAt(0) }}</span>
              <span class="hero-text"
                ><span class="hero-name">{{ p.firstName }} {{ p.lastName }}</span
                ><span class="hero-sub">{{ p.phone }}</span></span
              >
            </div>

            <!-- Personal -->
            <app-card id="s-personal">
              <div class="head">
                <h2 class="sec">{{ 'account.profile.personal' | t }}</h2>
                @if (editing() !== 'personal') {
                  <button type="button" class="link" (click)="edit('personal')">
                    {{ 'account.profile.edit' | t }}
                  </button>
                }
              </div>
              <dl class="facts">
                <div>
                  <dt>{{ 'account.profile.name' | t }}</dt>
                  <dd>{{ p.firstName }} {{ p.lastName }}</dd>
                </div>
                <div>
                  <dt>{{ 'account.profile.dob' | t }}</dt>
                  <dd>{{ day(p.dateOfBirth) }}</dd>
                </div>
                <div>
                  <dt>BVN</dt>
                  <dd class="mono">{{ p.bvnMasked }}</dd>
                </div>
                @if (editing() !== 'personal') {
                  <div>
                    <dt>{{ 'account.profile.gender' | t }}</dt>
                    <dd>{{ p.gender ? ('account.profile.gender.' + p.gender | t) : '—' }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'account.profile.marital' | t }}</dt>
                    <dd>
                      {{
                        p.maritalStatus ? ('account.profile.marital.' + p.maritalStatus | t) : '—'
                      }}
                    </dd>
                  </div>
                }
              </dl>
              @if (editing() === 'personal') {
                <form class="form" [formGroup]="personal" (ngSubmit)="save('personal')">
                  <label class="label" for="gender">{{ 'account.profile.gender' | t }}</label>
                  <select id="gender" class="input" formControlName="gender">
                    <option value="">—</option>
                    <option value="female">{{ 'account.profile.gender.female' | t }}</option>
                    <option value="male">{{ 'account.profile.gender.male' | t }}</option>
                  </select>
                  <label class="label" for="marital">{{ 'account.profile.marital' | t }}</label>
                  <select id="marital" class="input" formControlName="maritalStatus">
                    <option value="">—</option>
                    @for (m of marital; track m) {
                      <option [value]="m">{{ 'account.profile.marital.' + m | t }}</option>
                    }
                  </select>
                  <ng-container [ngTemplateOutlet]="actions" />
                </form>
              }
            </app-card>

            <!-- Contact -->
            <app-card id="s-contact">
              <div class="head">
                <h2 class="sec">{{ 'account.profile.contact' | t }}</h2>
                @if (editing() !== 'contact') {
                  <button type="button" class="link" (click)="edit('contact')">
                    {{ 'account.profile.edit' | t }}
                  </button>
                }
              </div>
              @if (editing() !== 'contact') {
                <dl class="facts">
                  <div>
                    <dt>{{ 'account.profile.phone' | t }}</dt>
                    <dd>{{ p.phone }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'account.profile.email' | t }}</dt>
                    <dd>{{ p.email || '—' }}</dd>
                  </div>
                </dl>
              } @else {
                <form class="form" [formGroup]="contact" (ngSubmit)="save('contact')">
                  <label class="label" for="phone">{{ 'account.profile.phone' | t }}</label>
                  <input
                    id="phone"
                    class="input"
                    type="tel"
                    inputmode="tel"
                    autocomplete="tel"
                    formControlName="phone"
                    [attr.aria-invalid]="
                      contact.controls.phone.invalid && contact.touched ? 'true' : null
                    "
                  />
                  @if (contact.controls.phone.invalid && contact.touched) {
                    <p class="error" role="alert">{{ 'account.profile.phone.invalid' | t }}</p>
                  }
                  <p class="note">{{ 'account.profile.phone.note' | t }}</p>
                  <label class="label" for="email">{{ 'account.profile.email' | t }}</label>
                  <input
                    id="email"
                    class="input"
                    type="email"
                    inputmode="email"
                    autocomplete="email"
                    formControlName="email"
                    [attr.aria-invalid]="
                      contact.controls.email.invalid && contact.touched ? 'true' : null
                    "
                  />
                  @if (contact.controls.email.invalid && contact.touched) {
                    <p class="error" role="alert">{{ 'account.profile.email.invalid' | t }}</p>
                  }
                  <ng-container [ngTemplateOutlet]="actions" />
                </form>
              }
            </app-card>

            <!-- Address -->
            <app-card id="s-address">
              <div class="head">
                <h2 class="sec">{{ 'account.profile.address' | t }}</h2>
                @if (editing() !== 'address') {
                  <button type="button" class="link" (click)="edit('address')">
                    {{ 'account.profile.edit' | t }}
                  </button>
                }
              </div>
              @if (editing() !== 'address') {
                <dl class="facts">
                  <div>
                    <dt>{{ 'account.profile.street' | t }}</dt>
                    <dd>{{ p.address.street || '—' }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'account.profile.lga' | t }}</dt>
                    <dd>{{ p.address.lga || '—' }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'account.profile.state' | t }}</dt>
                    <dd>{{ p.address.state || '—' }}</dd>
                  </div>
                </dl>
              } @else {
                <form class="form" [formGroup]="address" (ngSubmit)="save('address')">
                  <label class="label" for="street">{{ 'account.profile.street' | t }}</label>
                  <input
                    id="street"
                    class="input"
                    type="text"
                    autocomplete="street-address"
                    formControlName="street"
                  />
                  <label class="label" for="lga">{{ 'account.profile.lga' | t }}</label>
                  <input id="lga" class="input" type="text" formControlName="lga" />
                  <label class="label" for="state">{{ 'account.profile.state' | t }}</label>
                  <select id="state" class="input" formControlName="state">
                    <option value="">—</option>
                    @for (s of states; track s) {
                      <option [value]="s">{{ s }}</option>
                    }
                  </select>
                  <ng-container [ngTemplateOutlet]="actions" />
                </form>
              }
            </app-card>

            <!-- Work -->
            <app-card id="s-work">
              <div class="head">
                <h2 class="sec">{{ 'account.profile.work' | t }}</h2>
                @if (editing() !== 'work') {
                  <button type="button" class="link" (click)="edit('work')">
                    {{ 'account.profile.edit' | t }}
                  </button>
                }
              </div>
              @if (editing() !== 'work') {
                <dl class="facts">
                  <div>
                    <dt>{{ 'account.profile.employment' | t }}</dt>
                    <dd>
                      {{
                        p.work.employmentType
                          ? ('account.employment.' + p.work.employmentType | t)
                          : '—'
                      }}
                    </dd>
                  </div>
                  <div>
                    <dt>{{ 'account.profile.employer' | t }}</dt>
                    <dd>{{ p.work.employer || '—' }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'account.profile.income' | t }}</dt>
                    <dd>{{ money(p.work.monthlyIncome) }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'account.profile.ippis' | t }}</dt>
                    <dd class="mono">{{ p.work.ippisNumber || '—' }}</dd>
                  </div>
                </dl>
              } @else {
                <form class="form" [formGroup]="work" (ngSubmit)="save('work')">
                  <label class="label" for="emp">{{ 'account.profile.employment' | t }}</label>
                  <select id="emp" class="input" formControlName="employmentType">
                    @for (e of employment; track e) {
                      <option [value]="e">{{ 'account.employment.' + e | t }}</option>
                    }
                  </select>
                  <label class="label" for="employer">{{ 'account.profile.employer' | t }}</label>
                  <input id="employer" class="input" type="text" formControlName="employer" />
                  <label class="label" for="income">{{ 'account.profile.income' | t }}</label>
                  <input
                    id="income"
                    class="input"
                    type="text"
                    inputmode="numeric"
                    formControlName="monthlyIncome"
                    [attr.aria-invalid]="
                      work.controls.monthlyIncome.invalid && work.touched ? 'true' : null
                    "
                  />
                  @if (work.controls.monthlyIncome.invalid && work.touched) {
                    <p class="error" role="alert">{{ 'account.profile.income.invalid' | t }}</p>
                  }
                  <label class="label" for="ippis">{{ 'account.profile.ippis' | t }}</label>
                  <input
                    id="ippis"
                    class="input"
                    type="text"
                    inputmode="numeric"
                    formControlName="ippisNumber"
                  />
                  <ng-container [ngTemplateOutlet]="actions" />
                </form>
              }
            </app-card>

            <!-- Next of kin -->
            <app-card id="s-kin">
              <div class="head">
                <h2 class="sec">{{ 'account.profile.kin' | t }}</h2>
                @if (editing() !== 'kin') {
                  <button type="button" class="link" (click)="edit('kin')">
                    {{ 'account.profile.edit' | t }}
                  </button>
                }
              </div>
              @if (editing() !== 'kin') {
                <dl class="facts">
                  <div>
                    <dt>{{ 'account.profile.name' | t }}</dt>
                    <dd>{{ p.nextOfKin.name || '—' }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'account.profile.phone' | t }}</dt>
                    <dd>{{ p.nextOfKin.phone || '—' }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'account.profile.relationship' | t }}</dt>
                    <dd>{{ p.nextOfKin.relationship || '—' }}</dd>
                  </div>
                </dl>
              } @else {
                <form class="form" [formGroup]="kin" (ngSubmit)="save('kin')">
                  <label class="label" for="kname">{{ 'account.profile.name' | t }}</label>
                  <input id="kname" class="input" type="text" formControlName="name" />
                  <label class="label" for="kphone">{{ 'account.profile.phone' | t }}</label>
                  <input
                    id="kphone"
                    class="input"
                    type="tel"
                    inputmode="tel"
                    formControlName="phone"
                  />
                  <label class="label" for="krel">{{ 'account.profile.relationship' | t }}</label>
                  <input id="krel" class="input" type="text" formControlName="relationship" />
                  <ng-container [ngTemplateOutlet]="actions" />
                </form>
              }
            </app-card>

            <app-security />

            <button type="button" class="alt signout" (click)="signOut()">
              <span>{{ 'account.nav.signout' | t }}</span>
            </button>
          }
        }
      }

      <ng-template #actions>
        @if (failure()) {
          <p class="error" role="alert">{{ failure() }}</p>
        }
        <div class="row">
          <button type="submit" class="cta" [disabled]="saving()">
            <span>{{ (saving() ? 'account.profile.saving' : 'account.profile.save') | t }}</span>
          </button>
          <button type="button" class="alt" (click)="cancel()">
            {{ 'account.profile.cancel' | t }}
          </button>
        </div>
      </ng-template>
    </section>
  `,
  styles: [
    `
      .page {
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
      }
      .title {
        margin: var(--space-2) 0 0;
        font-family: var(--font-display);
        font-size: var(--fs-2xl, 30px);
        letter-spacing: -0.02em;
      }
      .hero {
        display: flex;
        align-items: center;
        gap: var(--space-4);
        padding: var(--space-6, 28px) var(--space-5);
        border-radius: var(--radius-xl);
        color: #fff;
        background:
          radial-gradient(120% 140% at 0% 0%, #ff9a5a 0%, transparent 55%),
          radial-gradient(120% 140% at 100% 100%, #7b6cf6 0%, transparent 60%),
          linear-gradient(135deg, #e8590c, #5b4bd6);
        box-shadow: var(--shadow-2);
      }
      .avatar {
        flex: none;
        display: grid;
        place-items: center;
        width: 64px;
        height: 64px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.22);
        border: 1px solid rgba(255, 255, 255, 0.45);
        font: 600 28px var(--font-display);
      }
      .hero-text {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .hero-name {
        font: 600 var(--fs-xl) var(--font-display);
        letter-spacing: -0.01em;
      }
      .hero-sub {
        opacity: 0.85;
        font-variant-numeric: tabular-nums;
      }
      .head {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .sec {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--fs-lg);
        font-weight: 600;
      }
      .link {
        border: 0;
        background: none;
        padding: 0;
        min-height: var(--tap-min);
        color: var(--text-accent);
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
      .facts {
        margin: 0;
      }
      .facts > div {
        display: flex;
        justify-content: space-between;
        gap: var(--space-4);
        padding: var(--space-3) 0;
        border-top: 1px solid var(--hairline);
      }
      .facts dt {
        color: var(--ink-soft);
      }
      .facts dd {
        margin: 0;
        font-weight: 600;
        text-align: right;
        overflow-wrap: anywhere;
      }
      .mono {
        font-family: var(--font-sans);
        font-variant-numeric: tabular-nums;
        letter-spacing: 0.02em;
      }
      .form {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        margin-top: var(--space-2);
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
      .note {
        margin: 0;
        font-size: var(--fs-sm);
        color: var(--ink-muted);
      }
      .error {
        margin: 0;
        font-size: var(--fs-sm);
        color: var(--danger-text);
      }
      .row {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        margin-top: var(--space-2);
      }
      .msg {
        margin: 0;
        color: var(--ink-soft);
      }
      .signout {
        align-self: stretch;
      }
      .side {
        display: none;
      }
      @media (min-width: 1024px) {
        .page {
          display: grid;
          grid-template-columns: 240px minmax(0, 640px);
          column-gap: var(--space-10, 64px);
          align-items: start;
        }
        .page > :not(.side):not(.title) {
          grid-column: 2;
        }
        .title {
          grid-column: 1 / -1;
          font-size: 48px;
        }
        .side {
          display: flex;
          flex-direction: column;
          gap: var(--space-2);
          grid-column: 1;
          grid-row: 2 / span 12;
          position: sticky;
          top: var(--space-6);
        }
        .side-head {
          margin: 0 0 var(--space-2);
          font: 600 var(--fs-lg) var(--font-display);
        }
        .side-link {
          border: 0;
          background: none;
          padding: 0;
          min-height: 36px;
          text-align: left;
          color: var(--ink-muted);
          font: inherit;
          font-size: var(--fs-lg);
          cursor: pointer;
        }
        .side-link:hover,
        .side-link:focus-visible {
          color: var(--ink);
          outline: none;
        }
        .row {
          flex-direction: row;
        }
        .row .cta,
        .row .alt {
          flex: 1;
        }
        .signout {
          display: none;
        }
      }
    `,
  ],
})
export class ProfileComponent implements OnInit {
  private readonly api = inject(ACCOUNT_API);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly stepUp = inject(StepUpService);
  private readonly toast = inject(ToastService);
  private readonly lang = inject(LangService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  protected readonly money = formatNaira;
  protected readonly day = formatDay;
  protected readonly states = NIGERIAN_STATES;
  protected readonly employment = EMPLOYMENT;
  protected readonly marital = ['single', 'married', 'divorced', 'widowed'] as const;

  protected readonly sections = [
    { id: 's-personal', key: 'account.profile.personal' },
    { id: 's-contact', key: 'account.profile.contact' },
    { id: 's-address', key: 'account.profile.address' },
    { id: 's-work', key: 'account.profile.work' },
    { id: 's-kin', key: 'account.profile.kin' },
    { id: 's-security', key: 'account.security.title' },
  ] as const;

  protected jump(id: string): void {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly profile = signal<Profile | null>(null);
  protected readonly editing = signal<Section | null>(null);
  protected readonly saving = signal(false);
  protected readonly failure = signal('');

  protected readonly personal = this.fb.group({
    gender: '' as Profile['gender'],
    maritalStatus: '' as Profile['maritalStatus'],
  });
  protected readonly contact = this.fb.group({
    phone: ['', [Validators.required, Validators.pattern(PHONE)]],
    email: ['', [Validators.pattern(/^\S+@\S+\.\S+$/)]],
  });
  protected readonly address = this.fb.group({ street: '', lga: '', state: '' });
  protected readonly work = this.fb.group({
    employmentType: 'government' as EmploymentKind,
    employer: '',
    monthlyIncome: ['', [Validators.required, Validators.pattern(/^\d{5,9}$/)]],
    ippisNumber: '',
  });
  protected readonly kin = this.fb.group({ name: '', phone: '', relationship: '' });

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.profile.set(await this.api.getProfile());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected edit(section: Section): void {
    const p = this.profile();
    if (!p) return;
    this.failure.set('');
    if (section === 'personal')
      this.personal.reset({ gender: p.gender, maritalStatus: p.maritalStatus });
    if (section === 'contact') this.contact.reset({ phone: p.phone, email: p.email });
    if (section === 'address') this.address.reset({ ...p.address });
    if (section === 'work')
      this.work.reset({
        employmentType: p.work.employmentType || 'government',
        employer: p.work.employer,
        monthlyIncome: String(p.work.monthlyIncome),
        ippisNumber: p.work.ippisNumber,
      });
    if (section === 'kin') this.kin.reset({ ...p.nextOfKin });
    this.editing.set(section);
  }

  protected cancel(): void {
    this.editing.set(null);
    this.failure.set('');
  }

  protected async save(section: Section): Promise<void> {
    const p = this.profile();
    if (!p || this.saving()) return;
    const form = {
      personal: this.personal,
      contact: this.contact,
      address: this.address,
      work: this.work,
      kin: this.kin,
    }[section];
    form.markAllAsTouched();
    if (form.invalid) return;

    let update: ProfileUpdate;
    if (section === 'personal') update = { ...this.personal.getRawValue() };
    else if (section === 'contact')
      update = {
        phone: this.contact.controls.phone.value.trim(),
        email: this.contact.controls.email.value.trim(),
      };
    else if (section === 'address') update = { address: this.address.getRawValue() };
    else if (section === 'work')
      update = {
        work: {
          ...this.work.getRawValue(),
          monthlyIncome: Number(this.work.controls.monthlyIncome.value),
        },
      };
    else update = { nextOfKin: this.kin.getRawValue() };

    // A new phone number is the one thing that needs a fresh code: it is where every later code goes.
    let code: string | undefined;
    if (update.phone && update.phone !== p.phone) {
      const answer = await this.stepUp.ask(this.lang.t('account.profile.phone.confirm'));
      if (!answer) return;
      code = answer;
    }
    this.saving.set(true);
    this.failure.set('');
    try {
      const res = await this.api.updateProfile(update, code);
      if (res.status === 'saved') {
        this.profile.set(res.profile);
        this.editing.set(null);
        this.toast.success(this.lang.t('account.profile.saved'), 3000);
      } else {
        this.failure.set(this.lang.t(`account.profile.fail.${res.reason}`));
      }
    } catch {
      this.failure.set(this.lang.t('account.profile.fail.service-down'));
    } finally {
      this.saving.set(false);
    }
  }

  protected async signOut(): Promise<void> {
    await this.session.signOut();
    await this.router.navigateByUrl('/account/sign-in');
  }
}
