import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../../constants/colors';
import { getEnvBannerLabel } from '../../config/appVariant';

/** Coloured strip naming the environment in dev (orange) and test (red) builds; nothing in Production. */
export default function EnvBanner() {
  const insets = useSafeAreaInsets();
  const label = getEnvBannerLabel();
  if (!label) return null;
  const dataName = label === 'TEST' ? 'test' : 'dev';

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={`${label} environment. This app connects to ${dataName} data.`}
      style={[
        styles.banner,
        { paddingTop: insets.top, backgroundColor: label === 'TEST' ? COLORS.danger : COLORS.warning },
      ]}
    >
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    alignItems: 'center',
    paddingBottom: 6,
    paddingHorizontal: 12,
  },
  label: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1,
  },
});
