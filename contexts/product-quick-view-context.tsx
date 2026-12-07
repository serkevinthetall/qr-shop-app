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

type ProductQuickViewContextValue = {
  openProductQuickView: (product: Product) => void;
  closeProductQuickView: () => void;
};

const ProductQuickViewContext =
  createContext<ProductQuickViewContextValue | null>(null);

export function ProductQuickViewProvider({ children }: { children: ReactNode }) {
  const [product, setProduct] = useState<Product | null>(null);

  const openProductQuickView = useCallback((next: Product) => {
    if (!next?.id) return;
    setProduct(next);
  }, []);

  const closeProductQuickView = useCallback(() => setProduct(null), []);

  const value = useMemo(
    () => ({ openProductQuickView, closeProductQuickView }),
    [openProductQuickView, closeProductQuickView],
  );

  return (
    <ProductQuickViewContext.Provider value={value}>
      {children}
      <ProductQuickViewModal product={product} onClose={closeProductQuickView} />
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
