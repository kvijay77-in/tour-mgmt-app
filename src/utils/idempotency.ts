/**
 * Idempotency keys for payment writes. Create one per confirmed action and pass
 * the same key on every retry of that action, so the backend applies it once.
 */

import * as Crypto from 'expo-crypto';

export function createIdempotencyKey(): string {
  return Crypto.randomUUID();
}

/**
 * The key of a confirmed action: the same body keeps its key, so a retry is
 * applied once; a changed body is a new action and gets a new key.
 */
export function createActionKeys(create: () => string = createIdempotencyKey): (body: unknown) => string {
  let last: { fingerprint: string; key: string } | null = null;
  return (body) => {
    const fingerprint = JSON.stringify(body);
    if (last?.fingerprint !== fingerprint) last = { fingerprint, key: create() };
    return last.key;
  };
}
