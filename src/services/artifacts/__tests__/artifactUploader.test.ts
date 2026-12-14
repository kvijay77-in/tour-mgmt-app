import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockFileSystem = {
  getInfoAsync: jest.fn<(uri: string) => Promise<{ exists: boolean; size?: number }>>(),
  uploadAsync: jest.fn<(url: string, uri: string, options: object) => Promise<{ status: number }>>(),
  FileSystemUploadType: { BINARY_CONTENT: 0, MULTIPART: 1 },
};
const mockGetDocumentAsync = jest.fn<() => Promise<object>>();

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: mockGetDocumentAsync }));
jest.mock('expo-file-system/legacy', () => mockFileSystem);
jest.mock('../../../utils/logger', () => ({
  logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const { pickArtifactFile, uploadToPresignedUrl } = require('../artifactUploader') as typeof import('../artifactUploader');

const URL = 'https://bucket.example/key?signature=x';
const file = { name: 'route.gpx', size: 10, contentType: 'application/gpx+xml', uri: 'file:///cache/route.gpx' };

describe('native artifact upload', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('sends the file as the body of a PUT with its content type', async () => {
    mockFileSystem.uploadAsync.mockResolvedValue({ status: 200 });
    await uploadToPresignedUrl(URL, file);
    expect(mockFileSystem.uploadAsync).toHaveBeenCalledWith(URL, file.uri, {
      httpMethod: 'PUT',
      uploadType: 0,
      headers: { 'Content-Type': 'application/gpx+xml' },
    });
  });

  it('reports the status of a refused upload', async () => {
    mockFileSystem.uploadAsync.mockResolvedValue({ status: 403 });
    await expect(uploadToPresignedUrl(URL, file)).rejects.toMatchObject({ code: 'HTTP_403' });
  });

  it('names the file when the upload cannot be made', async () => {
    mockFileSystem.uploadAsync.mockRejectedValue(new Error('offline'));
    await expect(uploadToPresignedUrl(URL, file)).rejects.toMatchObject({
      code: 'UPLOAD_ERROR',
      message: 'Failed to upload file to S3 - route.gpx',
    });
  });

  it('refuses a file without a location', async () => {
    await expect(uploadToPresignedUrl(URL, { ...file, uri: undefined })).rejects.toMatchObject({ code: 'NO_URI' });
    expect(mockFileSystem.uploadAsync).not.toHaveBeenCalled();
  });
});

describe('native file picking', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const picked = (asset: object) => mockGetDocumentAsync.mockResolvedValue({ canceled: false, assets: [asset] });

  it('reads the size from the file when the picker gives none', async () => {
    picked({ uri: file.uri, name: file.name, mimeType: file.contentType });
    mockFileSystem.getInfoAsync.mockResolvedValue({ exists: true, size: 42 });
    await expect(pickArtifactFile([file.contentType])).resolves.toEqual({ ...file, size: 42 });
  });

  it('keeps the size the picker gives', async () => {
    picked({ uri: file.uri, name: file.name, mimeType: file.contentType, size: file.size });
    await expect(pickArtifactFile([file.contentType])).resolves.toEqual(file);
    expect(mockFileSystem.getInfoAsync).not.toHaveBeenCalled();
  });

  it('returns nothing when the user cancels', async () => {
    mockGetDocumentAsync.mockResolvedValue({ canceled: true, assets: null });
    await expect(pickArtifactFile([file.contentType])).resolves.toBeNull();
  });
});
