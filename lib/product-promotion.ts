/**
 * Buyer-facing deal helpers (aligned with Merchant / Platform).
 * % / Ks off are baked into list_price + compare_at; BOGO needs payableQty.
 */

export type ProductPromotionKind = 'none' | 'percent_off' | 'amount_off' | 'bogo';

export type ProductPromotion = {
  kind: ProductPromotionKind;
  percent?: number;
  percentRetail?: number;
  percentWholesale?: number;
  amountKs?: number;
  amountRetailKs?: number;
  amountWholesaleKs?: number;
  buyQty?: number;
  getQty?: number;
  startsAt?: string;
  endsAt?: string;
};

function parseScheduleMs(raw?: string | null): number | null {
  if (!raw?.trim()) return null;
  const t = Date.parse(raw.trim());
  return Number.isFinite(t) ? t : null;
}

export function normalizePromotion(raw?: ProductPromotion | null): ProductPromotion {
  if (!raw || raw.kind === 'none') return { kind: 'none' };
  if (raw.kind === 'percent_off') {
    return {
      kind: 'percent_off',
      percent: Number(raw.percent) || undefined,
      percentRetail: Number(raw.percentRetail) || undefined,
      percentWholesale: Number(raw.percentWholesale) || undefined,
      startsAt: raw.startsAt,
      endsAt: raw.endsAt,
    };
  }
  if (raw.kind === 'amount_off') {
    return {
      kind: 'amount_off',
      amountKs: Number(raw.amountKs) || undefined,
      amountRetailKs: Number(raw.amountRetailKs) || undefined,
      amountWholesaleKs: Number(raw.amountWholesaleKs) || undefined,
      startsAt: raw.startsAt,
      endsAt: raw.endsAt,
    };
  }
  if (raw.kind === 'bogo') {
    return {
      kind: 'bogo',
      buyQty: Math.max(1, Math.floor(Number(raw.buyQty) || 1)),
      getQty: Math.max(1, Math.floor(Number(raw.getQty) || 1)),
      startsAt: raw.startsAt,
      endsAt: raw.endsAt,
    };
  }
  return { kind: 'none' };
}

export function isPromotionLive(
  promo?: ProductPromotion | null,
  now: Date = new Date(),
): boolean {
  const p = normalizePromotion(promo);
  if (p.kind === 'none') return false;
  const startMs = parseScheduleMs(p.startsAt);
  const endMs = parseScheduleMs(p.endsAt);
  if (startMs == null && endMs == null) return true;
  const t = now.getTime();
  if (startMs != null && t < startMs) return false;
  if (endMs != null && t > endMs) return false;
  return true;
}

export function promotionBadge(promo?: ProductPromotion | null): string | undefined {
  const p = normalizePromotion(promo);
  if (p.kind === 'none' || !isPromotionLive(p)) return undefined;
  if (p.kind === 'percent_off') {
    const r = Math.floor(Number(p.percentRetail ?? p.percent) || 0);
    const w = Math.floor(Number(p.percentWholesale) || 0);
    if (r >= 1 && w >= 1 && r !== w) return `${r}% / ${w}% OFF`;
    if (r >= 1 || w >= 1) return `${r >= 1 ? r : w}% OFF`;
    return undefined;
  }
  if (p.kind === 'amount_off') {
    const r = Math.floor(Number(p.amountRetailKs ?? p.amountKs) || 0);
    const w = Math.floor(Number(p.amountWholesaleKs) || 0);
    if (r >= 1 && w >= 1 && r !== w) {
      return `${r.toLocaleString()} / ${w.toLocaleString()} Ks OFF`;
    }
    const one = r >= 1 ? r : w;
    if (one >= 1) return `${one.toLocaleString()} Ks OFF`;
    return undefined;
  }
  if (p.kind === 'bogo') return `Buy ${p.buyQty} Get ${p.getQty}`;
  return undefined;
}

/** Parse "Buy 2 Get 1" style ribbons when structured promotion is missing. */
export function promotionFromBadge(badge?: string | null): ProductPromotion {
  const m = String(badge || '')
    .trim()
    .match(/^buy\s+(\d+)\s+get\s+(\d+)$/i);
  if (!m) return { kind: 'none' };
  return normalizePromotion({
    kind: 'bogo',
    buyQty: Math.max(1, Math.floor(Number(m[1]) || 1)),
    getQty: Math.max(1, Math.floor(Number(m[2]) || 1)),
  });
}

/** Prefer product.promotion; fall back to Buy X Get Y ribbon text. */
export function productPromotionOf(p: {
  promotion?: ProductPromotion | null;
  ribbon?: { name?: string | null } | null;
}): ProductPromotion {
  if (p.promotion && p.promotion.kind && p.promotion.kind !== 'none') {
    return normalizePromotion(p.promotion);
  }
  return promotionFromBadge(p.ribbon?.name);
}

/** True when the SKU should appear under the Deals chip. */
export function productHasDeal(p: {
  promotion?: ProductPromotion | null;
  ribbon?: { name?: string | null } | null;
  list_price?: number | null;
  compare_at?: number | null;
}): boolean {
  const promo = productPromotionOf(p);
  if (promo.kind !== 'none' && isPromotionLive(promo)) return true;
  const list = Number(p.list_price);
  const compare = Number(p.compare_at);
  if (Number.isFinite(list) && Number.isFinite(compare) && compare > list) {
    return true;
  }
  const ribbon = String(p.ribbon?.name || '').toLowerCase();
  if (
    ribbon === 'sale' ||
    ribbon === 'deal' ||
    ribbon.includes('%') ||
    ribbon.includes('off') ||
    /^buy\s+\d+\s+get\s+\d+$/i.test(ribbon)
  ) {
    return true;
  }
  return false;
}

/**
 * How many units the buyer pays for under Buy X Get Y (retail only).
 * Buy 2 Get 1 (get < buy): every 2 units, 1 is free → qty 2 pay 1; qty 4 pay 2.
 * Buy 1 Get 1 (get >= buy): extra free units → qty 2 pay 1; qty 4 pay 2.
 */
export function payableQty(
  qty: number,
  promo?: ProductPromotion | null,
  onWholesale = false,
): number {
  const n = Math.max(0, Math.floor(qty));
  const p = normalizePromotion(promo);
  if (p.kind !== 'bogo' || !isPromotionLive(p) || onWholesale) return n;
  const buy = Math.max(1, p.buyQty ?? 1);
  const get = Math.max(1, p.getQty ?? 1);
  if (get < buy) {
    const free = Math.floor(n / buy) * get;
    return Math.max(0, n - free);
  }
  const cycle = buy + get;
  const fullCycles = Math.floor(n / cycle);
  const rem = n % cycle;
  return fullCycles * buy + Math.min(rem, buy);
}

/** Units to unlock one free batch (Buy 2 Get 1 → 2; Buy 1 Get 1 → 2). */
export function bogoCycleQty(promo?: ProductPromotion | null): number | null {
  const p = normalizePromotion(promo);
  if (p.kind !== 'bogo' || !isPromotionLive(p)) return null;
  const buy = Math.max(1, p.buyQty ?? 1);
  const get = Math.max(1, p.getQty ?? 1);
  return get < buy ? buy : buy + get;
}

/**
 * Split cart qty into paid vs free for Buy X Get Y display.
 * Buy 2 Get 1 @ qty 2 → paid 1, free 1.
 * Buy 1 Get 1 @ qty 2 → paid 1, free 1.
 */
export function bogoCartSplit(
  qty: number,
  promo?: ProductPromotion | null,
  onWholesale = false,
): { paidQty: number; freeQty: number } {
  const n = Math.max(0, Math.floor(qty));
  const paid = payableQty(n, promo, onWholesale);
  return { paidQty: paid, freeQty: Math.max(0, n - paid) };
}
