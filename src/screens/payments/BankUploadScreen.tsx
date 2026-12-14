/**
 * Bank statement upload (RECONCILE_PAYMENTS, online-only, onClose modal):
 * choose a format and a CSV, then follow the processing. Also shows the status
 * and row errors of an earlier upload.
 * See docs/design/payments.md § Reconciliation.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import ScreenHeader from '../../components/common/ScreenHeader';
import RowErrorTable from '../../components/events/RowErrorTable';
import StatusBanner from '../../components/events/StatusBanner';
import FilterChips from '../../components/payments/FilterChips';
import { reconciliationStyles as shared } from '../../components/payments/reconciliationStyles';
import ToneBadge from '../../components/payments/ToneBadge';
import { COLORS } from '../../constants/colors';
import { useOffline } from '../../context/OfflineContext';
import { useRefreshPaymentsConfigOnFocus } from '../../context/PaymentsConfigContext';
import { describeUnexpectedEventError } from '../../services/api/eventsApi';
import { createBankUpload, getBankUpload, listBankFormats } from '../../services/api/paymentsApi';
import { PickedFile, pickArtifactFile, uploadToPresignedUrl } from '../../services/artifacts/artifactUploader';
import { sha256OfFile } from '../../services/artifacts/fileHash';
import type { BankFormat, BankUpload } from '../../types/payments';
import { logger } from '../../utils/logger';
import {
  formatBytes,
  isUploadFinished,
  UPLOAD_STATUS_LABELS,
  UPLOAD_STATUS_TONES,
  uploadCounts,
  validateStatementFile,
} from '../../utils/reconciliation';

const TAG = 'BankUploadScreen';
const POLL_INTERVAL_MS = 3_000;
const POLL_CAP_MS = 3 * 60_000;
const DEFAULT_FORMAT_ID = 'DEFAULT';
const CSV_CONTENT_TYPE = 'text/csv';
// Native pickers filter by MIME only and CSV MIME types vary by device; the .csv name is checked after picking.
const CSV_PICKER_TYPES = Platform.OS === 'web'
  ? ['.csv', 'text/csv']
  : ['text/*', 'application/csv', 'application/vnd.ms-excel'];

interface Props {
  /** An earlier upload to show; without it, a new upload */
  uploadId?: string;
  onClose: () => void;
  onViewLines: (uploadId: string) => void;
}

interface Problem {
  message: string;
  /** The upload that already processed this file */
  duplicateOf?: string;
}

export default function BankUploadScreen({ uploadId: initialUploadId, onClose, onViewLines }: Props) {
  const { isOffline } = useOffline();

  const [formats, setFormats] = useState<BankFormat[]>([]);
  const [formatId, setFormatId] = useState(DEFAULT_FORMAT_ID);
  const [formatError, setFormatError] = useState<string | null>(null);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [isPicking, setIsPicking] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [watchedId, setWatchedId] = useState<string | null>(initialUploadId ?? null);
  const [upload, setUpload] = useState<BankUpload | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const [pollError, setPollError] = useState<string | null>(null);
  const [pollAttempt, setPollAttempt] = useState(0);
  const mounted = useRef(true);

  useRefreshPaymentsConfigOnFocus();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const loadFormats = useCallback(async () => {
    if (isOffline) return;
    setFormatError(null);
    try {
      const outcome = await listBankFormats();
      if (!mounted.current) return;
      if (outcome.kind === 'error') {
        setFormatError(outcome.error.message);
        return;
      }
      const found = outcome.data.formats;
      setFormats(found);
      setFormatId((current) => (found.some((format) => format.formatId === current)
        ? current
        : found[0]?.formatId ?? current));
    } catch (err) {
      logger.error(TAG, 'Loading bank formats failed', err);
      if (mounted.current) setFormatError(describeUnexpectedEventError(err));
    }
  }, [isOffline]);

  useEffect(() => {
    if (!initialUploadId) void loadFormats();
  }, [initialUploadId, loadFormats]);

  // Follows the watched upload until it is finished or the time is up.
  useEffect(() => {
    if (!watchedId || isOffline) return undefined;
    let isCurrent = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + POLL_CAP_MS;
    setIsPolling(true);
    setPollError(null);

    const poll = async () => {
      try {
        const outcome = await getBankUpload(watchedId);
        if (!isCurrent) return;
        if (outcome.kind === 'error') {
          setPollError(outcome.error.message);
          setIsPolling(false);
          return;
        }
        setUpload(outcome.data);
        if (isUploadFinished(outcome.data.status)) {
          setIsPolling(false);
          return;
        }
      } catch (err) {
        // Transient network/5xx: keep polling within the cap.
        logger.warn(TAG, 'Upload status poll failed', err);
        if (!isCurrent) return;
      }
      if (Date.now() + POLL_INTERVAL_MS > deadline) setIsPolling(false);
      else timer = setTimeout(() => void poll(), POLL_INTERVAL_MS);
    };
    void poll();

    return () => {
      isCurrent = false;
      if (timer) clearTimeout(timer);
    };
  }, [isOffline, pollAttempt, watchedId]);

  const format = formats.find((item) => item.formatId === formatId);
  const fileError = file ? validateStatementFile(file, format) : null;

  const chooseFile = async () => {
    setProblem(null);
    setIsPicking(true);
    try {
      const picked = await pickArtifactFile(CSV_PICKER_TYPES);
      if (picked && mounted.current) setFile(picked);
    } catch (err) {
      logger.error(TAG, 'Picking a statement file failed', err);
      setProblem({ message: 'The file could not be opened.' });
    } finally {
      setIsPicking(false);
    }
  };

  const startUpload = async () => {
    if (!file || !format || fileError) return;
    setProblem(null);
    setIsUploading(true);
    try {
      const sha256 = await sha256OfFile(file);
      const outcome = await createBankUpload({ formatId: format.formatId, fileName: file.name, sha256 });
      if (outcome.kind === 'error') {
        const earlier = outcome.error.code === 'BANK_FILE_DUPLICATE' ? outcome.error.details?.uploadId : undefined;
        setProblem({
          message: outcome.error.message,
          duplicateOf: typeof earlier === 'string' ? earlier : undefined,
        });
        return;
      }
      await uploadToPresignedUrl(outcome.data.uploadUrl, { ...file, contentType: CSV_CONTENT_TYPE });
      if (mounted.current) setWatchedId(outcome.data.uploadId);
    } catch (err) {
      logger.error(TAG, 'Uploading the statement failed', err);
      setProblem({ message: 'The file could not be uploaded. Try again.' });
    } finally {
      if (mounted.current) setIsUploading(false);
    }
  };

  const startAgain = () => {
    setWatchedId(null);
    setUpload(null);
    setFile(null);
    setPollError(null);
    setIsPolling(false);
    if (formats.length === 0) void loadFormats();
  };

  const button = (label: string, onPress: () => void, primary = false, disabled = false) => (
    <TouchableOpacity
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[primary ? shared.button : shared.secondaryButton, disabled && shared.disabled]}
    >
      <Text style={primary ? shared.buttonText : shared.secondaryText}>{label}</Text>
    </TouchableOpacity>
  );

  const renderForm = () => (
    <>
      {formatError ? (
        <StatusBanner kind="error" message={formatError} primaryAction={{ label: 'Retry', onPress: () => void loadFormats() }} />
      ) : null}
      <View style={shared.panel}>
        <FilterChips
          includeAll={false}
          label="Bank format"
          onChange={(value) => setFormatId(value || DEFAULT_FORMAT_ID)}
          options={formats.map((item) => ({ value: item.formatId, label: item.formatId }))}
          value={formatId}
        />
        <Text style={shared.value}>{file ? `${file.name} · ${formatBytes(file.size)}` : 'No file selected'}</Text>
        {format ? <Text style={shared.muted}>Maximum size {formatBytes(format.maxFileBytes)}. UTF-8 CSV.</Text> : null}
        {fileError ? <Text style={shared.errorText}>{fileError}</Text> : null}
        <View style={shared.row}>
          {button(file ? 'Choose another file' : 'Choose CSV file', () => void chooseFile(), false, isPicking || isUploading || isOffline)}
          {button('Upload', () => void startUpload(), true, !file || !format || Boolean(fileError) || isUploading || isOffline)}
        </View>
      </View>
      {isUploading ? <ActivityIndicator color={COLORS.primary} /> : null}
      {problem ? (
        <StatusBanner
          kind="error"
          message={problem.message}
          primaryAction={problem.duplicateOf
            ? {
              label: 'View earlier upload',
              onPress: () => {
                setWatchedId(problem.duplicateOf!);
                setProblem(null);
              },
            }
            : undefined}
        />
      ) : null}
    </>
  );

  const renderStatus = () => {
    const shown = upload?.uploadId === watchedId ? upload : null;
    return (
      <>
        {pollError ? (
          <StatusBanner kind="error" message={pollError} primaryAction={{ label: 'Retry', onPress: () => setPollAttempt((n) => n + 1) }} />
        ) : null}
        {shown ? (
          <View style={shared.panel}>
            <View style={shared.spread}>
              <Text style={[shared.title, shared.flex]}>{shown.fileName}</Text>
              <ToneBadge label={UPLOAD_STATUS_LABELS[shown.status]} tone={UPLOAD_STATUS_TONES[shown.status]} />
            </View>
            {shown.counts ? <Text style={shared.value}>{uploadCounts(shown.counts)}</Text> : null}
            {shown.status === 'REJECTED' ? (
              <Text style={shared.value}>The file was rejected and nothing was applied. Correct it and upload it again.</Text>
            ) : null}
            {shown.status === 'FAILED' ? (
              <Text style={shared.value}>Processing failed; some lines may have been imported. Upload the same file again to import the rest.</Text>
            ) : null}
          </View>
        ) : null}
        {isPolling ? <ActivityIndicator color={COLORS.primary} /> : null}
        {shown && !isPolling && !isUploadFinished(shown.status) ? (
          <StatusBanner
            kind="warning"
            message="The upload is not finished yet."
            primaryAction={{ label: 'Check again', onPress: () => setPollAttempt((n) => n + 1) }}
          />
        ) : null}
        {shown?.status === 'REJECTED' && shown.rowErrors?.length ? (
          <RowErrorTable errorCount={shown.errorCount} errors={shown.rowErrors} />
        ) : null}
        <View style={shared.row}>
          {shown && (shown.status === 'COMPLETED' || shown.status === 'FAILED')
            ? button('View lines', () => onViewLines(shown.uploadId), true)
            : null}
          {button('Upload another file', startAgain, false, isOffline)}
        </View>
      </>
    );
  };

  return (
    <View style={shared.container}>
      <ScreenHeader title="Bank statement" backIcon="close" onBack={onClose} />
      <ScrollView contentContainerStyle={shared.content}>
        {isOffline ? <StatusBanner kind="warning" message="Payments require a connection." /> : null}
        {watchedId ? renderStatus() : renderForm()}
      </ScrollView>
    </View>
  );
}
