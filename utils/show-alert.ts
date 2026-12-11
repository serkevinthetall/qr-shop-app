import { Alert, Platform } from 'react-native';

/**
 * RN Web's Alert.alert is a no-op — use window.alert on web so buyers see it.
 */
export function showAlert(title: string, message?: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
}
