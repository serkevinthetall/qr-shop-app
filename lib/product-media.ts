import {
  familyOriginalMember,
  pickFamilyImageUrl,
  sortFamilyMembersOriginalFirst,
} from '@/lib/product-family';
import { getProductImageUri, type Product } from '@/types/product';

export type ProductMediaSlide =
  | { type: 'image'; uri: string }
  | { type: 'video'; uri: string };

function clean(uri: string | undefined | null) {
  return String(uri || '').trim();
}

function skuKey(p: Product | undefined) {
  const productId = String(p?.productId || '').trim();
  if (productId) return productId;
  const id = String(p?.id || '').trim();
  const sep = id.indexOf('__');
  return sep >= 0 ? id.slice(sep + 2) : id;
}

function isChosenVariant(
  sku: Product,
  original: Product | undefined,
  family: Product[],
) {
  if (family.length <= 1 || !original) return false;
  return skuKey(sku) !== skuKey(original);
}

export function productMediaSlides(
  sku: Product,
  siblings: Product[] = [],
): ProductMediaSlide[] {
  const family = sortFamilyMembersOriginalFirst(siblings.length ? siblings : [sku]);
  const original = familyOriginalMember(family);
  const stored = (sku.image_urls || []).map(clean).filter(Boolean);
  const originalStored = (original?.image_urls || []).map(clean).filter(Boolean);
  const familyCover =
    originalStored[0] ||
    stored[0] ||
    pickFamilyImageUrl(family) ||
    getProductImageUri(original || sku);
  const main = originalStored.length
    ? originalStored
    : stored.length
      ? stored
      : familyCover
        ? [familyCover]
        : [];
  const variantPhoto = getProductImageUri(sku);
  const chosen = isChosenVariant(sku, original, family);
  /** Other variant: only that SKU photo. Main variant / product open: main gallery. */
  const images = chosen
    ? variantPhoto
      ? [variantPhoto]
      : main
    : main.length
      ? main
      : variantPhoto
        ? [variantPhoto]
        : [];
  const slides: ProductMediaSlide[] = [];
  if (!chosen) {
    const video =
      clean(sku.video_url) ||
      clean(original?.video_url) ||
      family.map((row) => clean(row.video_url)).find(Boolean) ||
      '';
    if (video) slides.push({ type: 'video', uri: video });
  }
  slides.push(...images.map((uri) => ({ type: 'image' as const, uri })));
  return slides;
}
