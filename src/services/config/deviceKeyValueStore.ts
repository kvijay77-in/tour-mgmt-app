/**
 * Small device-level key/value store: expo-secure-store on mobile,
 * localStorage on web (expo-secure-store has no web implementation).
 *
 * Only for small, non-secret settings. SecureStore keys may contain only
 * alphanumerics, ".", "-" and "_": build keys with toStorageKeyPart().
 */

import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const isWeb = Platform.OS === 'web';

export async function deviceGetItem(key: string): Promise<string | null> {
  if (isWeb) {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

export async function deviceSetItem(key: string, value: string): Promise<void> {
  if (isWeb) {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

export async function deviceDeleteItem(key: string): Promise<void> {
  if (isWeb) {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

/**
 * Encode free text (e.g. a username) as a SecureStore-safe key part.
 * Allowed characters pass through; anything else becomes `_xx` (hex code),
 * so distinct inputs never collide.
 */
export function toStorageKeyPart(value: string): string {
  return Array.from(value)
    .map((char) => (/[A-Za-z0-9.-]/.test(char) ? char : `_${char.codePointAt(0)!.toString(16)}`))
    .join('');
}
