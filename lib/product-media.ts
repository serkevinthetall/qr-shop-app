import { getProductImageUri, type Product } from '@/types/product';

export type ProductMediaSlide =
  | { type: 'image'; uri: string }
  | { type: 'video'; uri: string };

function clean(uri: string | undefined | null) {
  return String(uri || '').trim();
}

function pickFamilyCover(members: Product[]) {
  const urls = members.map((m) => getProductImageUri(m)).filter(Boolean);
  if (!urls.length) return '';
  if (members.length <= 1) return urls[0];
  const counts = new Map<string, number>();
  for (const u of urls) counts.set(u, (counts.get(u) || 0) + 1);
  let best = urls[0];
  let bestN = 0;
  for (const [u, n] of counts) {
    if (n > bestN) {
      best = u;
      bestN = n;
    }
  }
  return bestN > 1 ? best : urls[0];
}

export function productMediaSlides(
  sku: Product,
  siblings: Product[] = [],
): ProductMediaSlide[] {
  const family = siblings.length ? siblings : [sku];
  const stored = (sku.image_urls || []).map(clean).filter(Boolean);
  const familyCover = stored[0] || pickFamilyCover(family) || getProductImageUri(sku);
  const main = stored.length ? stored : familyCover ? [familyCover] : [];
  const variantPhoto = getProductImageUri(sku);
  const uniqueVariant =
    Boolean(variantPhoto) &&
    Boolean(familyCover) &&
    variantPhoto !== familyCover &&
    !main.includes(variantPhoto);
  const images = uniqueVariant
    ? [variantPhoto, ...main.filter((u) => u !== variantPhoto)]
    : main.length
      ? main
      : variantPhoto
        ? [variantPhoto]
        : [];
  const slides: ProductMediaSlide[] = images.map((uri) => ({ type: 'image', uri }));
  const video = clean(sku.video_url);
  if (video) slides.push({ type: 'video', uri: video });
  return slides;
}
