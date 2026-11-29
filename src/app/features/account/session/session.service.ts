import { Injectable, computed, inject, signal } from '@angular/core';
import { ACCOUNT_API, type Customer } from '../data-access/account-api';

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
      if (!this._customer()) this._customer.set(customer);
    } catch {
      /* not signed in */
    }
  }

  start(customer: Customer): void {
    this.restoring ??= Promise.resolve();
    this._customer.set(customer);
  }

  async signOut(): Promise<void> {
    this._customer.set(null);
    try {
      await this.api.signOut();
    } catch {
      /* the cookie is short-lived anyway; the screen is already signed out */
    }
  }
}
