/**
 * Platform API responses: { ok: true, data } | { ok: false, error: { message, code } }
 */

export type PlatformFail = {
  ok: false;
  error?: {
    message?: string;
    code?: string;
    details?: {
      productId?: string;
      productName?: string;
      available?: number;
      [key: string]: unknown;
    };
  };
};

export type PlatformOk<T> = {
  ok: true;
  data: T;
  meta?: Record<string, unknown>;
};

export function isPlatformOk<T>(data: unknown): data is PlatformOk<T> {
  return Boolean(data && typeof data === 'object' && (data as PlatformOk<T>).ok === true);
}

export function platformErrorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === 'object') {
    const fail = data as PlatformFail & { message?: string };
    if (fail.error?.message) return fail.error.message;
    if (typeof fail.message === 'string' && fail.message) return fail.message;
  }
  return fallback;
}

export function platformErrorCode(data: unknown): string | undefined {
  if (data && typeof data === 'object') {
    const fail = data as PlatformFail;
    return fail.error?.code;
  }
  return undefined;
}

export function platformErrorDetails(
  data: unknown,
): PlatformFail['error'] extends { details?: infer D } ? D : undefined {
  if (data && typeof data === 'object') {
    const fail = data as PlatformFail;
    return fail.error?.details as never;
  }
  return undefined as never;
}

export function unwrapPlatformData<T>(data: unknown): T | null {
  if (isPlatformOk<T>(data)) return data.data;
  return null;
}

function isLoopbackHost(hostname: string) {
  return /^(localhost|127\.0\.0\.1)$/i.test(hostname);
}

function isUploadPath(pathname: string) {
  return pathname.startsWith('/uploads/') || pathname.startsWith('/seed/');
}

/**
 * Absolute URL for /uploads/… paths.
 * Relative and localhost upload URLs use the current API host.
 * Keep remote hosts (for example production) so local API can still show
 * catalog photos that live on the live upload disk.
 */
export function resolvePlatformMediaUrl(baseUrl: string, uri: string | null | undefined): string {
  const raw = String(uri || '').trim();
  if (!raw) return '';
  if (raw.startsWith('blob:') || raw.startsWith('data:') || raw.startsWith('file:')) {
    return raw;
  }
  const base = baseUrl.replace(/\/$/, '');
  if (raw.startsWith('/uploads/') || raw.startsWith('/seed/')) return `${base}${raw}`;
  try {
    const u = new URL(raw);
    if (isUploadPath(u.pathname) && isLoopbackHost(u.hostname)) {
      return `${base}${u.pathname}${u.search}`;
    }
  } catch {
    /* ignore */
  }
  return raw;
}
