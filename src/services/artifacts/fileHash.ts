/** SHA-256 of a picked file, which the backend uses to refuse a repeated upload. */

import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import { toHex } from '../../utils/reconciliation';
import type { PickedFile } from './artifactUploader';

async function readBytes(file: PickedFile): Promise<ArrayBuffer | Uint8Array<ArrayBuffer>> {
  if (Platform.OS === 'web') {
    if (!file.blob) throw new Error('The picked file has no content');
    return file.blob.arrayBuffer();
  }
  if (!file.uri) throw new Error('The picked file has no location');
  return new File(file.uri).bytes();
}

export async function sha256OfFile(file: PickedFile): Promise<string> {
  return toHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, await readBytes(file)));
}
