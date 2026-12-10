import { Alert, Platform } from 'react-native';

import { fetchProductById } from '@/services/product-api';
import type { Product } from '@/types/product';

export type CartStockLine = {
  product: Product;
  quantity: number;
};

export type StockShortage = {
  productId: string;
  name: string;
  available: number;
  requested: number;
};

export function shortageFromLine(
  productId: string,
  name: string,
  quantity: number,
  stock: number | null | undefined,
  sellWhenOutOfStock?: boolean,
): StockShortage | null {
  if (sellWhenOutOfStock) return null;
  if (stock == null || !Number.isFinite(Number(stock))) return null;
  const available = Math.max(0, Math.floor(Number(stock) || 0));
  const requested = Math.max(1, Math.floor(Number(quantity) || 1));
  if (requested <= available) return null;
  return {
    productId: String(productId),
    name: name.trim() || 'item',
    available,
    requested,
  };
}

/** Sync check from cart product.stock (may be stale). */
export function findCartStockShortage(items: CartStockLine[]): StockShortage | null {
  for (const item of items) {
    const hit = shortageFromLine(
      String(item.product.id),
      item.product.name,
      item.quantity,
      item.product.stock,
      item.product.sellWhenOutOfStock,
    );
    if (hit) return hit;
  }
  return null;
}

/**
 * Live stock check against Platform catalog before KPay slip / place order.
 * Falls back to cart stock when a product fetch fails.
 */
export async function refreshCheckoutStockShortage(
  items: CartStockLine[],
  token?: string | null,
): Promise<StockShortage | null> {
  const rows = await Promise.all(
    items.map(async (item) => {
      try {
        const { product } = await fetchProductById(item.product.id, token);
        const stock = product?.stock ?? item.product.stock;
        const name = product?.name || item.product.name;
        const sellOos =
          product?.sellWhenOutOfStock ?? item.product.sellWhenOutOfStock;
        return shortageFromLine(
          String(item.product.id),
          name,
          item.quantity,
          stock,
          sellOos,
        );
      } catch {
        return shortageFromLine(
          String(item.product.id),
          item.product.name,
          item.quantity,
          item.product.stock,
          item.product.sellWhenOutOfStock,
        );
      }
    }),
  );
  return rows.find(Boolean) ?? null;
}

function lineMatchesShortage(item: CartStockLine, shortage: StockShortage) {
  const id = String(shortage.productId || '').trim();
  if (id && String(item.product.id) === id) return true;
  if (id && String(item.product.productId || '') === id) return true;
  const name = String(shortage.name || '').trim();
  if (name && item.product.name === name) return true;
  return false;
}

/** Apply Yes → set qty to available, or remove line when available is 0. */
export function applyStockShortageToItems(
  items: CartStockLine[],
  shortage: StockShortage,
): CartStockLine[] {
  if (shortage.available <= 0) {
    return items.filter((item) => !lineMatchesShortage(item, shortage));
  }
  return items.map((item) =>
    lineMatchesShortage(item, shortage)
      ? {
          ...item,
          quantity: shortage.available,
          product: { ...item.product, stock: shortage.available },
        }
      : item,
  );
}

export type StockConfirmCopy = {
  title: string;
  body: string;
  yes: string;
  no: string;
};

/** Yes/No — resolve true when buyer accepts adjust/remove. */
export function confirmStockShortage(
  shortage: StockShortage,
  copy: StockConfirmCopy,
): Promise<boolean> {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return Promise.resolve(window.confirm(`${copy.title}\n\n${copy.body}`));
  }
  return new Promise((resolve) => {
    Alert.alert(copy.title, copy.body, [
      { text: copy.no, style: 'cancel', onPress: () => resolve(false) },
      { text: copy.yes, onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}
