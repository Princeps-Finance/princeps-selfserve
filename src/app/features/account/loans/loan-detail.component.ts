import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { APPLY_START } from '../account-routes';
import type { LoanAccountDetail, LoanDocument, Payment } from '../data-access/account-contract';
import { ACCOUNT_API } from '../data-access/account-api';
import { formatDay, formatNaira } from '../format';
import { LangService } from '../../../core/i18n/lang.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { LoanBookService } from './loan-book.service';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { CardComponent } from '../ui/card.component';
import { ProgressBarComponent } from '../ui/progress-bar.component';
import { StatusPillComponent, type PillTone } from '../ui/status-pill.component';
import { SvgIconComponent } from '../ui/svg-icon.component';
import { LiquidateDialogComponent } from './dialogs/liquidate-dialog.component';
import { PayDialogComponent } from './dialogs/pay-dialog.component';
import { ReceiptDialogComponent } from '../payments/receipt-dialog.component';

type Tab = 'payments' | 'schedule' | 'terms' | 'documents';
const TABS: readonly Tab[] = ['payments', 'schedule', 'terms', 'documents'];
const TONE: Record<string, PillTone> = {
  paid: 'success',
  due: 'warning',
  overdue: 'danger',
  upcoming: 'neutral',
  'part-paid': 'warning',
};

/** One loan in full: what is owed, the actions (Pay now, Liquidate), and tabs for payments, the schedule, the terms and the documents. */
@Component({
  selector: 'app-loan-detail',
  imports: [
    RouterLink,
    TPipe,
    CardComponent,
    ProgressBarComponent,
    StatusPillComponent,
    SvgIconComponent,
    PayDialogComponent,
    LiquidateDialogComponent,
    ReceiptDialogComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <a class="back glass-pill" routerLink="/account/loans">{{ 'account.loan.back' | t }}</a>

      @switch (state()) {
        @case ('loading') {
          <p class="msg" role="status">{{ 'account.loans.loading' | t }}</p>
        }
        @case ('error') {
          <div class="msg" role="alert">
            <p>{{ 'account.loans.error' | t }}</p>
            <button type="button" class="alt" (click)="load()">
              {{ 'account.common.retry' | t }}
            </button>
          </div>
        }
        @case ('missing') {
          <p class="msg" role="alert">{{ 'account.loan.notfound' | t }}</p>
        }
        @case ('ready') {
          @if (loan(); as l) {
            <header class="head">
              <p class="kind">{{ 'account.loans.kind.' + l.kind | t }}</p>
              <h1 class="title">{{ l.productName }}</h1>
              <p class="owed-label">{{ 'account.loans.owed' | t }}</p>
              <p class="big">{{ money(l.outstanding) }}</p>
              <app-card class="progress-card">
                <p class="progress-line">
                  <strong>{{ money(l.totalRepayable - l.outstanding) }}</strong>
                  {{ 'account.loan.repaid.of' | t: { total: money(l.totalRepayable) } }}
                </p>
                <app-progress-bar
                  [fraction]="fraction()"
                  [label]="'account.loan.repaid.label' | t: { percent: percent() }"
                />
                <p class="progress-sub">{{ percent() }}% {{ 'account.loan.repaid.percent' | t }}</p>
              </app-card>
              <p class="method">{{ 'account.loans.method.' + l.repaymentMethod | t }}</p>
              @if (l.purchase; as b) {
                <dl class="dates">
                  <div>
                    <dt>{{ 'account.loan.merchant' | t }}</dt>
                    <dd>{{ b.merchant }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'account.loan.item' | t }}</dt>
                    <dd>{{ b.item }}</dd>
                  </div>
                </dl>
              }
              <dl class="dates">
                <div>
                  <dt>{{ 'account.loan.disbursed.short' | t }}</dt>
                  <dd>{{ l.disbursedAt ? day(l.disbursedAt) : '—' }}</dd>
                </div>
                <div>
                  <dt>{{ 'account.loan.nextpay' | t }}</dt>
                  <dd>{{ l.nextDueDate ? day(l.nextDueDate) : '—' }}</dd>
                </div>
              </dl>
            </header>

            @if (l.arrears > 0) {
              <app-card variant="accent" tone="danger"
                ><p class="alert-text" role="status">
                  {{ 'account.home.overdue' | t: { amount: money(l.arrears) } }}
                </p></app-card
              >
            }

            @if (l.capabilities.repayNow || l.capabilities.liquidate) {
              <div class="actions">
                @if (l.capabilities.repayNow) {
                  <button type="button" class="cta" (click)="payOpen.set(true)">
                    <span>{{ 'account.loan.pay' | t }}</span>
                  </button>
                }
                @if (l.capabilities.liquidate) {
                  <button type="button" class="alt" (click)="liqOpen.set(true)">
                    <span>{{ 'account.loan.liquidate' | t }}</span>
                  </button>
                }
              </div>
            }

            @if (l.topUp.eligible) {
              <app-card variant="accent">
                <p class="topup-title">{{ 'account.topup.offer.title' | t }}</p>
                <p class="topup-text">{{ 'account.topup.offer.body' | t }}</p>
                <a class="alt" [routerLink]="topUpUrl"
                  ><span>{{ 'account.topup.cta.open' | t }}</span></a
                >
              </app-card>
            } @else if (l.topUp.reason === 'overdue') {
              <p class="topup-text" role="status">{{ 'account.topup.overdue' | t }}</p>
            }

            <div class="tabs" role="tablist" [attr.aria-label]="l.productName">
              @for (t of tabs; track t) {
                <button
                  type="button"
                  role="tab"
                  class="tab"
                  [id]="'tab-' + t"
                  [attr.aria-selected]="tab() === t"
                  [attr.aria-controls]="'panel-' + t"
                  [attr.tabindex]="tab() === t ? 0 : -1"
                  (click)="tab.set(t)"
                  (keydown)="onTabKey($event)"
                >
                  {{ 'account.loan.tab.' + t | t }}
                </button>
              }
            </div>

            <div
              class="panel"
              role="tabpanel"
              [id]="'panel-' + tab()"
              [attr.aria-labelledby]="'tab-' + tab()"
            >
              @switch (tab()) {
                @case ('payments') {
                  @if (payments().length === 0) {
                    <p class="msg">{{ 'account.loan.payments.none' | t }}</p>
                  } @else {
                    <ul class="pay-list">
                      @for (p of payments(); track p.id) {
                        <li class="pay">
                          <button type="button" class="pay-btn" (click)="receipt.set(p)">
                            <span class="pay-main"
                              ><span class="pay-amount">{{ money(p.amount) }}</span
                              ><span class="pay-meta"
                                >{{ day(p.date) }} ·
                                {{ 'account.payments.channel.' + p.channel | t }} ·
                                {{ p.reference }}</span
                              ></span
                            >
                            <app-status-pill
                              [tone]="
                                p.status === 'successful'
                                  ? 'success'
                                  : p.status === 'pending'
                                    ? 'warning'
                                    : 'danger'
                              "
                              >{{ 'account.payments.status.' + p.status | t }}</app-status-pill
                            >
                          </button>
                        </li>
                      }
                    </ul>
                  }
                }
                @case ('schedule') {
                  <div
                    class="table-scroll"
                    tabindex="0"
                    role="region"
                    [attr.aria-label]="'account.loan.schedule' | t"
                  >
                    <table class="table">
                      <thead>
                        <tr>
                          <th scope="col">{{ 'account.loan.col.no' | t }}</th>
                          <th scope="col">{{ 'account.loan.col.due' | t }}</th>
                          <th scope="col">{{ 'account.loan.col.amount' | t }}</th>
                          <th scope="col">{{ 'account.loan.col.status' | t }}</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (i of l.schedule; track i.number) {
                          <tr>
                            <td>{{ i.number }}</td>
                            <td>{{ day(i.dueDate) }}</td>
                            <td>{{ money(i.amountDue) }}</td>
                            <td>
                              <app-status-pill [tone]="tone(i.status)">{{
                                'account.instalment.' + i.status | t
                              }}</app-status-pill>
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
                @case ('terms') {
                  <dl class="facts">
                    <div>
                      <dt>{{ 'account.loan.borrowed' | t }}</dt>
                      <dd>{{ money(l.principal) }}</dd>
                    </div>
                    <div>
                      <dt>{{ 'account.loan.rate' | t }}</dt>
                      <!-- 0 means the lending system states no rate: show a dash, not a misleading 0%. -->
                      <dd>
                        {{ l.ratePercent ? l.ratePercent + '%' : '—' }} ·
                        {{ l.terms.interestModel }}
                      </dd>
                    </div>
                    <div>
                      <dt>{{ 'account.loan.tenor' | t }}</dt>
                      <dd>{{ l.terms.tenorMonths }} {{ 'account.loan.months' | t }}</dd>
                    </div>
                    <div>
                      <dt>{{ 'account.loan.monthly' | t }}</dt>
                      <dd>{{ money(l.monthlyRepayment) }}</dd>
                    </div>
                    <div>
                      <dt>{{ 'account.loan.interest' | t }}</dt>
                      <dd>{{ money(l.terms.totalInterest) }}</dd>
                    </div>
                    @for (f of l.terms.fees; track f.name) {
                      <div>
                        <dt>{{ f.name }}</dt>
                        <dd>{{ money(f.amount) }}</dd>
                      </div>
                    }
                    <div class="strong">
                      <dt>{{ 'account.loan.total' | t }}</dt>
                      <dd>{{ money(l.terms.totalRepayable) }}</dd>
                    </div>
                    <div>
                      <dt>{{ 'account.loan.first' | t }}</dt>
                      <dd>{{ day(l.terms.firstDueDate) }}</dd>
                    </div>
                    <div>
                      <dt>{{ 'account.loan.last' | t }}</dt>
                      <dd>{{ day(l.terms.lastDueDate) }}</dd>
                    </div>
                    <div>
                      <dt>{{ 'account.loan.disbursed' | t }}</dt>
                      <dd>{{ day(l.disbursedAt) }}</dd>
                    </div>
                    <div>
                      <dt>{{ 'account.loan.ref' | t }}</dt>
                      <dd class="mono">{{ l.reference }}</dd>
                    </div>
                    @if (l.terms.mandateReference) {
                      <div>
                        <dt>{{ 'account.loan.mandate' | t }}</dt>
                        <dd class="mono">{{ l.terms.mandateReference }}</dd>
                      </div>
                    }
                  </dl>
                }
                @case ('documents') {
                  @switch (docsState()) {
                    @case ('loading') {
                      <p class="msg" role="status">{{ 'account.loan.docs.loading' | t }}</p>
                    }
                    @case ('error') {
                      <div class="msg" role="alert">
                        <p>{{ 'account.loan.docs.error' | t }}</p>
                        <button type="button" class="alt" (click)="loadDocs()">
                          {{ 'account.common.retry' | t }}
                        </button>
                      </div>
                    }
                    @default {
                      <ul class="docs">
                        @for (d of docs(); track d.id) {
                          <li class="doc">
                            <app-svg-icon name="doc" [size]="22" />
                            <span class="doc-main"
                              ><span class="doc-name">{{ d.name }}</span
                              ><span class="doc-meta">{{
                                d.available ? day(d.issuedAt) : ('account.loan.docs.later' | t)
                              }}</span></span
                            >
                            @if (d.available) {
                              <button type="button" class="ghost" (click)="openDoc(d)">
                                {{ 'account.loan.docs.open' | t }}
                              </button>
                            } @else {
                              <span class="locked">{{ 'account.loan.docs.locked' | t }}</span>
                            }
                          </li>
                        } @empty {
                          <li class="msg">{{ 'account.loan.docs.none' | t }}</li>
                        }
                      </ul>
                    }
                  }
                }
              }
            </div>

            <app-receipt-dialog [payment]="receipt()" (closed)="receipt.set(null)" />
            <app-pay-dialog [open]="payOpen()" [loan]="l" (closed)="onDialogClosed('pay')" />
            <app-liquidate-dialog [open]="liqOpen()" [loan]="l" (closed)="onDialogClosed('liq')" />
          }
        }
      }
    </section>
  `,
  styles: [
    `
      .page {
        display: flex;
        flex-direction: column;
        gap: var(--space-5);
      }
      .back {
        align-self: flex-start;
        text-decoration: none;
        min-height: 40px;
        padding: 0 var(--space-4);
        font-size: var(--fs-md);
      }
      .head {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .kind {
        margin: 0;
        font: 600 var(--fs-md) var(--font-sans);
        color: var(--ink-muted);
      }
      .title {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--fs-xl);
        letter-spacing: -0.01em;
      }
      .owed-label {
        margin: var(--space-4) 0 0;
        color: var(--ink-soft);
      }
      .big {
        margin: 0;
        font-family: var(--font-display);
        font-size: clamp(40px, 11vw, 56px);
        font-weight: 700;
        letter-spacing: -0.03em;
        line-height: 1.05;
        font-variant-numeric: tabular-nums;
      }
      .progress-card {
        margin-top: var(--space-3);
      }
      .progress-line {
        margin: 0;
        color: var(--ink-soft);
      }
      .progress-line strong {
        color: var(--ink);
        font: 700 var(--fs-xl) var(--font-display);
      }
      .progress-sub {
        margin: 0;
        font-size: var(--fs-sm);
        color: var(--ink-muted);
        font-variant-numeric: tabular-nums;
      }
      .method {
        margin: var(--space-2) 0 0;
        color: var(--ink-soft);
        font-size: var(--fs-md);
      }
      .topup-title {
        margin: 0;
        font: 600 var(--fs-lg) var(--font-display);
      }
      .topup-text {
        margin: 0;
        color: var(--ink-soft);
      }
      .dates {
        margin: var(--space-3) 0 0;
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: var(--space-3);
      }
      .dates > div {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: var(--space-3) var(--space-4);
        border-radius: var(--radius-md);
        background: var(--surface-2);
        min-width: 0;
      }
      .dates dt {
        font-size: var(--fs-sm);
        color: var(--ink-soft);
      }
      .dates dd {
        margin: 0;
        font-weight: 600;
        overflow-wrap: anywhere;
      }
      .alert-text {
        margin: 0;
        font-weight: 600;
        color: var(--danger-text);
      }
      .alert-box {
        margin: 0;
        padding: var(--space-4);
        border-radius: var(--radius-lg);
        background: color-mix(in srgb, var(--danger) 10%, transparent);
        border-left: 3px solid var(--danger-text);
        font-weight: 500;
      }
      .actions {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: var(--space-2);
      }
      .actions .cta,
      .actions .alt {
        margin: 0 !important;
        padding: 0 var(--space-3);
      }
      .tabs {
        display: flex;
        gap: 2px;
        padding: var(--space-1);
        border-radius: var(--radius-pill);
        background: var(--surface-2);
      }
      .tab {
        flex: 1 1 0;
        min-width: 0;
        min-height: 40px;
        padding: 0 var(--space-2);
        border: 0;
        border-radius: var(--radius-pill);
        background: none;
        color: var(--ink-soft);
        font: inherit;
        font-size: var(--fs-sm);
        font-weight: 600;
        white-space: nowrap;
        cursor: pointer;
      }
      @media (min-width: 480px) {
        .tab {
          font-size: var(--fs-md);
          padding: 0 var(--space-3);
        }
      }
      .tab[aria-selected='true'] {
        background: var(--surface-0);
        color: var(--ink);
        box-shadow: var(--shadow-1);
      }
      .tab:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
      }
      .facts {
        margin: 0;
        display: flex;
        flex-direction: column;
        border-top: 1px solid var(--hairline);
      }
      .facts > div {
        display: flex;
        justify-content: space-between;
        gap: var(--space-4);
        padding: var(--space-4) 0;
        border-bottom: 1px solid var(--hairline);
      }
      .facts dt {
        color: var(--ink-soft);
      }
      .facts dd {
        margin: 0;
        font-weight: 600;
        text-align: right;
        font-variant-numeric: tabular-nums;
      }
      .facts .strong dd {
        font-size: var(--fs-lg);
      }
      .mono {
        font-family: var(--font-sans);
        font-variant-numeric: tabular-nums;
        letter-spacing: 0.02em;
      }
      .table-scroll {
        overflow-x: auto;
      }
      .table {
        width: 100%;
        border-collapse: collapse;
        font-size: var(--fs-sm);
      }
      .table th,
      .table td {
        padding: 10px 8px;
        border-bottom: 1px solid var(--hairline);
        text-align: left;
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
      }
      .table thead th {
        font-size: var(--fs-sm);
        font-weight: 600;
        text-transform: none;
        letter-spacing: 0;
        color: var(--ink-muted);
        border-bottom: 1px solid var(--hairline-strong);
      }
      .pay-list,
      .docs {
        list-style: none;
        margin: 0;
        padding: 0;
        border-top: 1px solid var(--hairline);
      }
      .pay {
        border-bottom: 1px solid var(--hairline);
      }
      .pay-btn {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        padding: var(--space-3) 0;
        border: 0;
        background: none;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: pointer;
      }
      .pay-btn:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
        border-radius: var(--radius-sm);
      }
      .pay-main {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .pay-amount {
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      .pay-meta {
        font-size: var(--fs-sm);
        color: var(--ink-soft);
        overflow-wrap: anywhere;
      }
      .doc {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-3) 0;
        border-bottom: 1px solid var(--hairline);
        color: var(--ink-soft);
      }
      .doc-main {
        flex: 1;
        display: flex;
        flex-direction: column;
        min-width: 0;
        color: var(--ink);
      }
      .doc-name {
        font-weight: 600;
      }
      .doc-meta {
        font-size: var(--fs-sm);
        color: var(--ink-soft);
      }
      .locked {
        flex: none;
        padding: 6px var(--space-3);
        border-radius: var(--radius-pill);
        background: var(--surface-2);
        color: var(--ink-muted);
        font-size: var(--fs-sm);
        font-weight: 600;
      }
      .ghost {
        min-height: 40px;
        padding: 0 var(--space-4);
        border: 1px solid var(--action-primary);
        border-radius: var(--btn-radius);
        background: transparent;
        color: var(--text-accent);
        font: inherit;
        font-weight: 600;
        cursor: pointer;
      }
      .ghost:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
      }
      .msg {
        margin: 0;
        color: var(--ink-soft);
      }
    `,
  ],
})
export class LoanDetailComponent implements OnInit {
  /** From the route (`/account/loans/:id`). Follows the address, so opening another loan from search shows that loan. */
  private readonly route = inject(ActivatedRoute);
  readonly id = toSignal(this.route.paramMap.pipe(map((p) => p.get('id') ?? '')), {
    initialValue: this.route.snapshot.paramMap.get('id') ?? '',
  });
  private readonly api = inject(ACCOUNT_API);
  private readonly book = inject(LoanBookService);
  private readonly toast = inject(ToastService);
  private readonly lang = inject(LangService);

  protected readonly tabs = TABS;
  protected readonly tab = signal<Tab>('payments');
  protected readonly state = signal<'loading' | 'ready' | 'error' | 'missing'>('loading');
  protected readonly loan = signal<LoanAccountDetail | null>(null);
  protected readonly docs = signal<LoanDocument[]>([]);
  protected readonly docsState = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly receipt = signal<Payment | null>(null);
  protected readonly payOpen = signal(false);
  protected readonly liqOpen = signal(false);
  /** A top-up loan is the normal application, so it goes to the application portal. The portal verifies the customer again. */
  protected readonly topUpUrl = APPLY_START;
  protected readonly payments = computed<Payment[]>(() =>
    this.book.payments().filter((p) => p.loanId === this.id()),
  );
  /** How much of what the loan costs in total has been paid, by amount. */
  protected readonly fraction = computed(() => {
    const l = this.loan();
    return l && l.totalRepayable > 0 ? (l.totalRepayable - l.outstanding) / l.totalRepayable : 0;
  });
  protected readonly percent = computed(() => Math.round(this.fraction() * 100));
  protected readonly money = formatNaira;
  protected readonly day = formatDay;

  constructor() {
    // A new loan id (the first one, or another loan opened from search) loads that loan; its documents load again when asked.
    effect(() => {
      if (!this.id()) return;
      untracked(() => {
        this.docsState.set('loading');
        void this.load();
      });
    });
    // The documents load the first time their tab opens.
    effect(() => {
      if (this.tab() === 'documents' && this.docsState() === 'loading')
        untracked(() => void this.loadDocs());
    });
  }

  ngOnInit(): void {
    void this.book.loadPayments();
  }

  protected tone(status: string): PillTone {
    return TONE[status] ?? 'neutral';
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const loan = await this.api.getLoan(this.id());
      this.loan.set(loan);
      this.state.set(loan ? 'ready' : 'missing');
    } catch {
      this.state.set('error');
    }
  }

  protected async loadDocs(): Promise<void> {
    this.docsState.set('loading');
    try {
      this.docs.set(await this.api.listLoanDocuments(this.id()));
      this.docsState.set('ready');
    } catch {
      this.docsState.set('error');
    }
  }

  /**
   * Fetches the PDF with the session (cookie or bearer token) and shows it. The tab is opened at once, inside the tap, because
   * phones block a tab opened after waiting; the PDF is put into it when it arrives. If the browser blocks the tab anyway, the PDF
   * is downloaded instead.
   */
  protected async openDoc(d: LoanDocument): Promise<void> {
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    try {
      const pdf = await this.api.getDocument(d.id);
      const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
      if (tab && !tab.closed) tab.location.href = url;
      else {
        const link = document.createElement('a');
        link.href = url;
        link.download = `${d.name}.pdf`;
        link.click();
      }
      // The tab has its own copy once loaded; free ours after a while.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      tab?.close();
      this.toast.error(this.lang.t('account.loan.docs.error'), 5000);
    }
  }

  /** Arrow keys move between the tabs. */
  protected onTabKey(evt: KeyboardEvent): void {
    const i = TABS.indexOf(this.tab());
    const next =
      evt.key === 'ArrowRight'
        ? (i + 1) % TABS.length
        : evt.key === 'ArrowLeft'
          ? (i - 1 + TABS.length) % TABS.length
          : -1;
    if (next < 0) return;
    evt.preventDefault();
    this.tab.set(TABS[next]);
    queueMicrotask(() => document.getElementById('tab-' + TABS[next])?.focus());
  }

  /** After a payment or payoff the loan is read again, so the balance, schedule and payments are the server's. */
  protected onDialogClosed(which: 'pay' | 'liq'): void {
    (which === 'pay' ? this.payOpen : this.liqOpen).set(false);
    void this.refresh();
  }

  /** Reads the loan again without blanking the screen. */
  private async refresh(): Promise<void> {
    try {
      this.loan.set(await this.api.getLoan(this.id()));
    } catch {
      /* the screen keeps what it had; the next visit reads it again */
    }
  }
}
