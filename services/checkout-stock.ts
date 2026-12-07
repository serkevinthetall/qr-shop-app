import { fetchProductById } from '@/services/product-api';
import type { Product } from '@/types/product';

export type CartStockLine = {
  product: Product;
  quantity: number;
};

export type StockShortage = {
  name: string;
  available: number;
  requested: number;
};

function shortageFromLine(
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
  return { name: name.trim() || 'item', available, requested };
}

/** Sync check from cart product.stock (may be stale). */
export function findCartStockShortage(items: CartStockLine[]): StockShortage | null {
  for (const item of items) {
    const hit = shortageFromLine(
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
        return shortageFromLine(name, item.quantity, stock, sellOos);
      } catch {
        return shortageFromLine(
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
