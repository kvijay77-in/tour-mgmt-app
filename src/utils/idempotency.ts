/**
 * Idempotency keys for payment writes. Create one per confirmed action and pass
 * the same key on every retry of that action, so the backend applies it once.
 */

import * as Crypto from 'expo-crypto';

export function createIdempotencyKey(): string {
  return Crypto.randomUUID();
}
