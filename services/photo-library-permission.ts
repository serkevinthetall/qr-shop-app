import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

/**
 * Ask for photo library access once at cold start (native only).
 * Skips when already granted/denied so checkout upload is not the first prompt.
 */
export async function ensurePhotoLibraryPermissionAtLaunch(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const current = await ImagePicker.getMediaLibraryPermissionsAsync();
    if (current.granted) return;
    // Only the first system prompt — never re-nag after Deny.
    if (current.status !== 'undetermined') return;
    await ImagePicker.requestMediaLibraryPermissionsAsync();
  } catch {
    // Pickers still request just-in-time if this fails.
  }
}
