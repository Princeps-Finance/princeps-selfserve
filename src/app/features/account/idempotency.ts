/**
 * The key that makes a money action safe to repeat. The same attempt (same loan, amount and source) keeps the same key, so a
 * double tap or a retry after a dropped connection is answered with the first result and never charges twice. Anything that
 * changes what is being paid, or a settled failure, starts a new key.
 */
export class AttemptKey {
  private key = '';
  private fingerprint = '';

  /** The key for this exact payment; a different payment gets a fresh one. */
  for(fingerprint: string): string {
    if (!this.key || fingerprint !== this.fingerprint) {
      this.key = crypto.randomUUID();
      this.fingerprint = fingerprint;
    }
    return this.key;
  }

  /** Forget the key (the attempt ended for good, or the dialog was reopened). */
  reset(): void {
    this.key = '';
    this.fingerprint = '';
  }
}
