import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ACCOUNT_API, type Customer } from '../data-access/account-api';
import { ACCOUNT } from '../account-routes';

/**
 * Who is signed in, for the screens to show. This is only a mirror for the interface: the server decides, through the
 * httpOnly session cookie, and refuses any call that is not signed in. Nothing sensitive (BVN, codes) is kept here.
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly api = inject(ACCOUNT_API);
  private readonly _customer = signal<Customer | null>(null);
  readonly customer = this._customer.asReadonly();
  readonly signedIn = computed(() => this._customer() !== null);

  private readonly _generation = signal(0);
  /**
   * Goes up every time the signed-in customer changes (sign-in, sign-out). Data a request started under an older generation
   * belongs to someone else and must be thrown away: see `loadForSession`.
   */
  readonly generation = this._generation.asReadonly();
  private readonly customerChanged: (() => void)[] = [];
  private readonly router = inject(Router);

  constructor() {
    // The server ended the session: sign out here too (clearing every cache), and take an account screen back to sign-in.
    const subscription = this.api.sessionEnded.subscribe(() => {
      if (!this.signedIn()) return;
      this.changeCustomer(null);
      if (this.router.url.startsWith(ACCOUNT.root)) void this.router.navigateByUrl(ACCOUNT.signIn);
    });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }

  /**
   * Runs `clear` at the moment the customer changes, before any screen can read the old customer's data. (An `effect` would run
   * later, leaving a gap; it also cannot stop a request already in flight, which `generation` handles.)
   */
  onCustomerChange(clear: () => void): void {
    this.customerChanged.push(clear);
  }

  private changeCustomer(customer: Customer | null): void {
    this._generation.update((g) => g + 1);
    this._customer.set(customer);
    for (const clear of this.customerChanged) clear();
  }

  private restoring: Promise<void> | null = null;

  /**
   * Asks the server who is signed in, once per visit, the first time an account screen opens (so a reload keeps the visit).
   * The application screens never call it.
   */
  ready(): Promise<void> {
    this.restoring ??= this.restore();
    return this.restoring;
  }

  private async restore(): Promise<void> {
    try {
      const customer = await this.api.session();
      // A sign-in that finished while the question was out wins over the older answer.
      if (!this._customer() && customer) this.changeCustomer(customer);
    } catch {
      /* not signed in */
    }
  }

  start(customer: Customer): void {
    this.restoring ??= Promise.resolve();
    this.changeCustomer(customer);
  }

  async signOut(): Promise<void> {
    this.changeCustomer(null);
    try {
      await this.api.signOut();
    } catch {
      /* the cookie is short-lived anyway; the screen is already signed out */
    }
  }
}
