import { Platform } from 'react-native';

/**
 * In-shop chrome session — when checkout finishes from a shop page,
 * success returns to that shop instead of Orders.
 * Web uses localStorage so track-order refresh keeps store context (light B).
 */
const KEY = 'qrapp.shop.chrome.session';

let memoryShopId: string | null = null;

function readWeb(): string | null {
  if (Platform.OS !== 'web') return null;
  try {
    if (typeof localStorage === 'undefined') return null;
    const v = String(localStorage.getItem(KEY) || '').trim();
    return v || null;
  } catch {
    return null;
  }
}

function writeWeb(shopId: string | null) {
  if (Platform.OS !== 'web') return;
  try {
    if (typeof localStorage === 'undefined') return;
    if (shopId) localStorage.setItem(KEY, shopId);
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function rememberShopChromeSession(shopId: string) {
  const id = String(shopId || '').trim();
  memoryShopId = id || null;
  writeWeb(memoryShopId);
}

export function peekShopChromeSession(): string | null {
  if (memoryShopId) return memoryShopId;
  const fromWeb = readWeb();
  if (fromWeb) {
    memoryShopId = fromWeb;
    return fromWeb;
  }
  return null;
}

export function clearShopChromeSession() {
  memoryShopId = null;
  writeWeb(null);
}
