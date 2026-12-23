import { Platform } from 'react-native';

function isAppleMobile() {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(head || '')?.[1] || 'image/jpeg';
  const binary = atob(body || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function waitForFrame() {
  await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
  await new Promise((resolve) => setTimeout(resolve, 80));
}

async function slipHtmlToJpegDataUrl(html: string): Promise<string> {
  if (typeof document === 'undefined') {
    throw new Error('Save image needs a browser.');
  }

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText =
    'position:fixed;left:-10000px;top:0;width:380px;height:1200px;opacity:0;pointer-events:none;border:0;';
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument;
    if (!doc) throw new Error('Could not prepare the order image.');
    doc.open();
    doc.write(html);
    doc.close();
    await waitForFrame();

    const target = (doc.body || doc.documentElement) as HTMLElement;
    target.style.background = '#ffffff';
    target.style.width = '360px';
    target.style.margin = '0';
    const contentH = Math.max(target.scrollHeight, doc.documentElement.scrollHeight, 200);
    iframe.style.height = `${contentH}px`;
    target.style.minHeight = '0';
    target.style.height = 'auto';
    await waitForFrame();

    const { toJpeg } = await import('html-to-image');
    return await toJpeg(target, {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      cacheBust: true,
      skipFonts: true,
      quality: 0.92,
    });
  } finally {
    try {
      iframe.remove();
    } catch {
      /* ignore */
    }
  }
}

async function saveJpegOnWeb(dataUrl: string, filename: string) {
  const blob = dataUrlToBlob(dataUrl);
  const file = new File([blob], filename, { type: 'image/jpeg' });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const nav = navigator as Navigator & {
      canShare?: (data: ShareData) => boolean;
    };
    if (typeof nav.share === 'function') {
      const payload: ShareData = { files: [file], title: filename };
      if (!nav.canShare || nav.canShare(payload)) {
        try {
          await nav.share(payload);
          return;
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e ?? '');
          if (/cancel|abort|dismiss/i.test(msg)) return;
        }
      }
    }

    if (isAppleMobile()) {
      const opened = window.open(objectUrl, '_blank', 'noopener,noreferrer');
      if (opened) return;
    }

    triggerDownload(objectUrl, filename);
  } finally {
    setTimeout(() => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        /* ignore */
      }
    }, 30_000);
  }
}

async function shareJpegUri(uri: string, filename: string) {
  const Sharing = await import('expo-sharing');
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'image/jpeg',
      dialogTitle: filename,
      UTI: 'public.jpeg',
    });
    return;
  }
  throw new Error('Could not save the order image.');
}

export async function saveOrderReceiptImage(options: {
  html: string;
  filename: string;
  nativeUri?: string | null;
}) {
  if (Platform.OS === 'web') {
    const dataUrl = await slipHtmlToJpegDataUrl(options.html);
    await saveJpegOnWeb(dataUrl, options.filename);
    return;
  }

  if (!options.nativeUri) {
    throw new Error('Could not prepare the order image.');
  }
  await shareJpegUri(options.nativeUri, options.filename);
}
