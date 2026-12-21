import { sortFamilyMembersOriginalFirst } from '@/lib/product-family';
import type { Product } from '@/types/product';

function isBuyerVisibleStock(p: Product): boolean {
  if (p.sellWhenOutOfStock) return true;
  if (p.stock == null) return true;
  return Number(p.stock) > 0;
}

/** Sibling SKUs for the same shop + templateId.
 *  Out-of-stock options are hidden unless sell-when-OOS is on. */
export function getVariantSiblings(product: Product, all: Product[]): Product[] {
  const tid = String(product.templateId ?? '').trim();
  if (!tid) return [product];
  const shop = String(product.shopId ?? '').trim();
  const siblings = all.filter(
    (p) =>
      String(p.templateId ?? '').trim() === tid &&
      (!shop || String(p.shopId ?? '').trim() === shop) &&
      (isBuyerVisibleStock(p) || p.id === product.id),
  );
  const buyable = siblings.filter(isBuyerVisibleStock);
  const pool = buyable.length > 0 ? buyable : siblings.length ? siblings : [product];
  return sortFamilyMembersOriginalFirst(pool);
}

function isPlaceholderOption(v: string): boolean {
  const t = v.trim().toLowerCase();
  return !t || t === 'default' || t === 'ပုံမှန်';
}

/** Buyer-facing option label from attributes or name suffix. */
export function variantAttrLabel(p: Product): string {
  if (p.attributes) {
    const fromAttrs = Object.entries(p.attributes)
      .filter(([k, v]) => !k.startsWith('__') && String(v || '').trim())
      .map(([, v]) => String(v).trim())
      .filter((v) => !isPlaceholderOption(v))
      .join(' · ');
    if (fromAttrs) return fromAttrs;
  }
  const name = String(p.name || '');
  const sep = name.lastIndexOf(' · ');
  if (sep > 0) {
    const tail = name.slice(sep + 3).trim();
    if (tail && !tail.includes(' · ') && !isPlaceholderOption(tail)) return tail;
  }
  return '';
}

export function variantOptionLabels(siblings: Product[]): string[] {
  const raw = siblings.map((s) => variantAttrLabel(s).trim());
  const used = new Map<string, number>();
  return siblings.map((_, i) => {
    let label = raw[i] || `Option ${i + 1}`;
    const n = (used.get(label) || 0) + 1;
    used.set(label, n);
    if (n > 1) label = `${label} ${n}`;
    return label;
  });
}
