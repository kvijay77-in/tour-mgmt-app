/**
 * Bank statement uploads, newest first (RECONCILE_PAYMENTS). Online-only.
 * See docs/design/payments.md § Reconciliation.
 */

import React, { useCallback } from 'react';
import { FlatList, RefreshControl, Text, TouchableOpacity, View } from 'react-native';
import ScreenHeader, { HeaderIconButton, HeaderTextButton } from '../../components/common/ScreenHeader';
import StatusBanner from '../../components/events/StatusBanner';
import ListFooter from '../../components/payments/ListFooter';
import { reconciliationStyles as shared } from '../../components/payments/reconciliationStyles';
import ToneBadge from '../../components/payments/ToneBadge';
import { usePagedList } from '../../components/payments/usePagedList';
import { useNameDirectory } from '../../context/NameDirectoryContext';
import { useOffline } from '../../context/OfflineContext';
import { useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';
import { listBankUploads } from '../../services/api/paymentsApi';
import type { BankUpload } from '../../types/payments';
import { formatDateTime } from '../../utils/paymentPresentation';
import { UPLOAD_STATUS_LABELS, UPLOAD_STATUS_TONES, uploadCounts } from '../../utils/reconciliation';

const PAGE_SIZE = 50;

const uploadKey = (item: BankUpload) => item.uploadId;

interface Props {
  onBack: () => void;
  onNewUpload: () => void;
  onOpenUpload: (uploadId: string) => void;
}

export default function BankUploadsScreen({ onBack, onNewUpload, onOpenUpload }: Props) {
  const { isOffline } = useOffline();
  const { getAppUserDisplayName } = useNameDirectory();

  useRefreshPaymentsConfigOnFocus();

  const fetchPage = useCallback(async (nextToken?: string) => {
    const outcome = await listBankUploads({ limit: PAGE_SIZE, nextToken });
    return outcome.kind === 'error'
      ? outcome
      : { kind: 'success' as const, data: { items: outcome.data.uploads, nextToken: outcome.data.nextToken } };
  }, []);
  const list = usePagedList(fetchPage, uploadKey);

  const renderItem = ({ item }: { item: BankUpload }) => {
    const by = getAppUserDisplayName(item.createdBy);
    return (
      <TouchableOpacity
        accessibilityLabel={`Open upload ${item.fileName}`}
        accessibilityRole="button"
        onPress={() => onOpenUpload(item.uploadId)}
        style={shared.panel}
      >
        <View style={shared.spread}>
          <Text style={[shared.title, shared.flex]}>{item.fileName}</Text>
          <ToneBadge label={UPLOAD_STATUS_LABELS[item.status]} tone={UPLOAD_STATUS_TONES[item.status]} />
        </View>
        <Text style={shared.muted}>
          {[formatDateTime(item.createdAt), `Format ${item.formatId}`, by && by !== 'N/A' ? by : ''].filter(Boolean).join(' · ')}
        </Text>
        {item.counts ? <Text style={shared.value}>{uploadCounts(item.counts)}</Text> : null}
        {item.status === 'REJECTED' ? <Text style={shared.value}>{item.errorCount} row errors; nothing was applied</Text> : null}
      </TouchableOpacity>
    );
  };

  return (
    <View style={shared.container}>
      <ScreenHeader
        title="Bank uploads"
        onBack={onBack}
        right={(
          <>
            <HeaderIconButton accessibilityLabel="Refresh" disabled={list.isLoading || isOffline} icon="refresh" onPress={() => void list.load()} />
            <HeaderTextButton disabled={isOffline} label="Upload" onPress={onNewUpload} />
          </>
        )}
      />
      <FlatList
        contentContainerStyle={shared.content}
        data={list.items}
        keyExtractor={uploadKey}
        ListEmptyComponent={list.isLoading ? null : <Text style={shared.empty}>No bank statements uploaded yet.</Text>}
        ListFooterComponent={(
          <ListFooter isLoading={list.isLoading} nextToken={list.nextToken} onLoadMore={(token) => void list.load(token)} />
        )}
        ListHeaderComponent={(
          <View>
            {isOffline ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
            {list.error ? (
              <StatusBanner kind="error" message={list.error} primaryAction={{ label: 'Retry', onPress: () => void list.load() }} />
            ) : null}
          </View>
        )}
        refreshControl={<RefreshControl refreshing={list.isLoading} onRefresh={() => void list.load()} />}
        renderItem={renderItem}
      />
    </View>
  );
}
