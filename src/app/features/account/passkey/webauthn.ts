/**
 * Thin helpers over the browser's passkey API (WebAuthn). The server sends the challenge; the browser asks the device
 * (Face ID, fingerprint, screen lock) and gives back a signed answer. The private key never leaves the device, and the app
 * never sees a biometric. Everything is base64url on the wire.
 */
export const passkeysSupported = (): boolean =>
  typeof window !== 'undefined' &&
  'PublicKeyCredential' in window &&
  typeof navigator !== 'undefined' &&
  !!navigator.credentials;

export const toB64Url = (buf: ArrayBuffer): string => {
  let s = '';
  new Uint8Array(buf).forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export const fromB64Url = (s: string): ArrayBuffer => {
  const b64 = s
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(s.length / 4) * 4, '=');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
};

export const randomChallenge = (): string =>
  toB64Url(crypto.getRandomValues(new Uint8Array(32)).buffer);

export interface CreateOptions {
  challenge: string;
  userId: string;
  userName: string;
  displayName: string;
  excludeIds?: string[];
  rpId?: string;
}

export interface CreatedPasskey {
  credentialId: string;
  clientDataJSON: string;
  attestationObject: string;
}

export interface AssertionOptions {
  challenge: string;
  allowIds?: string[];
  rpId?: string;
}

export interface PasskeyAssertion {
  credentialId: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
}

/** Makes a new passkey on this device. Returns null if the customer cancelled or the device said no. */
export async function createPasskey(o: CreateOptions): Promise<CreatedPasskey | null> {
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: fromB64Url(o.challenge),
        rp: { name: 'Princeps', ...(o.rpId ? { id: o.rpId } : {}) },
        user: { id: fromB64Url(o.userId), name: o.userName, displayName: o.displayName },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        excludeCredentials: (o.excludeIds ?? []).map((id) => ({
          type: 'public-key' as const,
          id: fromB64Url(id),
        })),
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    if (!cred) return null;
    const r = cred.response as AuthenticatorAttestationResponse;
    return {
      credentialId: toB64Url(cred.rawId),
      clientDataJSON: toB64Url(r.clientDataJSON),
      attestationObject: toB64Url(r.attestationObject),
    };
  } catch {
    return null;
  }
}

/** Asks the device to confirm it is really the customer (Face ID, fingerprint, screen lock). Returns null if cancelled. */
export async function getPasskeyAssertion(o: AssertionOptions): Promise<PasskeyAssertion | null> {
  try {
    const cred = (await navigator.credentials.get({
      publicKey: {
        challenge: fromB64Url(o.challenge),
        userVerification: 'required',
        timeout: 60_000,
        ...(o.rpId ? { rpId: o.rpId } : {}),
        ...(o.allowIds?.length
          ? {
              allowCredentials: o.allowIds.map((id) => ({
                type: 'public-key' as const,
                id: fromB64Url(id),
              })),
            }
          : {}),
      },
    })) as PublicKeyCredential | null;
    if (!cred) return null;
    const r = cred.response as AuthenticatorAssertionResponse;
    return {
      credentialId: toB64Url(cred.rawId),
      clientDataJSON: toB64Url(r.clientDataJSON),
      authenticatorData: toB64Url(r.authenticatorData),
      signature: toB64Url(r.signature),
    };
  } catch {
    return null;
  }
}

/** What a passkey answer looks like when handed to the server in place of a texted code. */
export const proofFrom = (a: PasskeyAssertion, challengeId = ''): string =>
  `passkey:${challengeId}.${btoa(JSON.stringify(a))}`;

/** A short name for this device, kept with the passkey so the customer can tell them apart in Profile. */
export function deviceName(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android phone';
  if (/Mac/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows PC';
  return 'This device';
}
