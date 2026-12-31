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

async function wait(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function slipHtmlToImageDataUrls(html: string): Promise<{ png: string; jpg: string }> {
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

    const { toPng, toJpeg } = await import('html-to-image');
    const exportOpts = {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      cacheBust: true,
      skipFonts: true,
    } as const;
    const png = await toPng(target, exportOpts);
    const jpg = await toJpeg(target, { ...exportOpts, quality: 0.92 });
    return { png, jpg };
  } finally {
    try {
      iframe.remove();
    } catch {
      /* ignore */
    }
  }
}

async function saveImagePairOnWeb(pngDataUrl: string, jpgDataUrl: string, baseName: string) {
  const pngBlob = dataUrlToBlob(pngDataUrl);
  const jpgBlob = dataUrlToBlob(jpgDataUrl);
  const pngFile = new File([pngBlob], `${baseName}.png`, { type: 'image/png' });
  const jpgFile = new File([jpgBlob], `${baseName}.jpg`, { type: 'image/jpeg' });
  const pngUrl = URL.createObjectURL(pngBlob);
  const jpgUrl = URL.createObjectURL(jpgBlob);

  try {
    const nav = navigator as Navigator & {
      canShare?: (data: ShareData) => boolean;
    };
    if (typeof nav.share === 'function') {
      const payload: ShareData = { files: [pngFile, jpgFile], title: baseName };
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
      const openedPng = window.open(pngUrl, '_blank', 'noopener,noreferrer');
      const openedJpg = window.open(jpgUrl, '_blank', 'noopener,noreferrer');
      if (openedPng || openedJpg) return;
    }

    triggerDownload(pngUrl, `${baseName}.png`);
    await wait(200);
    triggerDownload(jpgUrl, `${baseName}.jpg`);
  } finally {
    setTimeout(() => {
      try {
        URL.revokeObjectURL(pngUrl);
        URL.revokeObjectURL(jpgUrl);
      } catch {
        /* ignore */
      }
    }, 30_000);
  }
}

async function shareImageUri(
  uri: string,
  filename: string,
  mimeType: string,
  uti: string,
) {
  const Sharing = await import('expo-sharing');
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType,
      dialogTitle: filename,
      UTI: uti,
    });
    return;
  }
  throw new Error('Could not save the order image.');
}

export async function saveOrderReceiptImage(options: {
  html: string;
  filename: string;
  nativePngUri?: string | null;
  nativeJpgUri?: string | null;
}) {
  if (Platform.OS === 'web') {
    const { png, jpg } = await slipHtmlToImageDataUrls(options.html);
    await saveImagePairOnWeb(png, jpg, options.filename);
    return;
  }

  if (!options.nativePngUri || !options.nativeJpgUri) {
    throw new Error('Could not prepare the order image.');
  }
  await shareImageUri(
    options.nativePngUri,
    `${options.filename}.png`,
    'image/png',
    'public.png',
  );
  await shareImageUri(
    options.nativeJpgUri,
    `${options.filename}.jpg`,
    'image/jpeg',
    'public.jpeg',
  );
}
