import { RouterLink } from '@angular/router';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { APPLY_START } from '../account-routes';
import { TPipe } from '../../../core/i18n/t.pipe';
import { LoanBookService } from './loan-book.service';
import { LoanCardComponent } from '../ui/loan-card.component';

/** Every loan, open ones first. */
@Component({
  selector: 'app-loans',
  imports: [RouterLink, TPipe, LoanCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <h1 class="title">{{ 'account.loans.title' | t }}</h1>
      @switch (book.loansState()) {
        @case ('error') {
          <div class="state" role="alert">
            <p>{{ 'account.loans.error' | t }}</p>
            <button type="button" class="alt" (click)="book.loadLoans(true)">
              {{ 'account.common.retry' | t }}
            </button>
          </div>
        }
        @case ('ready') {
          @if (book.loans().length === 0) {
            <div class="state">
              <p>{{ 'account.loans.none' | t }}</p>
              <a class="cta" [routerLink]="applyUrl">{{ 'account.loans.none.cta' | t }}</a>
            </div>
          }
          <div class="pills" role="tablist" [attr.aria-label]="'account.loans.title' | t">
            <button
              type="button"
              role="tab"
              class="pill"
              [attr.aria-selected]="tab() === 'open'"
              (click)="tab.set('open')"
            >
              {{ 'account.loans.open' | t }} · {{ book.open().length }}
            </button>
            <button
              type="button"
              role="tab"
              class="pill"
              [attr.aria-selected]="tab() === 'past'"
              (click)="tab.set('past')"
            >
              {{ 'account.loans.past' | t }} · {{ book.completed().length }}
            </button>
          </div>
          @if (shown().length > 0) {
            <ul class="list" role="tabpanel">
              @for (l of shown(); track l.id) {
                <li><app-loan-card [loan]="l" /></li>
              }
            </ul>
          } @else if (book.loans().length > 0) {
            <p class="state">
              {{ (tab() === 'open' ? 'account.loans.open.none' : 'account.loans.past.none') | t }}
            </p>
          }
        }
        @default {
          <p class="state" role="status">{{ 'account.loans.loading' | t }}</p>
        }
      }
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
      @media (min-width: 1024px) {
        .title {
          font-size: 48px;
        }
      }
      .pills {
        display: flex;
        gap: var(--space-2);
        flex-wrap: wrap;
      }
      .pill {
        min-height: 44px;
        padding: 0 var(--space-5);
        border: 0;
        border-radius: var(--radius-pill);
        background: var(--surface-0);
        color: var(--ink);
        box-shadow: var(--shadow-1);
        font: inherit;
        font-weight: 600;
        cursor: pointer;
      }
      .pill[aria-selected='true'] {
        background: var(--ink);
        color: var(--canvas);
      }
      .pill:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
      }
      .group {
        margin: var(--space-2) 0 0;
        font-family: var(--font-display);
        font-size: var(--fs-lg);
        font-weight: 600;
      }
      .list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }
      .state {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        align-items: flex-start;
        color: var(--ink-soft);
      }
      .state p {
        margin: 0;
      }
      @media (min-width: 1024px) {
        .list {
          display: grid;
          grid-template-columns: 1fr 1fr;
        }
      }
    `,
  ],
})
export class LoansComponent implements OnInit {
  protected readonly tab = signal<'open' | 'past'>('open');
  protected readonly shown = computed(() =>
    this.tab() === 'open' ? this.book.open() : this.book.completed(),
  );
  protected readonly book = inject(LoanBookService);
  protected readonly applyUrl = APPLY_START;

  ngOnInit(): void {
    void this.book.loadLoans();
  }
}
