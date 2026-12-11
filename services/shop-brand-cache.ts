import { getApiBaseUrl } from '@/constants/api';
import { apiRequest } from '@/services/api-client';
import {
  resolvePlatformMediaUrl,
  unwrapPlatformData,
} from '@/services/platform-envelope';

export type ShopBrand = {
  name: string;
  logoUrl: string;
};

const cache = new Map<string, ShopBrand>();
const inflight = new Map<string, Promise<ShopBrand | null>>();

export function rememberShopBrand(
  shopId: string,
  brand: { name?: string | null; logoUrl?: string | null },
) {
  const id = String(shopId || '').trim();
  if (!id) return;
  const prev = cache.get(id);
  const name = String(brand.name || prev?.name || '').trim();
  const logoUrl = resolvePlatformMediaUrl(
    getApiBaseUrl(),
    String(brand.logoUrl || prev?.logoUrl || ''),
  );
  if (!name && !logoUrl) return;
  cache.set(id, { name: name || prev?.name || '', logoUrl });
}

export function peekShopBrand(shopId: string): ShopBrand | null {
  const id = String(shopId || '').trim();
  if (!id) return null;
  return cache.get(id) || null;
}

/** Load shop name/logo once per id (memory cache). */
export async function ensureShopBrand(shopId: string): Promise<ShopBrand | null> {
  const id = String(shopId || '').trim();
  if (!id) return null;
  const hit = cache.get(id);
  if (hit?.logoUrl || hit?.name) return hit;

  const pending = inflight.get(id);
  if (pending) return pending;

  const req = (async () => {
    try {
      const { response, data } = await apiRequest<unknown>(
        `/api/shops/${encodeURIComponent(id)}`,
      );
      if (!response.ok) return cache.get(id) || null;
      const row = unwrapPlatformData<{
        name?: string;
        logoUrl?: string | null;
      }>(data);
      if (!row) return cache.get(id) || null;
      rememberShopBrand(id, {
        name: row.name,
        logoUrl: row.logoUrl,
      });
      return cache.get(id) || null;
    } catch {
      return cache.get(id) || null;
    } finally {
      inflight.delete(id);
    }
  })();

  inflight.set(id, req);
  return req;
}
