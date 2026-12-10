import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { ProductQuickViewModal } from '@/components/products/product-quick-view-modal';
import type { Product } from '@/types/product';

export type ProductQuickViewOptions = {
  /** When set, similar products are limited to this shop’s catalog. */
  shopId?: string | null;
};

type ProductQuickViewState = {
  product: Product;
  shopId?: string;
} | null;

type ProductQuickViewContextValue = {
  openProductQuickView: (
    product: Product,
    options?: ProductQuickViewOptions,
  ) => void;
  closeProductQuickView: () => void;
};

const ProductQuickViewContext =
  createContext<ProductQuickViewContextValue | null>(null);

export function ProductQuickViewProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ProductQuickViewState>(null);

  const openProductQuickView = useCallback(
    (next: Product, options?: ProductQuickViewOptions) => {
      if (!next?.id) return;
      const shopId = String(options?.shopId || '').trim() || undefined;
      setState({ product: next, shopId });
    },
    [],
  );

  const closeProductQuickView = useCallback(() => setState(null), []);

  const value = useMemo(
    () => ({ openProductQuickView, closeProductQuickView }),
    [openProductQuickView, closeProductQuickView],
  );

  const scopeShopId = state?.shopId;

  return (
    <ProductQuickViewContext.Provider value={value}>
      {children}
      <ProductQuickViewModal
        product={state?.product ?? null}
        shopId={scopeShopId}
        onClose={closeProductQuickView}
        onOpenSimilar={(item) =>
          openProductQuickView(item, { shopId: scopeShopId })
        }
      />
    </ProductQuickViewContext.Provider>
  );
}

export function useProductQuickView() {
  const ctx = useContext(ProductQuickViewContext);
  if (!ctx) {
    throw new Error('useProductQuickView must be used within ProductQuickViewProvider');
  }
  return ctx;
}

export function useOptionalProductQuickView() {
  return useContext(ProductQuickViewContext);
}
