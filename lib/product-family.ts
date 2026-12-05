import { promotionBadge, type ProductPromotion } from '@/lib/product-promotion';
import type { Product } from '@/types/product';

function familyKey(p: Product): string {
  const tid = String(p.templateId || '').trim();
  const shop = String(p.shopId || '').trim() || '_';
  if (tid) return `tmpl:${shop}:${tid}`;
  /**
   * Until app catalog always sends templateId, merge same-shop same-name
   * rows so a sibling Buy X Get Y badge is not lost on the cheapest SKU.
   */
  const name = String(p.name || '').trim().toLowerCase();
  if (name) return `name:${shop}:${name}`;
  return `solo:${p.id}`;
}

function dealFromMembers(members: Product[]): {
  badge?: string;
  promotion?: ProductPromotion | null;
} {
  let bestBadge: string | undefined;
  let bestPromo: ProductPromotion | null | undefined;
  let bestScore = -1;
  for (const m of members) {
    const fromPromo = promotionBadge(m.promotion);
    const badge = (fromPromo || m.ribbon?.name || '').trim();
    if (!badge) continue;
    const kind = m.promotion?.kind;
    let score = 1;
    if (kind === 'bogo') score = 4;
    else if (kind === 'percent_off' || kind === 'amount_off') score = 3;
    else if (/buy\s+\d+\s+get/i.test(badge) || /%\s*off|ks\s*off/i.test(badge)) {
      score = 3;
    }
    if (score > bestScore) {
      bestScore = score;
      bestBadge = badge;
      bestPromo = m.promotion;
    }
  }
  return { badge: bestBadge, promotion: bestPromo };
}

function withRibbon(product: Product, badge?: string): Product {
  if (!badge) return product;
  if (product.ribbon?.name === badge) return product;
  return {
    ...product,
    ribbon: {
      name: badge,
      bg_color: '#0d9488',
      text_color: '#ffffff',
      position: 'left',
      style: 'tag',
    },
  };
}

/**
 * One card per variant family (same as Marketplace grid).
 * Cheapest retail SKU is the rep; deal badge lifts from any sibling (Buy X Get Y).
 */
export function collapseVariantsForGrid(products: Product[]): Product[] {
  const order: string[] = [];
  const buckets = new Map<string, Product[]>();

  for (const p of products) {
    const key = familyKey(p);
    if (!buckets.has(key)) {
      order.push(key);
      buckets.set(key, []);
    }
    buckets.get(key)!.push(p);
  }

  return order.map((key) => {
    const members = buckets.get(key)!;
    if (members.length === 1) {
      const only = members[0]!;
      const deal = dealFromMembers(members);
      return withRibbon(
        {
          ...only,
          promotion: deal.promotion ?? only.promotion,
        },
        deal.badge || only.ribbon?.name,
      );
    }

    const byPrice = [...members].sort(
      (a, b) => (a.list_price || 0) - (b.list_price || 0),
    );
    const rep = byPrice[0] ?? members[0]!;
    const deal = dealFromMembers(members);
    const stockSum = members.reduce(
      (s, m) => s + (m.stock == null ? 0 : Math.max(0, Number(m.stock) || 0)),
      0,
    );
    const anyUnknown = members.some((m) => m.stock == null);

    return withRibbon(
      {
        ...rep,
        stock: anyUnknown ? undefined : stockSum,
        canOrder: members.some((m) => m.canOrder !== false),
        promotion: deal.promotion ?? rep.promotion,
      },
      deal.badge || rep.ribbon?.name,
    );
  });
}
