/**
 * Hands a CSV text to the user: a download on web, the share sheet on mobile.
 */

import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';

export async function exportCsv(fileName: string, csv: string): Promise<void> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return;
  }

  // Loaded on use: an app installed before expo-sharing was added has no native
  // module, and must keep running if it receives this code as an update.
  const Sharing = require('expo-sharing') as typeof import('expo-sharing');
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device');
  }
  const file = new File(Paths.cache, fileName);
  file.create({ overwrite: true });
  file.write(csv);
  await Sharing.shareAsync(file.uri, {
    dialogTitle: fileName,
    mimeType: 'text/csv',
    UTI: 'public.comma-separated-values-text',
  });
}
