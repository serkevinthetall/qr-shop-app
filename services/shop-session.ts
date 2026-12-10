import { Platform } from 'react-native';

/**
 * In-shop chrome session — when checkout finishes from a shop page,
 * success returns to that shop instead of Orders.
 */
const KEY = 'qrapp.shop.chrome.session';

let memoryShopId: string | null = null;

function readWeb(): string | null {
  if (Platform.OS !== 'web') return null;
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const v = String(sessionStorage.getItem(KEY) || '').trim();
    return v || null;
  } catch {
    return null;
  }
}

function writeWeb(shopId: string | null) {
  if (Platform.OS !== 'web') return;
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (shopId) sessionStorage.setItem(KEY, shopId);
    else sessionStorage.removeItem(KEY);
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
