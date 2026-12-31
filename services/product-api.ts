import { getApiBaseUrl } from '@/constants/api';
import { apiRequest } from '@/services/api-client';
import { throwIfUnauthorized } from '@/services/auth-error';
import { getApiFallbackMessage } from '@/services/network-error';
import {
  platformErrorMessage,
  resolvePlatformMediaUrl,
  unwrapPlatformData,
} from '@/services/platform-envelope';
import { parseProductFoodInfo } from '@/lib/product-food-info';
import {
  collapseVariantsForGrid,
  sortFamilyMembersOriginalFirst,
} from '@/lib/product-family';
import {
  normalizePromotion,
  promotionBadge,
  promotionFromBadge,
  type ProductPromotion,
} from '@/lib/product-promotion';
import {
  DEALS,
  JUST_FOR_YOU,
  type Category,
  type CategorySelection,
  type Product,
} from '@/types/product';

/**
 * QR App product API — dedicated Platform routes under /api/app/catalog.
 * Retail by default; wholesale unit price when merchant allowed this user.
 */

type MallRow = Record<string, unknown>;

function mapAppProduct(row: MallRow): Product {
  const id = String(row.id || '');
  const shopId = String(row.shopId || '');
  const productId = String(row.productId || '');
  const name = String(row.name || '');
  const priceKs = Number(row.priceKs) || 0;
  const categoryId = String(row.categoryId || '').trim();
  const shopName = String(row.shopName || row.brand || '');
  const imageUrl = resolvePlatformMediaUrl(
    getApiBaseUrl(),
    String(row.imageUrl || ''),
  );
  const promotionRaw =
    row.promotion && typeof row.promotion === 'object' && !Array.isArray(row.promotion)
      ? normalizePromotion(row.promotion as ProductPromotion)
      : null;
  const promotionFromRow =
    promotionRaw && promotionRaw.kind !== 'none' ? promotionRaw : null;
  const promotionFromLegacyBadge = promotionFromBadge(
    row.badge ? String(row.badge) : '',
  );
  const promotion =
    promotionFromRow ||
    (promotionFromLegacyBadge.kind !== 'none' ? promotionFromLegacyBadge : null);
  const promoBadge = promotionBadge(promotion) || '';
  const apiBadge = row.badge ? String(row.badge).trim() : '';
  const badge = promoBadge || apiBadge;
  const stock =
    row.stock == null ? undefined : Math.max(0, Math.floor(Number(row.stock) || 0));
  const priceB2cKs =
    row.priceB2cKs != null && Number(row.priceB2cKs) > 0
      ? Number(row.priceB2cKs)
      : null;
  const wholesaleUnavailable = row.wholesaleUnavailable === true;
  const priceB2bKs =
    wholesaleUnavailable
      ? null
      : row.priceB2bKs != null && Number(row.priceB2bKs) > 0
        ? Number(row.priceB2bKs)
        : null;
  const compareAtKs =
    row.compareAtKs != null &&
    Number(row.compareAtKs) > 0 &&
    (priceB2cKs == null || Number(row.compareAtKs) > priceB2cKs)
      ? Number(row.compareAtKs)
      : null;
  const compareAtB2bKs =
    row.compareAtB2bKs != null &&
    Number(row.compareAtB2bKs) > 0 &&
    (priceB2bKs == null || Number(row.compareAtB2bKs) > priceB2bKs)
      ? Number(row.compareAtB2bKs)
      : null;
  const wholesaleMinQty =
    row.wholesaleMinQty != null && Number(row.wholesaleMinQty) > 1
      ? Number(row.wholesaleMinQty)
      : null;
  /** Prefer retail as list baseline when wholesale is qty-gated. */
  const listPrice =
    priceB2bKs != null && wholesaleMinQty != null && priceB2cKs != null
      ? priceB2cKs
      : priceKs;

  const templateId = row.templateId ? String(row.templateId) : undefined;
  const attributesRaw =
    row.attributes && typeof row.attributes === 'object' && !Array.isArray(row.attributes)
      ? (row.attributes as Record<string, unknown>)
      : null;
  const attributes = attributesRaw
    ? Object.fromEntries(
        Object.entries(attributesRaw)
          .filter(([, v]) => v != null && String(v).trim())
          .map(([k, v]) => [k, String(v)]),
      )
    : undefined;

  return {
    id,
    productId: productId || undefined,
    shopId: shopId || undefined,
    shopName: shopName || undefined,
    templateId,
    createdAt: row.createdAt ? String(row.createdAt) : undefined,
    attributes:
      attributes && Object.keys(attributes).length > 0 ? attributes : undefined,
    name,
    barcode: row.barcode ? String(row.barcode).trim() || undefined : undefined,
    list_price: listPrice,
    priceB2cKs,
    priceB2bKs,
    wholesaleUnavailable: wholesaleUnavailable || undefined,
    wholesaleMinQty,
    stock,
    sellWhenOutOfStock: row.sellWhenOutOfStock === true,
    canOrder: row.canOrder !== false,
    description_sale: false,
    categ_id: categoryId ? [categoryId, categoryId] : false,
    public_categ_ids: categoryId ? [categoryId] : [],
    tags: [],
    image_url: imageUrl || false,
    image_urls: Array.isArray(row.imageUrls)
      ? row.imageUrls
          .map((u) => resolvePlatformMediaUrl(getApiBaseUrl(), String(u || '')))
          .filter(Boolean)
      : undefined,
    video_url: row.videoUrl
      ? resolvePlatformMediaUrl(getApiBaseUrl(), String(row.videoUrl))
      : '',
    write_date: row.updatedAt ? String(row.updatedAt) : false,
    ribbon: badge
      ? {
          name: badge,
          bg_color: '#0d9488',
          text_color: '#ffffff',
          position: 'left',
          style: 'tag',
        }
      : null,
    compare_at: compareAtKs,
    compare_at_b2b: compareAtB2bKs,
    promotion,
    /** Prefer structured foodInfo; also accept foodInfoJson string from older payloads. */
    foodInfo:
      parseProductFoodInfo(row.foodInfo) ||
      parseProductFoodInfo(
        typeof row.foodInfoJson === 'string'
          ? (() => {
              try {
                return JSON.parse(row.foodInfoJson);
              } catch {
                return null;
              }
            })()
          : row.foodInfoJson,
      ),
  };
}

function mapCategory(row: MallRow): Category {
  const id = String(row.id || '');
  const name = String(row.nameMy || row.name || id);
  return {
    id,
    name,
    parent_id: false,
  };
}

function catalogRows(data: unknown): MallRow[] {
  if (Array.isArray(data)) return data as MallRow[];
  if (data && typeof data === 'object') {
    const products = (data as { products?: unknown }).products;
    if (Array.isArray(products)) return products as MallRow[];
  }
  return [];
}

/** Platform `/api/app/catalog` accepts up to 500 SKUs per page. */
const CATALOG_PAGE_SIZE = 500;
const CATALOG_MAX_PAGES = 50;

type CatalogQuery = {
  q?: string;
  categoryId?: string;
  shopId?: string;
  token?: string | null;
};

async function fetchAppCatalogRowsPage(
  params: CatalogQuery & { limit: number; page: number },
): Promise<{ rows: Product[]; hasMore: boolean }> {
  const qs = new URLSearchParams();
  qs.set('limit', String(params.limit));
  qs.set('page', String(params.page));
  if (params.q) qs.set('q', params.q);
  if (params.categoryId) qs.set('categoryId', params.categoryId);
  if (params.shopId) qs.set('shopId', params.shopId);

  const { response, data } = await apiRequest<unknown>(
    `/api/app/catalog?${qs.toString()}`,
    { token: params.token || undefined },
  );
  throwIfUnauthorized(response);
  if (!response.ok) {
    throw new Error(platformErrorMessage(data, getApiFallbackMessage('loadProducts')));
  }
  const payload = unwrapPlatformData<unknown>(data);
  const rows = catalogRows(payload).map(mapAppProduct);
  const meta =
    data && typeof data === 'object'
      ? (data as { meta?: { hasMore?: boolean } }).meta
      : undefined;
  const hasMore =
    meta?.hasMore != null
      ? Boolean(meta.hasMore) && rows.length > 0
      : rows.length >= params.limit;
  return { rows, hasMore };
}

async function fetchAppCatalogRowsRaw(params: {
  limit: number;
  page: number;
  q?: string;
  categoryId?: string;
  shopId?: string;
  token?: string | null;
}): Promise<Product[]> {
  const page = await fetchAppCatalogRowsPage(params);
  return page.rows;
}

/**
 * Load every matching SKU page, then collapse families once so the
 * home grid shows the full buyer catalog.
 */
async function fetchAllAppCatalogRows(params: CatalogQuery): Promise<Product[]> {
  const all: Product[] = [];
  const seen = new Set<string>();

  for (let page = 1; page <= CATALOG_MAX_PAGES; page += 1) {
    const chunk = await fetchAppCatalogRowsPage({
      ...params,
      limit: CATALOG_PAGE_SIZE,
      page,
    });
    for (const row of chunk.rows) {
      const id = String(row.id || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      all.push(row);
    }
    if (!chunk.hasMore) break;
  }

  return all;
}

async function fetchAppCatalogPage(params: CatalogQuery) {
  const rows = await fetchAllAppCatalogRows(params);
  return collapseVariantsForGrid(rows);
}

/** Uncollapsed sibling SKUs for wishlist / quick-view variant pick. */
export async function fetchVariantSiblings(
  product: Product,
  token?: string | null,
): Promise<Product[]> {
  const tid = String(product.templateId || '').trim();
  const shopId = String(product.shopId || '').trim();
  if (!tid) return [product];
  try {
    let rows = await fetchAllAppCatalogRows({
      shopId: shopId || undefined,
      token,
    });
    if (!rows.length && shopId) {
      const site = await fetchShopProductRows(shopId);
      rows = site.rows.map((row) =>
        mapAppProduct(mapShopProductRow(row, shopId, site.shopName)),
      );
    }
    const siblings = rows.filter(
      (p) =>
        String(p.templateId || '').trim() === tid &&
        (!shopId || String(p.shopId || '').trim() === shopId),
    );
    const buyable = siblings.filter(
      (p) =>
        p.sellWhenOutOfStock === true ||
        p.stock == null ||
        Number(p.stock) > 0,
    );
    const pool = buyable.length > 0 ? buyable : siblings;
    if (!pool.some((p) => p.id === product.id) && buyable.length === 0) {
      return sortFamilyMembersOriginalFirst([product, ...pool]);
    }
    return pool.length ? sortFamilyMembersOriginalFirst(pool) : [product];
  } catch {
    return [product];
  }
}

export async function fetchProducts(
  _limit = 200,
  _offset = 0,
  selection?: CategorySelection,
  token?: string | null,
) {
  if (selection === JUST_FOR_YOU || selection === DEALS) {
    return [];
  }

  const categoryId =
    typeof selection === 'string' &&
    selection &&
    selection !== JUST_FOR_YOU &&
    selection !== DEALS
      ? selection
      : undefined;

  return fetchAppCatalogPage({ categoryId, token });
}

export async function fetchProductsForShop(
  shopId: string,
  token?: string | null,
  _limit = 80,
) {
  const id = String(shopId || '').trim();
  if (!id) return [];
  return fetchAppCatalogPage({ shopId: id, token });
}

export type ShopStorefront = {
  id: string;
  name: string;
  tagline: string;
  logoUrl: string;
  coverUrl: string;
  phone: string;
  location: string;
  township: string;
  aboutText: string;
  websitePublished: boolean;
};

function mapShopMeta(row: MallRow, fallbackId: string): ShopStorefront {
  const id = String(row.id || fallbackId);
  return {
    id,
    name: String(row.name || ''),
    tagline: String(row.tagline || ''),
    logoUrl: resolvePlatformMediaUrl(getApiBaseUrl(), String(row.logoUrl || '')),
    coverUrl: resolvePlatformMediaUrl(getApiBaseUrl(), String(row.coverUrl || '')),
    phone: String(row.phone || row.phone2 || ''),
    location: String(row.location || ''),
    township: String(row.township || ''),
    aboutText: String(row.aboutText || ''),
    websitePublished: Boolean(row.websitePublished),
  };
}

type ShopProductsPayload = {
  shop?: MallRow;
  products?: MallRow[];
};

/**
 * Shop storefront: same published inventory as Marketplace `/s/:id`
 * (`GET /api/shops/:id/products`). Card + uses App channel (`sellOnApp` /
 * `canOrderApp`); Catalog-only SKUs stay visible without quick-add.
 * Falls back to `/api/app/catalog?shopId=` when the shop site isn't published.
 */
export async function fetchShopStorefront(
  shopId: string,
  token?: string | null,
): Promise<{ shop: ShopStorefront; products: Product[] }> {
  const id = String(shopId || '').trim();
  if (!id) {
    return {
      shop: {
        id: '',
        name: '',
        tagline: '',
        logoUrl: '',
        coverUrl: '',
        phone: '',
        location: '',
        township: '',
        aboutText: '',
        websitePublished: false,
      },
      products: [],
    };
  }

  const emptyShop = (): ShopStorefront => ({
    id,
    name: '',
    tagline: '',
    logoUrl: '',
    coverUrl: '',
    phone: '',
    location: '',
    township: '',
    aboutText: '',
    websitePublished: false,
  });

  const [metaRes, siteRes, appProducts] = await Promise.all([
    apiRequest<unknown>(`/api/shops/${encodeURIComponent(id)}`).catch(() => null),
    apiRequest<unknown>(`/api/shops/${encodeURIComponent(id)}/products`).catch(
      () => null,
    ),
    fetchAllAppCatalogRows({ shopId: id, token }).catch(() => [] as Product[]),
  ]);

  const meta =
    (metaRes && unwrapPlatformData<MallRow>(metaRes.data)) ||
    (siteRes &&
      unwrapPlatformData<ShopProductsPayload>(siteRes.data)?.shop) ||
    null;
  const shop = mapShopMeta(meta || {}, id);

  const sitePayload =
    siteRes && siteRes.response.ok
      ? unwrapPlatformData<ShopProductsPayload>(siteRes.data)
      : null;
  const siteRows = Array.isArray(sitePayload?.products) ? sitePayload!.products! : [];

  if (siteRows.length > 0) {
    /** Prefer Platform canOrderApp; else match app-catalog ids (sellOnApp). */
    const appIds = new Set<string>();
    for (const p of appProducts) {
      const pid = String(p.productId || '').trim();
      if (pid) appIds.add(pid);
      const raw = String(p.id || '');
      const sep = raw.indexOf('__');
      if (sep > 0) appIds.add(raw.slice(sep + 2));
      else if (raw) appIds.add(raw);
    }

    const mapped = siteRows.map((row) => {
      const productId = String(row.productId || row.id || '').trim();
      const compositeId = productId.includes('__')
        ? productId
        : `${id}__${productId}`;
      const canOrderApp =
        row.canOrderApp === true ||
        row.sellOnApp === true ||
        appIds.has(productId) ||
        appIds.has(String(row.id || ''));
      return mapAppProduct({
        ...row,
        id: compositeId,
        productId,
        shopId: id,
        shopName: shop.name || row.shopName || row.brand,
        brand: shop.name || row.brand,
        priceKs: row.priceB2cKs ?? row.priceKs,
        canOrder: canOrderApp,
      });
    });

    /** Shop website used to stop at 200 SKUs — keep any App catalog rows it dropped. */
    const seen = new Set(
      mapped.map((p) => String(p.productId || p.id || '').trim()).filter(Boolean),
    );
    for (const row of appProducts) {
      const pid = String(row.productId || '').trim();
      const raw = String(row.id || '').trim();
      const key = pid || (raw.includes('__') ? raw.slice(raw.indexOf('__') + 2) : raw);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      mapped.push(row);
    }

    return {
      shop: {
        ...shop,
        websitePublished: true,
        name: shop.name || String(sitePayload?.shop?.name || ''),
        logoUrl:
          shop.logoUrl ||
          resolvePlatformMediaUrl(
            getApiBaseUrl(),
            String(sitePayload?.shop?.logoUrl || ''),
          ),
        coverUrl:
          shop.coverUrl ||
          resolvePlatformMediaUrl(
            getApiBaseUrl(),
            String(sitePayload?.shop?.coverUrl || ''),
          ),
        tagline: shop.tagline || String(sitePayload?.shop?.tagline || ''),
      },
      products: collapseVariantsForGrid(mapped),
    };
  }

  return {
    shop: shop.name ? shop : { ...emptyShop(), ...shop },
    products: collapseVariantsForGrid(appProducts),
  };
}

async function fetchShopProductRows(shopId: string): Promise<{
  shopName: string;
  rows: MallRow[];
}> {
  const id = String(shopId || '').trim();
  if (!id) return { shopName: '', rows: [] };
  const { response, data } = await apiRequest<unknown>(
    `/api/shops/${encodeURIComponent(id)}/products`,
  ).catch(() => ({ response: { ok: false } as Response, data: null }));
  if (!response.ok) return { shopName: '', rows: [] };
  const payload = unwrapPlatformData<ShopProductsPayload>(data);
  return {
    shopName: String(payload?.shop?.name || ''),
    rows: Array.isArray(payload?.products) ? payload!.products! : [],
  };
}

function mapShopProductRow(row: MallRow, shopId: string, shopName: string, mallId?: string): MallRow {
  const productId = String(row.productId || row.id || '').trim();
  const id =
    mallId && mallId.includes('__')
      ? mallId
      : productId.includes('__')
        ? productId
        : `${shopId}__${productId}`;
  return {
    ...row,
    id,
    productId: productId.includes('__') ? productId.slice(productId.indexOf('__') + 2) : productId,
    shopId,
    shopName: shopName || row.shopName || row.brand,
    brand: shopName || row.brand,
    priceKs: row.priceB2cKs ?? row.priceKs,
  };
}

async function fetchShopProductFallback(
  mallId: string,
  shopOnly: string,
): Promise<MallRow | null> {
  const sep = mallId.indexOf('__');
  const shopId = shopOnly || (sep > 0 ? mallId.slice(0, sep) : '');
  const productId = sep > 0 ? mallId.slice(sep + 2) : mallId;
  if (!shopId || !productId) return null;
  const { shopName, rows } = await fetchShopProductRows(shopId);
  const row = rows.find((item) => {
    const id = String(item.id || '');
    const pid = String(item.productId || '');
    return id === mallId || id === productId || pid === productId;
  });
  if (!row) return null;
  return mapShopProductRow(
    row,
    shopId,
    shopName || String(row.shopName || row.brand || ''),
    mallId.includes('__') ? mallId : `${shopId}__${productId}`,
  );
}

export async function fetchProductById(
  id: string | number,
  token?: string | null,
  options?: { similarLimit?: number; shopId?: string | null },
) {
  const mallId = String(id || '').trim();
  const similarLimit = Math.max(0, Math.floor(Number(options?.similarLimit) || 0));
  const shopOnly = String(options?.shopId || '').trim();

  const { response, data } = await apiRequest<unknown>(
    `/api/app/catalog/${encodeURIComponent(mallId)}`,
    { token: token || undefined },
  );
  throwIfUnauthorized(response);
  let payload = response.ok ? unwrapPlatformData<MallRow>(data) : null;
  if (!payload) {
    const fromShop = await fetchShopProductFallback(mallId, shopOnly);
    if (fromShop) {
      payload = fromShop;
    } else if (!response.ok) {
      throw new Error(platformErrorMessage(data, getApiFallbackMessage('loadProduct')));
    } else {
      return { product: null as Product | null, similarProducts: [] as Product[] };
    }
  }

  const product = mapAppProduct(payload);
  if (similarLimit <= 0) {
    return { product, similarProducts: [] as Product[] };
  }

  /** mapAppProduct stores category on categ_id / public_categ_ids (not categoryId). */
  const categoryId = String(
    (Array.isArray(product.categ_id) ? product.categ_id[0] : '') ||
      product.public_categ_ids?.[0] ||
      '',
  ).trim();
  const tid = String(product.templateId || '').trim();
  const productShop = String(product.shopId || '').trim();
  const scopedShop = shopOnly || undefined;

  /** Drop this SKU and its own variant siblings so “Similar” is other products. */
  function notSelfOrVariant(item: Product) {
    if (item.id === product.id) return false;
    if (
      tid &&
      String(item.templateId || '').trim() === tid &&
      String(item.shopId || '').trim() === productShop
    ) {
      return false;
    }
    return true;
  }

  async function loadSimilarPool(opts: {
    categoryId?: string;
    shopId?: string;
  }) {
    const rows = await fetchAppCatalogRowsRaw({
      limit: Math.max(similarLimit + 24, 48),
      page: 1,
      categoryId: opts.categoryId,
      shopId: opts.shopId,
      token,
    });
    return collapseVariantsForGrid(rows.filter(notSelfOrVariant)).slice(
      0,
      similarLimit,
    );
  }

  try {
    /** 1) Same category (Marketplace-style). */
    let similarProducts =
      categoryId.length > 0
        ? await loadSimilarPool({ categoryId, shopId: scopedShop })
        : [];

    /**
     * 2) Variant families often leave same-category empty on App (only siblings
     *    share the category). Fall back to other products from the same shop.
     */
    if (!similarProducts.length && productShop) {
      similarProducts = await loadSimilarPool({
        shopId: scopedShop || productShop,
      });
    }

    return { product, similarProducts };
  } catch {
    return { product, similarProducts: [] as Product[] };
  }
}

export async function fetchCategories() {
  const { response, data } = await apiRequest<unknown>('/api/app/catalog/categories');
  if (!response.ok) {
    throw new Error(platformErrorMessage(data, getApiFallbackMessage('loadCategories')));
  }
  const payload = unwrapPlatformData<unknown>(data);
  const rows = Array.isArray(payload) ? (payload as MallRow[]) : [];
  return rows.map(mapCategory);
}

export async function searchProducts(
  query: string,
  selection?: CategorySelection,
  token?: string | null,
) {
  if (selection === JUST_FOR_YOU) {
    return [];
  }
  /** Deals is a client filter — search the full catalog, then filter locally. */
  const categoryId =
    typeof selection === 'string' &&
    selection &&
    selection !== JUST_FOR_YOU &&
    selection !== DEALS
      ? selection
      : undefined;
  return fetchAppCatalogPage({
    q: query.trim(),
    categoryId,
    token,
  });
}

export type ProductPriceRow = {
  id: string;
  list_price: number;
};

export type ProductPricesSnapshot = {
  unchanged: boolean;
  version: string;
  prices: ProductPriceRow[];
};

/** Platform has no price-delta endpoint — return empty so callers refresh catalog instead. */
export async function fetchProductPrices(
  _token?: string | null,
  _version?: string | null,
): Promise<ProductPricesSnapshot> {
  return {
    unchanged: true,
    version: String(Date.now()),
    prices: [],
  };
}
