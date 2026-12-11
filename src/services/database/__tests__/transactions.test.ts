/**
 * Stores share one SQLite connection, so every transaction has to go through
 * withWriteTransaction: two overlapping BEGINs fail.
 */
import { describe, expect, it, jest } from '@jest/globals';

jest.mock('expo-sqlite', () => {
  let inTransaction = false;
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  const db = {
    async execAsync(sql: string) {
      await tick();
      if (sql.startsWith('BEGIN')) {
        if (inTransaction) throw new Error('cannot start a transaction within a transaction');
        inTransaction = true;
      } else if (sql.startsWith('COMMIT') || sql.startsWith('ROLLBACK')) {
        if (!inTransaction) throw new Error('no transaction is active');
        inTransaction = false;
      }
    },
    async runAsync() {
      await tick();
      return { changes: 0 };
    },
    async prepareAsync() {
      return { executeAsync: tick, finalizeAsync: tick };
    },
    /** Same shape as expo-sqlite: a failed BEGIN also reaches ROLLBACK. */
    async withTransactionAsync(task: () => Promise<void>) {
      try {
        await db.execAsync('BEGIN');
        await task();
        await db.execAsync('COMMIT');
      } catch (error) {
        await db.execAsync('ROLLBACK');
        throw error;
      }
    },
    async getFirstAsync() {
      return { user_version: Number.MAX_SAFE_INTEGER };
    },
  };
  return { openDatabaseAsync: async () => db };
});

import { replaceEvents, replaceOccurrences, replaceRiderBaggageStatuses } from '../eventStore';
import { replaceStaysForDate } from '../hotelStayStore';
import { replaceAppUserNames, replaceRiderNames } from '../nameDirectoryStore';
import { replaceRiderPersonalCodes } from '../riderPersonalCodeStore';

describe('concurrent bulk writes', () => {
  it('never overlap transactions', async () => {
    const writes = [
      replaceEvents([]),
      replaceAppUserNames([{ sub: 's1', name: 'A' }]),
      replaceOccurrences([]),
      replaceRiderNames('T1', [{ riderId: 'R1', name: 'A' }]),
      replaceStaysForDate('2026-12-11', []),
      replaceRiderPersonalCodes('T1', []),
      replaceRiderBaggageStatuses([]),
    ];
    const failures = (await Promise.allSettled(writes))
      .flatMap((result) => (result.status === 'rejected' ? [String(result.reason)] : []));
    expect(failures).toEqual([]);
  });
});
