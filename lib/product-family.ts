import { promotionBadge, type ProductPromotion } from '@/lib/product-promotion';
import type { Product } from '@/types/product';
import { getProductImageUri, retailKs, wholesaleKs, wholesaleMinQtyOf } from '@/types/product';

type FamilyMemberRef = {
  id?: string;
  productId?: string;
  createdAt?: string;
  templateId?: string;
  priceKs?: number;
  priceB2cKs?: number | null;
  list_price?: number;
};

function createdMs(p: FamilyMemberRef): number {
  const t = Date.parse(String(p.createdAt || ''));
  return Number.isFinite(t) ? t : NaN;
}

function skuIdOf(p: FamilyMemberRef): string {
  const productId = String(p.productId || '').trim();
  if (productId) return productId;
  const id = String(p.id || '').trim();
  const sep = id.indexOf('__');
  return sep >= 0 ? id.slice(sep + 2) : id;
}

function isPrismaCuid(id: string): boolean {
  return /^c[a-z0-9]{24}$/.test(id);
}

function retailOf(p: FamilyMemberRef): number {
  const n = Number(p.priceB2cKs ?? p.priceKs ?? p.list_price ?? NaN);
  return Number.isFinite(n) && n > 0 ? n : Number.POSITIVE_INFINITY;
}

/** Older / original first. A newly saved variant stays later. */
function compareFamilyAge(a: FamilyMemberRef, b: FamilyMemberRef): number {
  const ta = createdMs(a);
  const tb = createdMs(b);
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
  if (Number.isFinite(ta) && !Number.isFinite(tb)) return -1;
  if (!Number.isFinite(ta) && Number.isFinite(tb)) return 1;
  const ia = skuIdOf(a);
  const ib = skuIdOf(b);
  const aCuid = isPrismaCuid(ia);
  const bCuid = isPrismaCuid(ib);
  if (aCuid && bCuid && ia !== ib) return ia.localeCompare(ib);
  if (aCuid !== bCuid) return aCuid ? 1 : -1;
  return 0;
}

/** Original / main SKU — a newly saved variant is never main. */
export function familyOriginalMember<T extends FamilyMemberRef>(
  members: T[],
): T | undefined {
  const list = Array.isArray(members) ? members.filter(Boolean) : [];
  if (!list.length) return undefined;
  const tid = String(
    list.find((m) => String(m.templateId || '').trim())?.templateId || '',
  ).trim();
  if (tid.startsWith('tmpl-')) {
    const originId = tid.slice('tmpl-'.length);
    const hit = list.find((m) => skuIdOf(m) === originId);
    if (hit) return hit;
  }
  const ranked = [...list].sort(compareFamilyAge);
  const best = ranked[0];
  const tied = ranked.filter((m) => compareFamilyAge(m, best) === 0);
  if (tied.length <= 1) return best;
  /** Same-time seed SKUs use random ids — keep the original listing, not a later pack. */
  return [...tied].sort((a, b) => retailOf(a) - retailOf(b))[0];
}

export function sortFamilyMembersOriginalFirst<T extends FamilyMemberRef>(
  members: T[],
): T[] {
  const list = Array.isArray(members) ? [...members] : [];
  const original = familyOriginalMember(list);
  if (!original) return list;
  const rest = list
    .filter((m) => m !== original)
    .sort(compareFamilyAge);
  return [original, ...rest];
}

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
  owner?: Product;
} {
  let bestBadge: string | undefined;
  let bestPromo: ProductPromotion | null | undefined;
  let bestOwner: Product | undefined;
  let bestScore = -1;
  for (const m of members) {
    const fromPromo = promotionBadge(m.promotion);
    const badge = (fromPromo || m.ribbon?.name || '').trim();
    if (!badge && !m.promotion) continue;
    const kind = m.promotion?.kind;
    let score = 1;
    if (kind === 'bogo') score = 4;
    else if (kind === 'percent_off' || kind === 'amount_off') score = 3;
    else if (/buy\s+\d+\s+get/i.test(badge) || /%\s*off|ks\s*off/i.test(badge)) {
      score = 3;
    }
    if (score > bestScore) {
      bestScore = score;
      bestBadge = badge || fromPromo;
      bestPromo = m.promotion;
      bestOwner = m.promotion?.kind && m.promotion.kind !== 'none' ? m : undefined;
    }
  }
  return { badge: bestBadge, promotion: bestPromo, owner: bestOwner };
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

function isBuyerVisibleStock(p: Product): boolean {
  if (p.sellWhenOutOfStock) return true;
  if (p.stock == null) return true;
  return Number(p.stock) > 0;
}

/** Prefer original/shared family photo over a unique new-variant shot. */
export function pickFamilyImageUrl(members: Product[]): string {
  const list = sortFamilyMembersOriginalFirst(members);
  const original = familyOriginalMember(list);
  const originalGallery = (original?.image_urls || [])
    .map((u) => String(u || '').trim())
    .find(Boolean);
  if (originalGallery) return originalGallery;
  for (const row of list) {
    const gallery = (row.image_urls || [])
      .map((u) => String(u || '').trim())
      .find(Boolean);
    if (gallery) return gallery;
  }
  const urls = list.map((m) => getProductImageUri(m)).filter(Boolean);
  if (!urls.length) return '';
  if (list.length <= 1) return urls[0]!;
  const counts = new Map<string, number>();
  for (const u of urls) counts.set(u, (counts.get(u) || 0) + 1);
  let best = urls[0]!;
  let bestN = 0;
  for (const [u, n] of counts) {
    if (n > bestN) {
      best = u;
      bestN = n;
    }
  }
  if (bestN > 1) return best;
  const originalPhoto = original ? getProductImageUri(original) : '';
  if (originalPhoto) return originalPhoto;
  return urls[0]!;
}

/**
 * One card per variant family (same as Marketplace grid).
 * Prefer the SKU that owns Buy X Get Y so add-to-cart hits the correct productId.
 * Out-of-stock SKUs are omitted unless sell-when-OOS is on.
 */
export function collapseVariantsForGrid(products: Product[]): Product[] {
  const order: string[] = [];
  const buckets = new Map<string, Product[]>();

  for (const p of products) {
    if (!isBuyerVisibleStock(p)) continue;
    const key = familyKey(p);
    if (!buckets.has(key)) {
      order.push(key);
      buckets.set(key, []);
    }
    buckets.get(key)!.push(p);
  }

  return order.map((key) => {
    const members = buckets.get(key)!;
    const deal = dealFromMembers(members);
    const prices = members
      .map((m) => retailKs(m) ?? Math.floor(Number(m.list_price) || 0))
      .filter((n) => n > 0);
    const priceMin = prices.length ? Math.min(...prices) : 0;
    const priceMax = prices.length ? Math.max(...prices) : 0;
    const byPrice = [...members].sort((a, b) => {
      const pa = retailKs(a) ?? Math.floor(Number(a.list_price) || 0);
      const pb = retailKs(b) ?? Math.floor(Number(b.list_price) || 0);
      return pa - pb;
    });
    const original = familyOriginalMember(members);
    const rep = deal.owner ?? original ?? byPrice[0] ?? members[0]!;
    const wholesaleDonor =
      wholesaleKs(rep) != null
        ? rep
        : members.find((m) => wholesaleKs(m) != null);
    const donorWs = wholesaleDonor ? wholesaleKs(wholesaleDonor) : null;
    const donorMin = wholesaleDonor ? wholesaleMinQtyOf(wholesaleDonor) : null;
    const stockSum = members.reduce(
      (s, m) => s + (m.stock == null ? 0 : Math.max(0, Number(m.stock) || 0)),
      0,
    );
    const anyUnknown = members.some((m) => m.stock == null);
    const familyImage = pickFamilyImageUrl(members);
    const image_url = familyImage || rep.image_url;
    const barcodes = Array.from(
      new Set(
        members
          .map((m) => String(m.barcode || '').trim())
          .filter(Boolean),
      ),
    );

    return withRibbon(
      {
        ...rep,
        barcode: String(rep.barcode || barcodes[0] || '').trim() || undefined,
        barcodes: barcodes.length ? barcodes : undefined,
        image_url,
        priceB2bKs: donorWs ?? rep.priceB2bKs,
        wholesaleMinQty: donorMin ?? rep.wholesaleMinQty,
        stock: members.length > 1 ? (anyUnknown ? undefined : stockSum) : rep.stock,
        /** Explicit true only — catalog-only (`false`) must stay For View. */
        canOrder: members.some((m) => m.canOrder === true),
        /** Family cards open options instead of adding a random sibling. */
        variantCount: members.length,
        familyPriceMinKs: priceMin || undefined,
        familyPriceMaxKs: priceMax || undefined,
        someSoldOut:
          members.length > 1 &&
          members.some((m) => m.stock != null && Number(m.stock) <= 0) &&
          members.some((m) => m.stock == null || Number(m.stock) > 0),
        promotion: deal.promotion ?? rep.promotion,
      },
      deal.badge || rep.ribbon?.name,
    );
  });
}
