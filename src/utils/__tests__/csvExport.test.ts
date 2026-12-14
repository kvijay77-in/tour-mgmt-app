import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockFile = { create: jest.fn(), write: jest.fn(), uri: 'file:///cache/orders.csv' };
const mockSharing = {
  isAvailableAsync: jest.fn<() => Promise<boolean>>(),
  shareAsync: jest.fn<(uri: string, options: object) => Promise<void>>(),
};

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-file-system', () => ({ File: jest.fn(() => mockFile), Paths: { cache: 'cache' } }));
jest.mock('expo-sharing', () => mockSharing);

const { exportCsv } = require('../csvExport') as typeof import('../csvExport');

describe('exportCsv on mobile', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSharing.isAvailableAsync.mockResolvedValue(true);
    mockSharing.shareAsync.mockResolvedValue(undefined);
  });

  it('writes the file and opens the share sheet', async () => {
    await exportCsv('orders.csv', 'orderId\nord_1');
    expect(mockFile.create).toHaveBeenCalledWith({ overwrite: true });
    expect(mockFile.write).toHaveBeenCalledWith('orderId\nord_1');
    expect(mockSharing.shareAsync)
      .toHaveBeenCalledWith(mockFile.uri, expect.objectContaining({ mimeType: 'text/csv' }));
  });

  it('fails without writing when sharing is unavailable', async () => {
    mockSharing.isAvailableAsync.mockResolvedValue(false);
    await expect(exportCsv('orders.csv', 'x')).rejects.toThrow('Sharing is not available');
    expect(mockFile.write).not.toHaveBeenCalled();
  });
});
