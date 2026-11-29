import { Injectable, inject, signal } from '@angular/core';
import { ACCOUNT_API } from '../data-access/account-api';
import { passkeysSupported } from './webauthn';

/**
 * The one-time "sign in faster next time" offer, shown after a customer signs in with a texted code. It is only
 * made when this browser supports passkeys and the customer has none yet; "Not now" just closes it, and it is
 * offered again at the next code sign-in.
 */
@Injectable({ providedIn: 'root' })
export class PasskeyOfferService {
  private readonly api = inject(ACCOUNT_API);
  private readonly _open = signal(false);
  readonly open = this._open.asReadonly();

  async arm(): Promise<void> {
    if (!passkeysSupported()) return;
    try {
      if ((await this.api.listPasskeys()).length === 0) this._open.set(true);
    } catch {
      /* no offer is better than a wrong one */
    }
  }

  dismiss(): void {
    this._open.set(false);
  }
}
