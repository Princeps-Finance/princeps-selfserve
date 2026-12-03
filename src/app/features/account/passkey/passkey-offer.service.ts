import { Injectable, inject, signal } from '@angular/core';
import { ACCOUNT_API } from '../data-access/account-api';
import { SessionService } from '../session/session.service';
import { passkeysSupported } from './webauthn';

/**
 * The one-time "sign in faster next time" offer, shown after a customer signs in with a texted code. It is only
 * made when this browser supports passkeys and the customer has none yet; "Not now" just closes it, and it is
 * offered again at the next code sign-in.
 */
@Injectable({ providedIn: 'root' })
export class PasskeyOfferService {
  private readonly api = inject(ACCOUNT_API);
  private readonly session = inject(SessionService);
  private readonly _open = signal(false);
  readonly open = this._open.asReadonly();

  constructor() {
    this.session.onCustomerChange(() => this._open.set(false));
  }

  async arm(): Promise<void> {
    if (!passkeysSupported()) return;
    const generation = this.session.generation();
    try {
      const passkeys = await this.api.listPasskeys();
      // Only for the customer it was asked for: not someone who signed in after they left.
      if (passkeys.length === 0 && this.session.generation() === generation) this._open.set(true);
    } catch {
      /* no offer is better than a wrong one */
    }
  }

  dismiss(): void {
    this._open.set(false);
  }
}
