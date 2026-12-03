import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { ACCOUNT } from '../account-routes';
import { SessionService } from './session.service';

/** Account screens need a signed-in customer; everyone else goes to sign in. (The server enforces it too: this is only the screen.) */
export const signedInGuard: CanMatchFn = async () => {
  const session = inject(SessionService);
  const router = inject(Router);
  await session.ready();
  return session.signedIn() ? true : router.parseUrl(ACCOUNT.signIn);
};

/** The sign-in screen is not for someone already signed in. */
export const signedOutGuard: CanMatchFn = async () => {
  const session = inject(SessionService);
  const router = inject(Router);
  await session.ready();
  return session.signedIn() ? router.parseUrl(ACCOUNT.root) : true;
};
