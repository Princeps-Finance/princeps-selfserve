import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { formatDay, formatNaira } from '../format';
import { TPipe } from '../../../core/i18n/t.pipe';
import { LoanBookService } from '../loans/loan-book.service';
import { SvgIconComponent } from '../ui/svg-icon.component';

interface Hit {
  key: string;
  loanId: string;
  kind: 'loan' | 'payment';
  title: string;
  meta: string;
}

const norm = (s: string): string => s.toLowerCase().replace(/[\s-]/g, '');
const digitsOf = (s: string): string => s.replace(/[₦,\s.]/g, '');

/**
 * Search across the customer's own loans and payments: by loan product name, loan or repayment reference, or an amount.
 * It looks only at what is already loaded for the signed-in customer, so nothing is sent anywhere while typing.
 */
@Component({
  selector: 'app-search',
  imports: [TPipe, SvgIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="box" [class.is-open]="showList()" [attr.data-opens]="opens()">
      <app-svg-icon name="search" [size]="20" class="glass" />
      <input
        #input
        class="input"
        type="search"
        role="combobox"
        autocomplete="off"
        enterkeyhint="search"
        [attr.aria-expanded]="showList()"
        aria-controls="search-list"
        [attr.aria-activedescendant]="active() >= 0 ? 'hit-' + active() : null"
        [attr.aria-label]="'account.search.label' | t"
        [placeholder]="'account.search.placeholder' | t"
        [value]="query()"
        (input)="onInput($event)"
        (focus)="onFocus()"
        (blur)="onBlur()"
        (keydown)="onKey($event)"
      />
      <button
        type="button"
        class="go"
        [attr.aria-label]="'account.search.label' | t"
        (mousedown)="$event.preventDefault()"
        (click)="submit()"
      >
        <app-svg-icon name="arrow" [size]="18" />
      </button>
    </div>
    @if (showList()) {
      <ul
        id="search-list"
        class="list"
        [attr.data-opens]="opens()"
        role="listbox"
        [attr.aria-label]="'account.search.label' | t"
      >
        @for (h of hits(); track h.key; let i = $index) {
          <li
            role="option"
            [id]="'hit-' + i"
            class="hit"
            [class.is-active]="i === active()"
            [attr.aria-selected]="i === active()"
            (mousedown)="$event.preventDefault()"
            (click)="go(h)"
          >
            <span class="hit-title">{{ h.title }}</span>
            <span class="hit-meta">{{ h.meta }}</span>
          </li>
        } @empty {
          <li class="none" role="status">{{ 'account.search.none' | t }}</li>
        }
      </ul>
    }
  `,
  styles: [
    `
      :host {
        display: block;
        position: relative;
        width: 100%;
      }
      .box {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        height: 52px;
        padding: 0 var(--space-4);
        border-radius: var(--radius-pill);
        background: var(--surface-0);
        border: 1px solid var(--hairline);
        box-shadow: var(--shadow-1);
        color: var(--ink-soft);
      }
      .box:focus-within {
        border-color: var(--input-border-focus);
        box-shadow: var(--input-shadow-focus);
      }
      .go {
        flex: none;
        width: 36px;
        height: 36px;
        margin-right: -8px;
        display: grid;
        place-items: center;
        border: 0;
        border-radius: 50%;
        background: var(--surface-2);
        color: var(--ink);
        cursor: pointer;
      }
      .go:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
      }
      .list[data-opens='up'] {
        top: auto;
        bottom: calc(100% + 8px);
      }
      .input {
        flex: 1;
        min-width: 0;
        border: 0;
        background: transparent;
        color: var(--ink);
        font: inherit;
        font-size: 16px;
        outline: none;
      }
      .input::placeholder {
        color: var(--ink-muted);
      }
      .input::-webkit-search-cancel-button {
        appearance: none;
      }
      .list {
        position: absolute;
        top: calc(100% + 8px);
        left: 0;
        right: 0;
        z-index: 50;
        margin: 0;
        padding: var(--space-2);
        list-style: none;
        max-height: 60dvh;
        overflow: auto;
        background: var(--surface-0);
        border: 1px solid var(--hairline-strong);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-3);
      }
      .hit {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: var(--space-3);
        border-radius: var(--radius-md);
        cursor: pointer;
      }
      .hit.is-active {
        background: var(--surface-2);
      }
      @media (hover: hover) and (pointer: fine) {
        .hit:hover {
          background: var(--surface-2);
        }
      }
      .hit-title {
        font-weight: 600;
      }
      .hit-meta {
        font-size: var(--fs-sm);
        color: var(--ink-soft);
      }
      .none {
        padding: var(--space-4);
        color: var(--ink-soft);
      }
    `,
  ],
})
export class SearchComponent {
  private readonly book = inject(LoanBookService);
  private readonly router = inject(Router);
  /** Opens the results as soon as the page shows (the phone's search page). */
  readonly autofocus = input(false);
  /** 'up' opens the results above the box (for a box at the bottom of the screen). */
  readonly opens = input<'down' | 'up'>('down');
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('input');

  protected readonly query = signal('');
  private readonly focused = signal(false);
  protected readonly active = signal(-1);

  protected readonly hits = computed<Hit[]>(() => {
    const raw = this.query().trim();
    if (!raw) return [];
    const q = norm(raw);
    const digits = digitsOf(raw);
    const numeric = /^\d+$/.test(digits) && digits.length > 0;
    const names = new Map(this.book.loans().map((l) => [l.id, l.productName]));
    const out: Hit[] = [];
    for (const l of this.book.loans()) {
      const amounts = [l.principal, l.outstanding, l.monthlyRepayment].map(String);
      const byAmount = numeric && amounts.some((a) => a.startsWith(digits) || a === digits);
      if (
        norm(l.productName).includes(q) ||
        norm(l.reference).includes(q) ||
        norm(l.kind).includes(q) ||
        byAmount
      ) {
        out.push({
          key: 'l-' + l.id,
          loanId: l.id,
          kind: 'loan',
          title: l.productName,
          meta: `${l.reference} · ${formatNaira(l.outstanding)} · ${l.status}`,
        });
      }
    }
    for (const p of this.book.payments()) {
      if (
        norm(p.reference).includes(q) ||
        (numeric && (String(p.amount).startsWith(digits) || String(p.amount) === digits)) ||
        norm(names.get(p.loanId) ?? '').includes(q)
      ) {
        out.push({
          key: 'p-' + p.id,
          loanId: p.loanId,
          kind: 'payment',
          title: `${formatNaira(p.amount)} · ${p.reference}`,
          meta: `${names.get(p.loanId) ?? ''} · ${formatDay(p.date)}`,
        });
      }
    }
    return out.slice(0, 8);
  });
  protected readonly showList = computed(() => this.focused() && this.query().trim().length > 0);

  ngAfterViewInit(): void {
    if (this.autofocus()) this.field().nativeElement.focus();
  }

  protected onFocus(): void {
    this.focused.set(true);
    // Search covers what is loaded: make sure the loans and payments are.
    void this.book.loadLoans();
    void this.book.loadPayments();
  }

  protected onBlur(): void {
    this.focused.set(false);
  }

  protected onInput(evt: Event): void {
    this.query.set((evt.target as HTMLInputElement).value);
    this.active.set(-1);
  }

  protected onKey(evt: KeyboardEvent): void {
    const n = this.hits().length;
    if (evt.key === 'ArrowDown' && n) {
      evt.preventDefault();
      this.active.update((i) => (i + 1) % n);
    } else if (evt.key === 'ArrowUp' && n) {
      evt.preventDefault();
      this.active.update((i) => (i - 1 + n) % n);
    } else if (evt.key === 'Enter') {
      const hit = this.hits()[this.active() >= 0 ? this.active() : 0];
      if (hit) {
        evt.preventDefault();
        this.go(hit);
      }
    } else if (evt.key === 'Escape') {
      this.query.set('');
      this.field().nativeElement.blur();
    }
  }

  /** The arrow: open the first (or the highlighted) result. */
  protected submit(): void {
    const hit = this.hits()[this.active() >= 0 ? this.active() : 0];
    if (hit) this.go(hit);
    else this.field().nativeElement.focus();
  }

  protected go(h: Hit): void {
    this.query.set('');
    this.field().nativeElement.blur();
    void this.router.navigate(['/account/loans', h.loanId]);
  }
}
