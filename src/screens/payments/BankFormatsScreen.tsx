/**
 * Bank CSV formats (RECONCILE_PAYMENTS): list, add and edit. Saving creates or
 * replaces a whole format. Online-only.
 * See docs/design/payments.md § Reconciliation.
 */

import React, { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ConfirmDialog from '../../components/artifacts/ConfirmDialog';
import ScreenHeader, { HeaderTextButton } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';
import BankFormatForm from '../../components/payments/BankFormatForm';
import { reconciliationStyles as shared } from '../../components/payments/reconciliationStyles';
import { COLORS } from '../../constants/colors';
import { useOffline } from '../../context/OfflineContext';
import { useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import { listBankFormats, saveBankFormat } from '../../services/api/paymentsApi';
import type { BankFormat } from '../../types/payments';
import {
  BankFormatDraft,
  BankFormatErrors,
  buildBankFormat,
  draftFromFormat,
  newFormatDraft,
  validateBankFormat,
} from '../../utils/bankFormat';
import { logger } from '../../utils/logger';

const TAG = 'BankFormatsScreen';
const DEFAULT_FORMAT_ID = 'DEFAULT';

interface Editing {
  draft: BankFormatDraft;
  isNew: boolean;
}

export default function BankFormatsScreen({ onBack }: { onBack: () => void }) {
  const { isOffline } = useOffline();
  const [formats, setFormats] = useState<BankFormat[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [errors, setErrors] = useState<BankFormatErrors>({});
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; message: string } | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useRefreshPaymentsConfigOnFocus();

  const load = useCallback(async () => {
    if (isOffline) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setLoadError(null);
    try {
      const outcome = await listBankFormats();
      if (outcome.kind === 'error') setLoadError(outcome.error.message);
      else setFormats(outcome.data.formats);
    } catch (error) {
      logger.error(TAG, 'Loading bank formats failed', error);
      setLoadError(describeUnexpectedEventError(error));
    } finally {
      setIsLoading(false);
    }
  }, [isOffline]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const open = (next: Editing) => {
    setEditing(next);
    setErrors({});
    setNotice(null);
  };

  const review = () => {
    if (!editing) return;
    const found = validateBankFormat(editing.draft, editing.isNew ? formats.map((format) => format.formatId) : []);
    setErrors(found);
    if (Object.keys(found).length === 0) setIsConfirming(true);
    else setNotice({ kind: 'error', message: 'Correct the marked fields.' });
  };

  const save = async () => {
    if (!editing) return;
    const { formatId, body } = buildBankFormat(editing.draft);
    setIsSaving(true);
    setNotice(null);
    try {
      const outcome = await saveBankFormat(formatId, body);
      if (outcome.kind === 'error') {
        setNotice({ kind: 'error', message: outcome.error.message });
      } else {
        setEditing(null);
        setNotice({ kind: 'info', message: `Format ${formatId} saved.` });
        void load();
      }
    } catch (error) {
      logger.error(TAG, 'Saving a bank format failed', error);
      setNotice({ kind: 'error', message: describeUnexpectedEventError(error) });
    } finally {
      setIsSaving(false);
      setIsConfirming(false);
    }
  };

  const title = editing ? (editing.isNew ? 'New bank format' : `Format ${editing.draft.formatId}`) : 'Bank formats';

  return (
    <View style={shared.container}>
      <ScreenHeader
        title={title}
        // From the form, back returns to the list.
        onBack={editing ? () => { setEditing(null); setNotice(null); } : onBack}
        right={editing
          ? <HeaderTextButton busy={isSaving} disabled={isOffline} label="Save" onPress={review} />
          : (
            <HeaderTextButton
              disabled={isOffline || isLoading || Boolean(loadError)}
              label="New"
              onPress={() => open({
                draft: newFormatDraft(formats.find((format) => format.formatId === DEFAULT_FORMAT_ID)),
                isNew: true,
              })}
            />
          )}
      />
      <ScrollView contentContainerStyle={shared.content} keyboardShouldPersistTaps="handled">
        {isOffline ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
        {notice ? <StatusBanner kind={notice.kind} message={notice.message} onDismiss={() => setNotice(null)} /> : null}
        {editing ? (
          <BankFormatForm
            draft={editing.draft}
            errors={errors}
            isNew={editing.isNew}
            onChange={(draft) => setEditing({ ...editing, draft })}
          />
        ) : (
          <>
            {loadError ? (
              <StatusBanner kind="error" message={loadError} primaryAction={{ label: 'Retry', onPress: () => void load() }} />
            ) : null}
            {isLoading ? <ActivityIndicator color={COLORS.primary} /> : null}
            {formats.map((format) => (
              <TouchableOpacity
                accessibilityLabel={`Edit format ${format.formatId}`}
                accessibilityRole="button"
                key={format.formatId}
                onPress={() => open({ draft: draftFromFormat(format), isNew: false })}
                style={shared.panel}
              >
                <Text style={shared.title}>{format.formatId}</Text>
                <Text style={shared.muted}>
                  {Object.values(format.headers).join(', ')} · {format.dateFormats.join(' or ')}
                </Text>
                <Text style={shared.muted}>{format.edited ? 'Edited' : 'Provided default'}</Text>
              </TouchableOpacity>
            ))}
          </>
        )}
      </ScrollView>

      <ConfirmDialog
        visible={isConfirming}
        title="Save this format?"
        message={editing
          ? `Statements uploaded as ${editing.draft.formatId} will be read this way. Earlier uploads are not changed.`
          : ''}
        confirmLabel="Save"
        cancelLabel="Back"
        confirmTone="primary"
        isSubmitting={isSaving}
        onConfirm={() => void save()}
        onCancel={() => setIsConfirming(false)}
      />
    </View>
  );
}
