import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { APPLY_START } from '../account-routes';
import { daysUntil, formatDay, formatNaira } from '../format';
import { LangService } from '../../../core/i18n/lang.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { LoanBookService } from '../loans/loan-book.service';
import { SessionService } from '../session/session.service';
import { WalletService } from '../wallet/wallet.service';
import { CardComponent } from '../ui/card.component';
import { PromoCardComponent } from '../ui/promo-card.component';
import { LoanCardComponent } from '../ui/loan-card.component';

/**
 * The first screen, built from cards: what is due and what is owed (with a "View all" button), how far the repayments have
 * come, the wallet drawn as a card, then each loan, then a way to borrow again.
 */
@Component({
  selector: 'app-home',
  imports: [RouterLink, TPipe, CardComponent, LoanCardComponent, PromoCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="home">
      <header class="head">
        <p class="hello">{{ 'account.home.greeting' | t: { name: name() } }}</p>
      </header>

      @switch (book.loansState()) {
        @case ('error') {
          <p class="msg" role="alert">{{ 'account.loans.error' | t }}</p>
          <button type="button" class="alt" (click)="book.loadLoans(true)">
            {{ 'account.common.retry' | t }}
          </button>
        }
        @case ('ready') {
          <div class="grid">
            <!-- What is due, and what is owed in all -->
            <app-card
              variant="elevated"
              class="due"
              [tone]="book.totalArrears() > 0 ? 'danger' : 'default'"
            >
              <p class="label">{{ 'account.home.card.payments' | t }}</p>
              @if (book.totalArrears() > 0) {
                <p class="amount">{{ money(book.totalArrears()) }}</p>
                <p class="amount amount--soft is-late">{{ 'account.home.late' | t }}</p>
              } @else if (book.next(); as n) {
                <p class="amount">{{ money(n.monthlyRepayment) }}</p>
                <p class="amount amount--soft">
                  {{ 'account.home.due' | t: { when: when(n.nextDueDate) } }}
                </p>
              } @else {
                <p class="amount">{{ 'account.home.next.none' | t }}</p>
              }
              @if (dueLoan(); as d) {
                <span class="product-pill">{{ d.productName }}</span>
              }
              <div class="foot">
                <span class="owed"
                  >{{ money(book.totalOutstanding()) }} {{ 'account.home.totalowed' | t }}</span
                >
                <a class="pill-btn" routerLink="/account/loans">{{
                  'account.home.loans.all' | t
                }}</a>
              </div>
            </app-card>

            <!-- The wallet, drawn as a card -->
            <app-card variant="elevated" class="wallet">
              <p class="label">{{ 'account.home.card.wallet' | t }}</p>
              @if (wallet.wallet(); as w) {
                <p class="amount amount--sm">{{ money(w.balance) }}</p>
                <p class="wallet-note">{{ 'account.home.wallet.hint' | t }}</p>
                <div class="foot">
                  <span class="owed"></span>
                  <a class="pill-btn" routerLink="/account/wallet">{{
                    'account.wallet.topup' | t
                  }}</a>
                </div>
              } @else {
                <p class="msg" role="status">{{ 'account.wallet.loading' | t }}</p>
              }
            </app-card>
          </div>

          @if (book.open().length > 0) {
            <section aria-labelledby="loans-title" class="group">
              <div class="group-head">
                <h2 id="loans-title" class="group-title">{{ 'account.home.loans' | t }}</h2>
                <a class="link" routerLink="/account/loans">{{ 'account.home.loans.all' | t }}</a>
              </div>
              <ul class="list">
                @for (l of book.open(); track l.id) {
                  <li><app-loan-card [loan]="l" /></li>
                }
              </ul>
            </section>
          }

          <!-- Taking another loan is the normal application again, in the application app. The same promo card (illustration and device) as self-service. -->
          <app-promo-card
            [title]="'account.home.new.title' | t"
            [description]="'account.home.new.body' | t"
            [ctaLabel]="'account.home.new.cta' | t"
            [dismissible]="false"
            [fluid]="true"
            (action)="applyNow()"
          />
        }
        @default {
          <p class="msg" role="status">{{ 'account.loans.loading' | t }}</p>
        }
      }
    </section>
  `,
  styles: [
    `
      .home {
        display: flex;
        flex-direction: column;
        gap: var(--space-6, 28px);
      }
      .head {
        padding: var(--space-3) 0 0;
      }
      .hello {
        margin: 0;
        font: 600 var(--fs-xl) var(--font-display);
        letter-spacing: -0.01em;
      }
      .grid {
        display: flex;
        flex-direction: column;
        gap: var(--space-5);
      }
      .label {
        margin: 0;
        font: 600 var(--fs-md) var(--font-sans);
        color: var(--ink-soft);
      }
      .amount {
        margin: 0;
        font: 600 clamp(40px, 11vw, 56px) var(--font-display);
        letter-spacing: -0.03em;
        line-height: 1.02;
        font-variant-numeric: tabular-nums;
      }
      .amount--soft {
        color: var(--ink-muted);
        margin-top: calc(var(--space-1) * -1);
        font-size: clamp(24px, 6vw, 30px);
      }
      .amount--sm {
        font-size: clamp(28px, 7vw, 34px);
        letter-spacing: -0.02em;
      }
      .wallet-note {
        margin: 0;
        color: var(--ink-soft);
        font-size: var(--fs-md);
      }
      .amount--soft.is-late {
        color: var(--danger-text);
        font-weight: 700;
      }
      .due .amount:first-of-type {
        color: var(--ink);
      }
      .foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        margin-top: auto;
        padding-top: var(--space-4);
      }
      .owed {
        font-size: var(--fs-md);
        color: var(--ink);
      }
      .pill-btn {
        display: inline-flex;
        align-items: center;
        min-height: 40px;
        padding: 0 var(--space-5);
        border-radius: var(--radius-pill);
        background: var(--surface-2);
        color: var(--ink);
        text-decoration: none;
        font-weight: 600;
        white-space: nowrap;
      }
      .pill-btn:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
      }
      @media (hover: hover) and (pointer: fine) {
        .pill-btn:hover {
          background: var(--hairline-strong);
        }
      }
      .product-pill {
        align-self: flex-start;
        margin-top: var(--space-2);
        display: inline-flex;
        align-items: center;
        height: 32px;
        padding: 0 var(--space-4);
        border-radius: var(--radius-pill);
        background: var(--surface-2);
        font-size: var(--fs-md);
        font-weight: 600;
      }
      .msg {
        margin: 0;
        color: var(--ink-soft);
      }
      .group {
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
      }
      .group-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
      }
      .group-title {
        margin: 0;
        font: 600 var(--fs-lg) var(--font-display);
      }
      .link {
        color: var(--text-accent);
        font-weight: 500;
        text-underline-offset: 3px;
      }
      .list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
      }
      @media (min-width: 1024px) {
        .grid {
          display: grid;
          grid-template-columns: 1.4fr 1fr;
          align-items: stretch;
          gap: var(--space-6, 28px);
        }
        .list {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: var(--space-6, 28px);
        }
        .hello {
          font-size: 48px;
        }
      }
    `,
  ],
})
export class HomeComponent implements OnInit {
  protected readonly book = inject(LoanBookService);
  protected readonly wallet = inject(WalletService);
  private readonly session = inject(SessionService);
  private readonly lang = inject(LangService);
  private readonly router = inject(Router);
  protected readonly applyUrl = APPLY_START;
  protected readonly money = formatNaira;
  protected readonly name = computed(() => this.session.customer()?.firstName ?? '');
  /** The loan the amount above is for: the overdue one first, otherwise the one due next. */
  protected readonly dueLoan = computed(
    () => this.book.open().find((l) => l.arrears > 0) ?? this.book.next(),
  );

  protected applyNow(): void {
    void this.router.navigateByUrl(this.applyUrl);
  }

  ngOnInit(): void {
    void this.book.loadLoans();
    void this.wallet.loadWallet();
  }

  /** "today", "tomorrow" or "12 Dec 2026", in the customer's language. */
  protected when(day: string | null): string {
    if (!day) return '';
    const n = daysUntil(day);
    if (n === 0) return this.lang.t('account.home.next.today');
    if (n === 1) return this.lang.t('account.home.next.tomorrow');
    return formatDay(day);
  }
}
