import { Platform } from 'react-native';

import { getApiBaseUrl } from '@/constants/api';
import { platformErrorMessage, unwrapPlatformData } from '@/services/platform-envelope';

function guessImageMeta(uriOrType: string, fallbackName: string) {
  const lower = String(uriOrType || '').toLowerCase();
  const type = lower.includes('png')
    ? 'image/png'
    : lower.includes('webp')
      ? 'image/webp'
      : lower.includes('gif')
        ? 'image/gif'
        : 'image/jpeg';
  const ext =
    type === 'image/png'
      ? '.png'
      : type === 'image/webp'
        ? '.webp'
        : type === 'image/gif'
          ? '.gif'
          : '.jpg';
  return { type, name: fallbackName.replace(/\.\w+$/i, ext) };
}

/**
 * Expo SDK 56+ winter fetch rejects RN `{ uri, name, type }` FormData parts
 * ("Unsupported FormDataPart implementation"). Append a real Blob / File instead.
 */
async function appendNativeImageFile(
  form: FormData,
  localUri: string,
  fallbackName: string,
) {
  const { type, name } = guessImageMeta(localUri, fallbackName);

  try {
    const { File: ExpoFile } = await import('expo-file-system');
    const file = new ExpoFile(localUri);
    Object.assign(file, { name, type });
    form.append('file', file as unknown as Blob);
    return;
  } catch {
    // Fall through to blob read (e.g. content:// / ph:// after picker).
  }

  const blobRes = await fetch(localUri);
  if (!blobRes.ok) {
    throw new Error('Could not read selected photo');
  }
  const blob = await blobRes.blob();
  const meta = guessImageMeta(blob.type || localUri, name);
  form.append('file', blob, meta.name);
}

/** Multipart image upload → Platform `/api/uploads`. */
export async function uploadPaymentSlip(
  token: string,
  localUri: string,
): Promise<string> {
  const form = new FormData();
  const name = `slip-${Date.now()}.jpg`;

  if (Platform.OS === 'web') {
    const blobRes = await fetch(localUri);
    const blob = await blobRes.blob();
    const type = blob.type || 'image/jpeg';
    form.append(
      'file',
      blob,
      name.replace(/\.jpg$/i, type.includes('png') ? '.png' : '.jpg'),
    );
  } else {
    await appendNativeImageFile(form, localUri, name);
  }

  const res = await fetch(
    `${getApiBaseUrl()}/api/uploads?kind=${encodeURIComponent('payment-slips')}`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: form,
    },
  );

  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    throw new Error(`Upload failed (${res.status})`);
  }

  if (!res.ok) {
    throw new Error(platformErrorMessage(json, `Upload failed (${res.status})`));
  }

  const data = unwrapPlatformData<{ url?: string; path?: string }>(json);
  const url = String(data?.url || data?.path || '').trim();
  if (!url) {
    throw new Error('Upload succeeded but no file URL was returned.');
  }
  return url;
}

/** Buyer chat voice note → Platform `/api/uploads?kind=chat-audio`. */
export async function uploadChatAudio(
  token: string,
  clip: { uri: string; blob?: Blob; mime: string; filename: string },
): Promise<string> {
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = clip.blob || (await fetch(clip.uri).then((res) => res.blob()));
    if (!blob) {
      throw new Error('Could not read voice recording');
    }
    form.append('file', blob, clip.filename);
  } else {
    const blobRes = await fetch(clip.uri);
    if (!blobRes.ok) {
      throw new Error('Could not read voice recording');
    }
    const blob = await blobRes.blob();
    form.append('file', blob, clip.filename);
  }

  const res = await fetch(
    `${getApiBaseUrl()}/api/uploads?kind=${encodeURIComponent('chat-audio')}`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: form,
    },
  );

  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    throw new Error(`Upload failed (${res.status})`);
  }

  if (!res.ok) {
    throw new Error(platformErrorMessage(json, `Upload failed (${res.status})`));
  }

  const data = unwrapPlatformData<{ url?: string; path?: string }>(json);
  const url = String(data?.url || data?.path || '').trim();
  if (!url) {
    throw new Error('Upload succeeded but no file URL was returned.');
  }
  return url;
}
