import { getApiBaseUrl } from '@/constants/api';
import type { ProductFoodInfo } from '@/lib/product-food-info';
import {
  payableQty,
  productPromotionOf,
  type ProductPromotion,
} from '@/lib/product-promotion';
import { resolvePlatformMediaUrl } from '@/services/platform-envelope';

export type { ProductFoodInfo };
export type { ProductPromotion };

export type CategoryRef = [string, string] | false;

export type ProductRibbon = {
  name: string;
  bg_color: string;
  text_color: string;
  position: 'left' | 'right';
  style: 'ribbon' | 'tag';
};

export type Product = {
  /** Mall composite id: shopId__productId */
  id: string;
  /** Underlying SKU id (without shop prefix). */
  productId?: string;
  shopId?: string;
  shopName?: string;
  /** Variant family id — siblings share this. */
  templateId?: string;
  createdAt?: string;
  /** Collapsed grid family size (>1 → card + opens options). */
  variantCount?: number;
  /** Family retail range on collapsed cards (Marketplace parity). */
  familyPriceMinKs?: number;
  familyPriceMaxKs?: number;
  /** Soft badge when some sibling options are sold out. */
  someSoldOut?: boolean;
  /** Color / size / … — wishlist + picker use SKU-level attrs. */
  attributes?: Record<string, string>;
  name: string;
  /** Merchant SKU barcode — search matches this as well as name. */
  barcode?: string;
  /** Sibling barcodes when the grid collapses a variant family. */
  barcodes?: string[];
  list_price: number;
  /** Retail unit when API also exposes wholesale for this viewer. */
  priceB2cKs?: number | null;
  priceB2bKs?: number | null;
  /**
   * Price-list SKU with no list wholesale for this phone —
   * cards show “Wholesale not available” (no shared B2B fallback).
   */
  wholesaleUnavailable?: boolean;
  wholesaleMinQty?: number | null;
  stock?: number;
  /** Stay buyable at stock 0 (Odoo-style sell out of stock). */
  sellWhenOutOfStock?: boolean;
  canOrder?: boolean;
  description_sale?: string | false;
  description?: string | false;
  description_ecommerce?: string | false;
  website_description?: string | false;
  categ_id: CategoryRef;
  public_categ_ids?: string[];
  /** Unused on Platform — kept for older UI helpers. */
  tags?: string[];
  image_url?: string | false;
  image_urls?: string[];
  video_url?: string;
  image_1920?: string | false;
  write_date?: string | false;
  ribbon?: ProductRibbon | null;
  /** Retail list price (kyats) for strikethrough when on deal. */
  compare_at?: number | null;
  /** Wholesale list price (kyats) for strikethrough when on deal. */
  compare_at_b2b?: number | null;
  /** Live deal from Platform (BOGO / % / Ks off). */
  promotion?: ProductPromotion | null;
  /** Optional food information sheet when merchant enabled it. */
  foodInfo?: ProductFoodInfo;
};

/** Sentinel for the Just for you category chip (hidden without membership). */
export const JUST_FOR_YOU = 'just_for_you' as const;
/** Sentinel for the Deals chip (hidden when no live deals in the catalog). */
export const DEALS = 'deals' as const;
export type CategorySelection = string | null | typeof JUST_FOR_YOU | typeof DEALS;

export type Category = {
  id: string;
  name: string;
  parent_id: CategoryRef;
};

export function productMatchesPartnerTags(product: Pick<Product, 'tags'>, partnerTags: string[]) {
  if (!partnerTags.length) {
    return false;
  }

  const productTags = (product.tags ?? []).map((tag) => tag.trim().toLowerCase()).filter(Boolean);

  if (!productTags.length) {
    return false;
  }

  return partnerTags.some((tag) => productTags.includes(tag.trim().toLowerCase()));
}

export function getCategoryName(categId: CategoryRef) {
  return Array.isArray(categId) ? categId[1] : '';
}

export function getCategoryId(categId: CategoryRef) {
  return Array.isArray(categId) ? categId[0] : null;
}

export function formatPrice(price: number) {
  return `${price.toLocaleString()} Ks`;
}

const MYANMAR_DIGITS = ['၀', '၁', '၂', '၃', '၄', '၅', '၆', '၇', '၈', '၉'] as const;

/** Card count: `20` or `၂၀`. */
export function formatCardNumber(value: number, language: string) {
  const western = Math.round(Number(value) || 0).toLocaleString('en-US');
  if (language !== 'my') return western;
  return western.replace(/[0-9]/g, (d) => MYANMAR_DIGITS[Number(d)] ?? d);
}

/** Card money label: `15,300 Ks` or `၁၅,၃၀၀ ကျပ်`. */
export function formatCardPrice(price: number, language: string) {
  return language === 'my'
    ? `${formatCardNumber(price, language)} ကျပ်`
    : `${formatCardNumber(price, language)} Ks`;
}

type PricedProduct = Pick<
  Product,
  | 'list_price'
  | 'priceB2cKs'
  | 'priceB2bKs'
  | 'wholesaleUnavailable'
  | 'wholesaleMinQty'
  | 'compare_at'
  | 'compare_at_b2b'
  | 'promotion'
>;

export function retailKs(product: PricedProduct): number | null {
  if (product.priceB2cKs != null && product.priceB2cKs > 0) {
    return Math.floor(product.priceB2cKs);
  }
  if (product.wholesaleUnavailable) {
    return product.list_price > 0 ? Math.floor(product.list_price) : null;
  }
  if (product.priceB2bKs == null || product.priceB2bKs <= 0) {
    return product.list_price > 0 ? Math.floor(product.list_price) : null;
  }
  return null;
}

export function wholesaleKs(product: PricedProduct): number | null {
  if (product.wholesaleUnavailable) return null;
  if (product.priceB2bKs != null && product.priceB2bKs > 0) {
    return Math.floor(product.priceB2bKs);
  }
  return null;
}

/** Min qty to unlock wholesale; null when not qty-gated. */
export function wholesaleMinQtyOf(product: PricedProduct): number | null {
  if (wholesaleKs(product) == null) return null;
  if (product.wholesaleMinQty != null && product.wholesaleMinQty > 1) {
    return Math.floor(product.wholesaleMinQty);
  }
  return null;
}

/**
 * Wholesale only when qty ≥ min (matches Platform resolveUnitPrice).
 * No min + wholesale access → wholesale unit. Else retail.
 */
export function unitPriceForQty(product: PricedProduct, qty: number): number {
  const q = Math.max(1, Math.floor(Number(qty) || 1));
  const wholesale = wholesaleKs(product);
  const min = wholesaleMinQtyOf(product);
  const retail = retailKs(product);

  if (wholesale != null && min != null && q >= min) return wholesale;
  if (wholesale != null && min == null) return wholesale;
  if (retail != null) return retail;
  return wholesale ?? Math.max(0, Math.floor(product.list_price || 0));
}

function onWholesaleAtQty(product: PricedProduct, qty: number): boolean {
  const wholesale = wholesaleKs(product);
  const min = wholesaleMinQtyOf(product);
  const q = Math.max(1, Math.floor(Number(qty) || 1));
  if (wholesale == null) return false;
  if (min != null) return q >= min;
  return true;
}

/**
 * Merchandise line total after Buy X Get Y (pay for fewer units).
 * % / Ks off are already baked into the unit price.
 */
export function lineTotalForQty(product: PricedProduct, qty: number): number {
  const q = Math.max(0, Math.floor(Number(qty) || 0));
  const unit = unitPriceForQty(product, Math.max(1, q));
  const pay = payableQty(
    q,
    productPromotionOf(product),
    onWholesaleAtQty(product, Math.max(1, q)),
  );
  return unit * pay;
}

/** Active channel label for the current qty. */
export function priceChannelLabel(
  product: PricedProduct,
  t: (key: string, params?: Record<string, string | number>) => string,
  qty = 1,
): string {
  const wholesale = wholesaleKs(product);
  const min = wholesaleMinQtyOf(product);
  const q = Math.max(1, Math.floor(Number(qty) || 1));

  if (wholesale != null && min != null && q >= min) {
    return t('products.wholesaleAndAbove', { n: min });
  }
  if (wholesale != null && min == null) {
    return t('products.wholesale');
  }
  return t('products.retail');
}

/** Hint when wholesale exists but qty is below the min. */
export function wholesaleQtyHint(
  product: PricedProduct,
  qty: number,
  t: (key: string, params?: Record<string, string | number>) => string,
): string | null {
  const wholesale = wholesaleKs(product);
  const min = wholesaleMinQtyOf(product);
  if (wholesale == null || min == null) return null;
  const q = Math.max(0, Math.floor(Number(qty) || 0));
  if (q >= min) return t('products.wholesaleApplied', { n: min });
  return t('products.wholesaleBuyMore', { n: min });
}

/**
 * List price to strikethrough for the active channel at this qty.
 * Retail deal → compare_at; wholesale deal → compare_at_b2b.
 */
export function compareAtForQty(product: PricedProduct, qty: number): number | null {
  const unit = unitPriceForQty(product, qty);
  const wholesale = wholesaleKs(product);
  const min = wholesaleMinQtyOf(product);
  const q = Math.max(1, Math.floor(Number(qty) || 1));
  const onWholesale =
    wholesale != null && ((min != null && q >= min) || min == null);

  if (onWholesale) {
    const list =
      product.compare_at_b2b != null && Number(product.compare_at_b2b) > 0
        ? Math.floor(Number(product.compare_at_b2b))
        : null;
    return list != null && list > unit ? list : null;
  }

  const list =
    product.compare_at != null && Number(product.compare_at) > 0
      ? Math.floor(Number(product.compare_at))
      : null;
  return list != null && list > unit ? list : null;
}

function getImageVersion(writeDate?: string | false) {
  if (!writeDate || typeof writeDate !== 'string') {
    return '0';
  }

  return encodeURIComponent(writeDate.replace(/[^0-9]/g, '') || '0');
}

export function getProductImageUri(
  product: Pick<Product, 'id' | 'image_url' | 'image_1920' | 'write_date'>,
) {
  if (product.image_url) {
    const url = String(product.image_url).trim();
    return resolvePlatformMediaUrl(getApiBaseUrl(), url);
  }

  if (product.image_1920) {
    return `data:image/png;base64,${product.image_1920}`;
  }

  return '';
}

export function getProductImageCacheKey(product: Pick<Product, 'id' | 'write_date'>) {
  return `product-${product.id}-${getImageVersion(product.write_date)}`;
}
