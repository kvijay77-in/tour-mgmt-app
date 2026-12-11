/**
 * Page header sizing, shared by every screen so headers stay the same height
 * and leave as much room as possible for the content.
 */

import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Space above the header content when there is no status bar to clear. */
const HEADER_MIN_TOP = 10;
export const HEADER_PADDING_BOTTOM = 10;
export const HEADER_TITLE_SIZE = 20;

/**
 * Top padding for a page header. In Test builds TestBanner sits above every
 * screen and already clears the status bar, so it is not added a second time.
 */
export function useHeaderTopPadding(): number {
  const { top } = useSafeAreaInsets();
  if (Constants.expoConfig?.extra?.appVariant === 'test') return HEADER_MIN_TOP;
  return Math.max(top, HEADER_MIN_TOP);
}
