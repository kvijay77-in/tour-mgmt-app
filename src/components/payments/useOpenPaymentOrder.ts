/**
 * Opens a payment order from another screen. Undefined when the user may not
 * view payments or is offline, so callers show no link.
 */

import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useOffline } from '../../context/OfflineContext';
import { usePaymentsConfig } from '../../context/PaymentsConfigContext';
import { useTour } from '../../context/TourContext';
import type { AppStackParamList } from '../../types/navigation';

export function useOpenPaymentOrder(): ((orderId: string) => void) | undefined {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { access } = usePaymentsConfig();
  const { isOffline } = useOffline();
  const { tour } = useTour();
  const tourId = tour?.tourId;

  const open = useCallback((orderId: string) => {
    if (tourId) navigation.navigate('PaymentOrderDetail', { tourId, orderId });
  }, [navigation, tourId]);

  return access.view && !isOffline && tourId ? open : undefined;
}
