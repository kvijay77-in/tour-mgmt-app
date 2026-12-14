/** The fields of a bank CSV format, with a test of the reference patterns. */

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  BANK_COLUMN_LABELS,
  BANK_COLUMNS,
  BankFormatDraft,
  BankFormatErrors,
  extractReferences,
  MAX_PATTERN_LENGTH,
  SettlementPatternDraft,
} from '../../utils/bankFormat';
import FilterChips from './FilterChips';
import LabelledInput from './LabelledInput';
import { reconciliationStyles as shared } from './reconciliationStyles';

interface Props {
  draft: BankFormatDraft;
  errors: BankFormatErrors;
  isNew: boolean;
  onChange: (draft: BankFormatDraft) => void;
}

export default function BankFormatForm({ draft, errors, isNew, onChange }: Props) {
  const [sample, setSample] = useState('');
  const edit = (change: Partial<BankFormatDraft>) => onChange({ ...draft, ...change });
  const editPattern = (index: number, change: Partial<SettlementPatternDraft>) => edit({
    settlementPatterns: draft.settlementPatterns.map((entry, i) => (i === index ? { ...entry, ...change } : entry)),
  });
  const references = extractReferences(sample, draft);

  return (
    <>
      <View style={shared.panel}>
        <Text style={shared.title}>File</Text>
        <View style={styles.fields}>
          {isNew ? (
            <LabelledInput
              autoCapitalize="characters"
              error={errors.formatId}
              label="Format ID"
              maxLength={40}
              onChangeText={(formatId) => edit({ formatId: formatId.toUpperCase() })}
              value={draft.formatId}
            />
          ) : null}
          <LabelledInput
            error={errors.headerRowIndex}
            keyboardType="number-pad"
            label="Lines before the header row"
            maxLength={3}
            onChangeText={(headerRowIndex) => edit({ headerRowIndex })}
            value={draft.headerRowIndex}
          />
          <LabelledInput
            error={errors.delimiter}
            label="Delimiter"
            maxLength={2}
            onChangeText={(delimiter) => edit({ delimiter })}
            value={draft.delimiter}
          />
          <LabelledInput
            error={errors.dateFormats}
            label="Date formats, e.g. DD/MM/YYYY"
            onChangeText={(dateFormats) => edit({ dateFormats })}
            value={draft.dateFormats}
          />
        </View>
        <FilterChips
          includeAll={false}
          label="Decimal separator"
          onChange={(value) => edit({ decimalSeparator: value || '.' })}
          options={[{ value: '.', label: 'Point (1,234.50)' }, { value: ',', label: 'Comma (1.234,50)' }]}
          value={draft.decimalSeparator}
        />
      </View>

      <View style={shared.panel}>
        <Text style={shared.title}>Header names</Text>
        <Text style={shared.muted}>As written in the bank’s file; case is ignored.</Text>
        <View style={styles.fields}>
          {BANK_COLUMNS.map((column) => (
            <LabelledInput
              error={errors[column]}
              key={column}
              label={BANK_COLUMN_LABELS[column]}
              maxLength={100}
              onChangeText={(name) => edit({ headers: { ...draft.headers, [column]: name } })}
              value={draft.headers[column]}
            />
          ))}
        </View>
      </View>

      <View style={shared.panel}>
        <Text style={shared.title}>Reference patterns</Text>
        <Text style={shared.muted}>
          Regular expressions that find references in a description. The first group is the reference, otherwise the whole match.
        </Text>
        <LabelledInput
          error={errors.utrPattern}
          label="UTR pattern"
          maxLength={MAX_PATTERN_LENGTH}
          onChangeText={(utrPattern) => edit({ utrPattern })}
          value={draft.utrPattern}
        />
        {draft.settlementPatterns.map((entry, index) => (
          <View key={index} style={styles.fields}>
            <LabelledInput
              label="Provider"
              maxLength={30}
              onChangeText={(provider) => editPattern(index, { provider })}
              value={entry.provider}
            />
            <LabelledInput
              label="Settlement ID pattern"
              maxLength={MAX_PATTERN_LENGTH}
              onChangeText={(pattern) => editPattern(index, { pattern })}
              value={entry.pattern}
            />
            <TouchableOpacity
              accessibilityLabel={`Remove the pattern of ${entry.provider || 'the provider'}`}
              accessibilityRole="button"
              onPress={() => edit({ settlementPatterns: draft.settlementPatterns.filter((_, i) => i !== index) })}
              style={[shared.secondaryButton, styles.inline]}
            >
              <Text style={shared.secondaryText}>Remove</Text>
            </TouchableOpacity>
          </View>
        ))}
        {errors.settlementPatterns ? <Text style={shared.errorText}>{errors.settlementPatterns}</Text> : null}
        <View style={shared.row}>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => edit({ settlementPatterns: [...draft.settlementPatterns, { provider: '', pattern: '' }] })}
            style={shared.secondaryButton}
          >
            <Text style={shared.secondaryText}>Add settlement ID pattern</Text>
          </TouchableOpacity>
        </View>
        <LabelledInput
          label="Test with a sample description"
          onChangeText={setSample}
          placeholder="Paste a description from the statement"
          value={sample}
        />
        {sample ? (
          <Text accessibilityLiveRegion="polite" style={shared.value}>
            {references.length > 0 ? `Extracts: ${references.join(', ')}` : 'Extracts nothing.'}
          </Text>
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  fields: { alignItems: 'flex-start', flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  inline: { alignSelf: 'flex-end' },
});
