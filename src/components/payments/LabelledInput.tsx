/** A text input with its label and validation message. */

import React from 'react';
import { StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { COLORS } from '../../constants/colors';
import { reconciliationStyles as shared } from './reconciliationStyles';

interface Props extends TextInputProps {
  label: string;
  error?: string;
}

export default function LabelledInput({ label, error, style, ...input }: Props) {
  return (
    <View style={styles.field}>
      <Text style={shared.muted}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={COLORS.textDisabled}
        style={[shared.input, error ? shared.inputError : null, style]}
        {...input}
      />
      {error ? <Text style={shared.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexBasis: 220, flexGrow: 1 },
});
