import { NotificationNavigationTarget, getNotificationNavigationTarget } from './notificationRouting';

export function extractPushPayload(data: unknown): Record<string, unknown> {
  if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
    return data as Record<string, unknown>;
  }
  return {};
}

export function resolvePushNavigationTarget(data: unknown): NotificationNavigationTarget {
  const payload = extractPushPayload(data);
  // The backend sends the rule's target as `data.target`.
  const screen = payload.screen ?? extractPushPayload(payload.target).screen;
  return getNotificationNavigationTarget({
    screen: typeof screen === 'string' ? screen : undefined,
    payload,
  });
}

export function handlePushNotificationReceived(refresh: () => void): void {
  refresh();
}
