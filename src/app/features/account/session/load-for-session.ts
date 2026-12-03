import type { WritableSignal } from '@angular/core';
import type { SessionService } from './session.service';

export type LoadState = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Loads one piece of the signed-in customer's data into a shared cache. The answer is kept only if the same customer is still
 * signed in when it arrives: a request that was in flight when they signed out (or someone else signed in) is thrown away, so the
 * next customer on the same device can never see it.
 */
export async function loadForSession<T>(
  session: SessionService,
  state: WritableSignal<LoadState>,
  target: WritableSignal<T>,
  fetch: () => Promise<T>,
  force: boolean,
): Promise<void> {
  if (!force && (state() === 'loading' || state() === 'ready')) return;
  const generation = session.generation();
  state.set('loading');
  try {
    const value = await fetch();
    if (session.generation() !== generation) return;
    target.set(value);
    state.set('ready');
  } catch {
    if (session.generation() === generation) state.set('error');
  }
}
