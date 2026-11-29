import { StepUpDialogComponent } from '../step-up/step-up-dialog.component';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { TPipe } from '../../../core/i18n/t.pipe';
import { SessionService } from '../session/session.service';
import { BrandLogoComponent } from '../../../shared/components/brand-logo.component';
import { LanguageMenuComponent } from '../../apply/language-menu.component';
import type { NavIconName } from '../ui/nav-icons';
import { SupportPillComponent } from '../ui/support-pill.component';
import { SvgIconComponent } from '../ui/svg-icon.component';
import { ThemeToggleComponent } from '../../../shared/components/theme-toggle.component';
import { PasskeyOfferComponent } from './passkey-offer.component';
import { SearchComponent } from '../search/search.component';

interface NavItem {
  path: string;
  key: string;
  icon: NavIconName;
  exact: boolean;
}

/** The places in the app. The computer's rail shows all of them; the phone's bar shows the first five (the rest are one tap away from Home and the profile). */
const NAV: readonly NavItem[] = [
  { path: '/account', key: 'account.nav.home', icon: 'home', exact: true },
  { path: '/account/loans', key: 'account.nav.loans', icon: 'loans', exact: false },
  { path: '/account/payments', key: 'account.nav.payments', icon: 'payments', exact: false },
  { path: '/account/wallet', key: 'account.nav.wallet', icon: 'wallet', exact: false },
  { path: '/account/calculator', key: 'account.nav.calculator', icon: 'calculator', exact: false },
];
const PROFILE: NavItem = {
  path: '/account/profile',
  key: 'account.nav.profile',
  icon: 'profile',
  exact: false,
};

/**
 * The frame around every signed-in screen.
 * Computer (from 1024px): the Princeps mark top left, a floating rail of places on the left (and a smaller one below with the profile and
 * sign out), a search bar across the top, and the content in a centred column.
 * Phone: a light header with search, language and theme, and a floating glass bar at the bottom with the main places.
 */
@Component({
  selector: 'app-account-shell',
  imports: [
    StepUpDialogComponent,
    PasskeyOfferComponent,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    TPipe,
    BrandLogoComponent,
    LanguageMenuComponent,
    ThemeToggleComponent,
    SearchComponent,
    SvgIconComponent,
    SupportPillComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="frame">
      @if (navigating()) {
        <div class="progress" role="progressbar" aria-label="Loading"></div>
      }
      <a class="mark" routerLink="/account" aria-label="Princeps"
        ><img src="favicon.svg" width="40" height="40" alt=""
      /></a>

      <nav class="rail rail--main" [attr.aria-label]="'account.nav.label' | t">
        @for (n of nav; track n.path) {
          <a
            class="rail-item"
            [routerLink]="n.path"
            routerLinkActive="is-active"
            [routerLinkActiveOptions]="{ exact: n.exact }"
            [attr.aria-label]="n.key | t"
            [attr.data-label]="n.key | t"
          >
            <app-svg-icon [name]="n.icon" [size]="22" />
          </a>
        }
      </nav>
      <div class="rail rail--foot">
        <a
          class="rail-item"
          [routerLink]="profile.path"
          routerLinkActive="is-active"
          [attr.aria-label]="profile.key | t"
          [attr.data-label]="profile.key | t"
        >
          <span class="initial">{{ initial() }}</span>
        </a>
        <button
          type="button"
          class="rail-item"
          [attr.aria-label]="'account.nav.signout' | t"
          [attr.data-label]="'account.nav.signout' | t"
          (click)="signOut()"
        >
          <app-svg-icon name="logout" [size]="22" />
        </button>
      </div>

      <div class="main">
        <header class="top">
          <a class="top-brand" routerLink="/account" aria-label="Princeps"><app-brand-logo /></a>
          <span class="top-spacer"></span>
          <a
            class="top-btn glass-btn"
            routerLink="/account/search"
            [attr.aria-label]="'account.search.label' | t"
            ><app-svg-icon name="search" [size]="20"
          /></a>
          <app-language-menu />
          <app-theme-toggle />
        </header>
        <main class="content"><router-outlet /></main>
      </div>

      <div class="fade" aria-hidden="true"></div>
      <nav class="bar" [attr.aria-label]="'account.nav.label' | t">
        @for (n of barItems; track n.path) {
          <a
            class="bar-item"
            [routerLink]="n.path"
            routerLinkActive="is-active"
            [routerLinkActiveOptions]="{ exact: n.exact }"
            [attr.aria-label]="n.key | t"
          >
            <app-svg-icon [name]="n.icon" [size]="22" />
            <span class="bar-label">{{ n.key | t }}</span>
          </a>
        }
      </nav>

      <div class="dock"><app-search opens="up" /></div>

      <app-support-pill />
      <app-passkey-offer />
      <app-step-up-dialog />
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        min-height: calc(100dvh - var(--demo-h, 0px));
        background: var(--canvas);
        color: var(--ink);
      }
      .frame {
        min-height: calc(100dvh - var(--demo-h, 0px));
        display: flex;
        flex-direction: column;
      }
      .mark,
      .rail {
        display: none;
      }
      .main {
        flex: 1;
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .top {
        position: sticky;
        top: var(--demo-h, 0px);
        z-index: 25;
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: var(--space-3) var(--space-4);
      }
      /* Progressive blur under the header: two layers, the nearer one stronger, each fading out with a mask. */
      .top::before,
      .top::after {
        content: '';
        position: absolute;
        left: 0;
        right: 0;
        top: 0;
        pointer-events: none;
        z-index: -1;
      }
      .top::before {
        bottom: -28px;
        background: linear-gradient(to bottom, var(--canvas) 30%, transparent);
        -webkit-mask-image: linear-gradient(to bottom, #000 40%, transparent);
        mask-image: linear-gradient(to bottom, #000 40%, transparent);
      }
      @supports ((-webkit-backdrop-filter: blur(1px)) or (backdrop-filter: blur(1px))) {
        .top::before {
          -webkit-backdrop-filter: blur(5px);
          backdrop-filter: blur(5px);
          background: linear-gradient(
            to bottom,
            color-mix(in srgb, var(--canvas) 55%, transparent) 30%,
            transparent
          );
        }
        .top::after {
          bottom: -12px;
          -webkit-backdrop-filter: blur(2px);
          backdrop-filter: blur(2px);
          -webkit-mask-image: linear-gradient(to bottom, #000 30%, transparent);
          mask-image: linear-gradient(to bottom, #000 30%, transparent);
        }
      }
      .top-brand {
        display: block;
        height: 30px;
      }
      .dock {
        display: none;
      }
      .top-spacer {
        flex: 1;
      }
      .top-btn {
        text-decoration: none;
        outline: none;
        -webkit-tap-highlight-color: transparent;
      }
      .top-btn:focus {
        outline: none;
      }
      .top-btn:focus-visible {
        box-shadow: var(--focus-ring);
      }
      .content {
        flex: 1;
        width: 100%;
        max-width: 640px;
        margin: 0 auto;
        padding: var(--space-2) var(--space-4) calc(104px + env(safe-area-inset-bottom));
        box-sizing: border-box;
      }

      /* Phone: the floating glass bar. Placed with auto margins, not a transform, so it never jumps when touched or hovered. */
      .bar {
        position: fixed;
        left: 0;
        right: 0;
        margin-inline: auto;
        width: max-content;
        max-width: calc(100vw - 24px);
        z-index: 30;
        bottom: calc(var(--space-4) + env(safe-area-inset-bottom));
        display: flex;
        align-items: center;
        gap: 2px;
        padding: var(--space-1);
        border-radius: var(--radius-pill);
        border: 1px solid var(--glass-edge);
        background: var(--glass-solid);
        box-shadow:
          inset 0 1px 0 var(--glass-shine),
          var(--glass-drop);
      }
      @supports ((-webkit-backdrop-filter: blur(1px)) or (backdrop-filter: blur(1px))) {
        @media (prefers-reduced-transparency: no-preference) {
          .bar {
            background: var(--glass-btn-bg);
            -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(180%);
            backdrop-filter: blur(var(--glass-blur)) saturate(180%);
          }
        }
      }
      /* A blur across the whole width at the bottom, so content fades out under the bar instead of only behind it. */
      .fade {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        height: calc(90px + env(safe-area-inset-bottom));
        z-index: 29;
        pointer-events: none;
        background: linear-gradient(
          to top,
          color-mix(in srgb, var(--canvas) 40%, transparent) 10%,
          transparent
        );
      }
      @supports ((-webkit-backdrop-filter: blur(1px)) or (backdrop-filter: blur(1px))) {
        .fade {
          -webkit-backdrop-filter: blur(3px);
          backdrop-filter: blur(3px);
          -webkit-mask-image: linear-gradient(to top, #000 45%, transparent);
          mask-image: linear-gradient(to top, #000 45%, transparent);
        }
      }
      .bar-item {
        display: inline-flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        min-width: 58px;
        height: 54px;
        padding: 0 var(--space-1);
        border-radius: var(--radius-pill);
        color: var(--ink-muted);
        text-decoration: none;
        font-size: 11px;
        font-weight: 600;
        transition:
          background 160ms ease,
          transform 120ms ease;
        -webkit-tap-highlight-color: transparent;
      }
      .bar-item:active {
        transform: scale(0.94);
        background: var(--surface-2);
      }
      .bar-item.is-active {
        background: var(--surface-2);
        color: var(--orange-600);
      }
      .bar-label {
        line-height: 1;
      }
      .bar-item:focus-visible {
        outline: 2px solid transparent;
        box-shadow: var(--focus-ring);
      }
      @media (prefers-reduced-motion: reduce) {
        .bar-item {
          transition: none;
        }
      }
      /* A thin line across the top while a screen loads, so a tap never looks ignored. */
      .progress {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        height: 3px;
        z-index: 100;
        background: linear-gradient(90deg, transparent, var(--action-primary), transparent);
        background-size: 40% 100%;
        background-repeat: no-repeat;
        animation: slide 900ms ease-in-out infinite;
      }
      @keyframes slide {
        from {
          background-position: -40% 0;
        }
        to {
          background-position: 140% 0;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .progress {
          animation: none;
          background: var(--action-primary);
        }
      }

      /* Computer: the mark, the floating rails, the search bar, a centred column. */
      @media (min-width: 1024px) {
        .mark {
          display: block;
          position: fixed;
          top: calc(var(--demo-h, 0px) + 20px);
          left: 22px;
          z-index: 20;
          line-height: 0;
        }
        .rail {
          display: flex;
          flex-direction: column;
          gap: var(--space-1);
          position: fixed;
          left: 16px;
          z-index: 20;
          padding: var(--space-2);
          background: var(--surface-0);
          border: 1px solid var(--hairline);
          border-radius: 40px;
          box-shadow: var(--shadow-2);
        }
        .rail--main {
          top: 50%;
          transform: translateY(-50%);
        }
        .rail--foot {
          bottom: 20px;
        }
        .rail-item {
          position: relative;
          display: grid;
          place-items: center;
          width: 48px;
          height: 48px;
          border: 0;
          border-radius: 50%;
          background: none;
          color: var(--ink-muted);
          cursor: pointer;
          text-decoration: none;
          transition:
            background 160ms ease,
            color 160ms ease;
        }
        .rail-item.is-active {
          background: var(--surface-2);
          color: var(--orange-600);
        }
        @media (hover: hover) and (pointer: fine) {
          .rail-item:hover {
            background: var(--surface-2);
            color: var(--ink-soft);
          }
          .rail-item.is-active:hover {
            color: var(--orange-600);
          }
          .rail-item::after {
            content: attr(data-label);
            position: absolute;
            left: calc(100% + 12px);
            top: 50%;
            transform: translateY(-50%);
            background: var(--surface-0);
            color: var(--ink);
            border: 1px solid var(--hairline);
            box-shadow: var(--shadow-2);
            border-radius: var(--radius-pill);
            padding: 10px 18px;
            font-size: var(--fs-md);
            font-weight: 600;
            white-space: nowrap;
            opacity: 0;
            pointer-events: none;
            transition: opacity 120ms ease;
          }
          .rail-item:hover::after,
          .rail-item:focus-visible::after {
            opacity: 1;
          }
        }
        .rail-item:focus-visible {
          outline: 2px solid transparent;
          box-shadow: var(--focus-ring);
        }
        .initial {
          display: grid;
          place-items: center;
          width: 36px;
          height: 36px;
          border-radius: 50%;
          color: #fff;
          font: 600 var(--fs-base) var(--font-display);
          background:
            radial-gradient(120% 140% at 0% 0%, #ff9a5a 0%, transparent 55%),
            radial-gradient(120% 140% at 100% 100%, #7b6cf6 0%, transparent 60%),
            linear-gradient(135deg, #e8590c, #5b4bd6);
        }
        .rail-item.is-active .initial,
        .rail-item:hover .initial {
          color: #fff;
        }

        .top {
          position: static;
          padding: var(--space-5) var(--space-8) 0 104px;
          justify-content: flex-end;
        }
        .top::before,
        .top::after {
          display: none;
        }
        .top-brand,
        .top-btn,
        .bar,
        .fade {
          display: none;
        }
        .top-spacer {
          flex: 1;
        }
        .dock {
          display: block;
          position: fixed;
          left: 50%;
          bottom: 24px;
          transform: translateX(-50%);
          width: min(560px, calc(100vw - 420px));
          z-index: 25;
        }
        .content {
          max-width: 1120px;
          padding: var(--space-4) var(--space-8) 120px 104px;
          margin: 0 auto;
        }
        .main {
          align-items: stretch;
        }
      }
    `,
  ],
})
export class AccountShellComponent {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  protected readonly nav = NAV;
  protected readonly profile = PROFILE;
  /** The phone's bar: home, loans, payments, wallet and the profile. The calculator is reached from Home. */
  protected readonly barItems: readonly NavItem[] = [NAV[0], NAV[1], NAV[2], NAV[3], PROFILE];
  protected readonly navigating = signal(false);
  protected readonly initial = computed(() =>
    (this.session.customer()?.firstName ?? '').charAt(0).toUpperCase(),
  );

  constructor() {
    this.router.events.subscribe((e) => {
      if (e instanceof NavigationStart) this.navigating.set(true);
      else if (
        e instanceof NavigationEnd ||
        e instanceof NavigationCancel ||
        e instanceof NavigationError
      )
        this.navigating.set(false);
    });
  }

  protected async signOut(): Promise<void> {
    await this.session.signOut();
    await this.router.navigateByUrl('/account/sign-in');
  }
}
