/** Styles the reconciliation screens share. */

import { StyleSheet } from 'react-native';
import { COLORS } from '../../constants/colors';

export const reconciliationStyles = StyleSheet.create({
  container: { backgroundColor: COLORS.background, flex: 1 },
  content: { alignSelf: 'center', maxWidth: 1100, padding: 16, paddingBottom: 32, width: '100%' },
  panel: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 8,
    borderWidth: 1,
    gap: 6,
    marginBottom: 8,
    padding: 12,
  },
  row: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  spread: { alignItems: 'flex-start', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  flex: { flex: 1, minWidth: 0 },
  title: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '700' },
  value: { color: COLORS.textPrimary, fontSize: 14 },
  muted: { color: COLORS.textSecondary, fontSize: 12 },
  empty: { color: COLORS.textSecondary, paddingVertical: 24, textAlign: 'center' },
  button: {
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: 6,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 16,
  },
  buttonText: { color: COLORS.white, fontWeight: '700' },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: COLORS.primary,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 12,
  },
  secondaryText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  input: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 6,
    borderWidth: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
    minHeight: 42,
    paddingHorizontal: 12,
  },
  inputError: { borderColor: COLORS.danger },
  errorText: { color: COLORS.danger, fontSize: 12, marginTop: 4 },
});
