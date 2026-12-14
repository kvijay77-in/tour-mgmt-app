/** The end of a paged payments list: a spinner or "Load more". */

import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS } from '../../constants/colors';

interface Props {
  isLoading: boolean;
  nextToken: string | null;
  onLoadMore: (nextToken: string) => void;
}

export default function ListFooter({ isLoading, nextToken, onLoadMore }: Props) {
  return (
    <View style={styles.footer}>
      {isLoading ? <ActivityIndicator color={COLORS.primary} /> : null}
      {!isLoading && nextToken ? (
        <TouchableOpacity accessibilityRole="button" onPress={() => onLoadMore(nextToken)} style={styles.button}>
          <Text style={styles.text}>Load more</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { alignItems: 'center', paddingVertical: 12 },
  button: {
    alignItems: 'center',
    borderColor: COLORS.primary,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 16,
  },
  text: { color: COLORS.primary, fontWeight: '700' },
});
