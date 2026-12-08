import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { loadTourPreference, saveTourPreference } from '../tourPreferenceService';
import { toStorageKeyPart } from '../deviceKeyValueStore';

const mockStore = new Map<string, string>();

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockStore.delete(key);
  }),
}));

describe('tourPreferenceService', () => {
  beforeEach(() => mockStore.clear());

  it('defaults to asking every time', async () => {
    await expect(loadTourPreference('alice')).resolves.toEqual({ mode: 'ASK', tourId: null });
  });

  it('remembers the preference per username', async () => {
    await saveTourPreference('alice', { mode: 'DEFAULT', tourId: 'TOT-2026' });
    await saveTourPreference('bob', { mode: 'LAST', tourId: 'TOK-2026' });

    await expect(loadTourPreference('alice')).resolves.toEqual({ mode: 'DEFAULT', tourId: 'TOT-2026' });
    await expect(loadTourPreference('bob')).resolves.toEqual({ mode: 'LAST', tourId: 'TOK-2026' });
  });

  it('clears the stored preference when set back to ASK', async () => {
    await saveTourPreference('alice', { mode: 'DEFAULT', tourId: 'TOT-2026' });
    await saveTourPreference('alice', { mode: 'ASK', tourId: null });

    expect(mockStore.size).toBe(0);
    await expect(loadTourPreference('alice')).resolves.toEqual({ mode: 'ASK', tourId: null });
  });

  it('ignores corrupt stored values', async () => {
    mockStore.set(`tour_pref.${toStorageKeyPart('alice')}`, '{"mode":"DEFAULT"}');
    await expect(loadTourPreference('alice')).resolves.toEqual({ mode: 'ASK', tourId: null });
  });

  it('builds SecureStore-safe keys that never collide', () => {
    expect(toStorageKeyPart('alice@example.com')).toBe('alice_40example.com');
    expect(toStorageKeyPart('a_b')).not.toBe(toStorageKeyPart('a b'));
    expect(toStorageKeyPart('a_b')).toMatch(/^[A-Za-z0-9._-]+$/);
  });
});
