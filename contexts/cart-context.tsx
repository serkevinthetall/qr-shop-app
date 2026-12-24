import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import {
  deliveryFeeToProduct,
  isDeliveryCartProduct,
} from '@/services/delivery-fee-api';
import type { Product } from '@/types/product';
import { lineTotalForQty, unitPriceForQty } from '@/types/product';

const CART_KEY = 'qr-app-cart';

export type CartItem = {
  product: Product;
  quantity: number;
};

export type CartShopGroup = {
  shopId: string;
  shopName: string;
  items: CartItem[];
  itemCount: number;
  subtotal: number;
};

type CartContextValue = {
  items: CartItem[];
  /** Product lines only (Delivery is shown in the cart summary, not the list). */
  productItems: CartItem[];
  /** Cart lines grouped by merchant (multi-shop allowed; checkout is one group). */
  shopGroups: CartShopGroup[];
  totalItems: number;
  totalAmount: number;
  deliveryFeeAmount: number;
  /** True while a delivery-fee quote request is in flight. */
  isDeliveryFeeLoading: boolean;
  addToCart: (product: Product, quantity?: number) => void;
  removeFromCart: (productId: string | number) => void;
  updateQuantity: (productId: string | number, quantity: number) => void;
  clearCart: () => void;
  /** After one-shop checkout — leave other merchants in the cart. */
  removeShopFromCart: (shopId: string) => void;
  syncPricesFromProducts: (products: Product[]) => void;
  /** Refresh Delivery line from main address or a specific checkout branch. */
  syncDeliveryFee: (options?: {
    addressId?: string | null;
    zip?: string;
    shopId?: string | null;
    /** When pickup, strip Delivery line (fee always free). */
    mode?: 'delivery' | 'pickup' | 'express';
  }) => Promise<void>;
};

export function shopIdOfProduct(product: Product): string {
  const direct = String(product.shopId || '').trim();
  if (direct) return direct;
  const raw = String(product.id || '');
  const idx = raw.indexOf('__');
  return idx > 0 ? raw.slice(0, idx) : '';
}

const CartContext = createContext<CartContextValue | null>(null);

function withoutDelivery(items: CartItem[]) {
  return items.filter((item) => !isDeliveryCartProduct(item.product));
}

function shopIdOf(product: Product): string {
  return shopIdOfProduct(product);
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user, token } = useAuth();
  const [items, setItems] = useState<CartItem[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [isDeliveryFeeLoading, setIsDeliveryFeeLoading] = useState(false);
  const wasLoggedIn = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(CART_KEY)
      .then((stored) => {
        if (stored) {
          setItems(JSON.parse(stored) as CartItem[]);
        }
      })
      .finally(() => setIsReady(true));
  }, []);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    AsyncStorage.setItem(CART_KEY, JSON.stringify(items));
  }, [items, isReady]);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    if (wasLoggedIn.current && !user) {
      setItems([]);
    }

    wasLoggedIn.current = !!user;
  }, [user, isReady]);

  const itemsRef = useRef(items);
  itemsRef.current = items;

  const syncDeliveryFee = useCallback(
    async (
      options: {
        addressId?: string | null;
        zip?: string;
        shopId?: string | null;
        mode?: 'delivery' | 'pickup' | 'express';
      } = {},
    ) => {
      if (options.mode === 'pickup') {
        setIsDeliveryFeeLoading(false);
        setItems((current) => withoutDelivery(current));
        return;
      }

      setIsDeliveryFeeLoading(true);
      try {
        const products = withoutDelivery(itemsRef.current);
        const focusShop = String(options.shopId || '').trim();
        const shopIds = [
          ...new Set(
            products
              .map((item) => shopIdOf(item.product))
              .filter((id) => id && (!focusShop || id === focusShop)),
          ),
        ];
        if (!shopIds.length || !token) {
          setItems((current) => withoutDelivery(current));
          return;
        }

        let townshipId = String(options.zip || '').trim();
        if (!townshipId) {
          const { fetchAddresses } = await import('@/services/address-api');
          const addresses = await fetchAddresses(token);
          const selected = options.addressId
            ? addresses.find((a) => String(a.id) === String(options.addressId))
            : addresses.find((a) => a.isDefault) || addresses[0];
          townshipId = String(selected?.zip || '').trim();
        }
        if (!townshipId) {
          setItems((current) => withoutDelivery(current));
          return;
        }

        const { fetchShopDeliveryQuote } = await import('@/services/shop-delivery-api');
        const quotes = await Promise.all(
          shopIds.map((id) =>
            fetchShopDeliveryQuote(id, townshipId).catch(() => null),
          ),
        );
        const feeKs = quotes.reduce((sum, q) => {
          if (!q) return sum;
          if (options.mode === 'express') {
            if (!q.canExpress || q.expressFeeKs == null) return sum;
            return sum + Math.max(0, Number(q.expressFeeKs) || 0);
          }
          if (q.canDelivery && q.deliveryFeeKs != null) {
            return sum + Math.max(0, Number(q.deliveryFeeKs) || 0);
          }
          if (q.canExpress && q.expressFeeKs != null) {
            return sum + Math.max(0, Number(q.expressFeeKs) || 0);
          }
          return sum;
        }, 0);

        const feeProduct = deliveryFeeToProduct({
          template_id: '__delivery_fee__',
          product_id: '__delivery_fee__',
          name: 'Delivery',
          list_price: feeKs,
          postal: townshipId,
        });

        setItems((current) => {
          const base = withoutDelivery(current);
          if (!base.length) return [];
          if (feeKs <= 0) return base;
          return [...base, { product: feeProduct, quantity: 1 }];
        });
      } catch {
        setItems((current) => withoutDelivery(current));
      } finally {
        setIsDeliveryFeeLoading(false);
      }
    },
    [token],
  );

  const addToCart = useCallback(
    (product: Product, quantity = 1) => {
      if (isDeliveryCartProduct(product)) {
        return;
      }

      let shouldSyncFee = false;
      const addQty = Math.max(1, Math.floor(Number(quantity) || 1));

      setItems((current) => {
        const existing = current.find(
          (item) => String(item.product.id) === String(product.id),
        );
        const nextQty = existing
          ? existing.quantity + addQty
          : addQty;
        const capped =
          product.sellWhenOutOfStock || product.stock == null
            ? nextQty
            : Math.min(nextQty, Math.max(0, Math.floor(Number(product.stock) || 0)));
        if (capped <= 0) {
          return current;
        }
        const next = existing
          ? current.map((item) =>
              String(item.product.id) === String(product.id)
                ? { ...item, quantity: capped, product }
                : item,
            )
          : [...current, { product, quantity: capped }];

        shouldSyncFee = withoutDelivery(next).length > 0;
        return next;
      });

      if (shouldSyncFee) {
        void syncDeliveryFee();
      }
    },
    [syncDeliveryFee],
  );

  const removeFromCart = useCallback((productId: string | number) => {
    setItems((current) => {
      const next = current.filter(
        (item) => String(item.product.id) !== String(productId),
      );
      const productsLeft = withoutDelivery(next);

      // If user removed the last real product, drop delivery too.
      if (!productsLeft.length) {
        return [];
      }

      return next;
    });
  }, []);

  const updateQuantity = useCallback((productId: string | number, quantity: number) => {
    setItems((current) => {
      const target = current.find(
        (item) => String(item.product.id) === String(productId),
      );

      if (target && isDeliveryCartProduct(target.product)) {
        // Delivery qty is always 1; quantity <= 0 removes it (user dismissed preview).
        if (quantity <= 0) {
          return current.filter(
            (item) => String(item.product.id) !== String(productId),
          );
        }

        return current;
      }

      if (quantity <= 0) {
        const next = current.filter(
          (item) => String(item.product.id) !== String(productId),
        );
        return withoutDelivery(next).length ? next : [];
      }

      return current.map((item) =>
        String(item.product.id) === String(productId) ? { ...item, quantity } : item,
      );
    });
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const removeShopFromCart = useCallback((shopId: string) => {
    const target = String(shopId || '').trim();
    if (!target) return;
    setItems((current) => {
      const next = current.filter(
        (item) =>
          isDeliveryCartProduct(item.product) || shopIdOf(item.product) !== target,
      );
      return withoutDelivery(next).length ? next : [];
    });
  }, []);

  const syncPricesFromProducts = useCallback((products: Product[]) => {
    if (!products.length) {
      return;
    }

    const priceById = new Map(products.map((product) => [product.id, product]));

    setItems((current) => {
      let changed = false;

      const next = current.map((item) => {
        if (isDeliveryCartProduct(item.product)) {
          return item;
        }

        const updated = priceById.get(item.product.id);

        if (
          !updated ||
          (updated.list_price === item.product.list_price &&
            updated.priceB2cKs === item.product.priceB2cKs &&
            updated.priceB2bKs === item.product.priceB2bKs &&
            updated.wholesaleMinQty === item.product.wholesaleMinQty &&
            updated.compare_at === item.product.compare_at &&
            updated.compare_at_b2b === item.product.compare_at_b2b &&
            updated.ribbon?.name === item.product.ribbon?.name &&
            JSON.stringify(updated.promotion ?? null) ===
              JSON.stringify(item.product.promotion ?? null) &&
            updated.stock === item.product.stock &&
            updated.sellWhenOutOfStock === item.product.sellWhenOutOfStock &&
            updated.canOrder === item.product.canOrder)
        ) {
          return item;
        }

        changed = true;
        return {
          ...item,
          product: {
            ...item.product,
            list_price: updated.list_price,
            priceB2cKs: updated.priceB2cKs,
            priceB2bKs: updated.priceB2bKs,
            wholesaleMinQty: updated.wholesaleMinQty,
            compare_at: updated.compare_at,
            compare_at_b2b: updated.compare_at_b2b,
            ribbon: updated.ribbon,
            promotion: updated.promotion,
            stock: updated.stock,
            sellWhenOutOfStock: updated.sellWhenOutOfStock,
            canOrder: updated.canOrder,
          },
        };
      });

      return changed ? next : current;
    });
  }, []);

  const totalItems = useMemo(
    () =>
      items.reduce(
        (sum, item) => (isDeliveryCartProduct(item.product) ? sum : sum + item.quantity),
        0,
      ),
    [items],
  );

  const productItems = useMemo(() => withoutDelivery(items), [items]);

  const shopGroups = useMemo((): CartShopGroup[] => {
    const order: string[] = [];
    const map = new Map<string, CartShopGroup>();
    for (const item of productItems) {
      const shopId = shopIdOf(item.product) || 'unknown';
      const shopName = String(item.product.shopName || '').trim() || shopId;
      let group = map.get(shopId);
      if (!group) {
        group = { shopId, shopName, items: [], itemCount: 0, subtotal: 0 };
        map.set(shopId, group);
        order.push(shopId);
      }
      group.items.push(item);
      group.itemCount += item.quantity;
      group.subtotal += lineTotalForQty(item.product, item.quantity);
    }
    return order.map((id) => map.get(id)!);
  }, [productItems]);

  const deliveryFeeAmount = useMemo(() => {
    const delivery = items.find((item) => isDeliveryCartProduct(item.product));
    if (!delivery) {
      return 0;
    }
    return Number(delivery.product.list_price) * Number(delivery.quantity || 1) || 0;
  }, [items]);

  const totalAmount = useMemo(
    () =>
      items.reduce((sum, item) => {
        if (isDeliveryCartProduct(item.product)) {
          return sum + item.product.list_price * item.quantity;
        }
        return sum + lineTotalForQty(item.product, item.quantity);
      }, 0),
    [items],
  );

  const value = useMemo(
    () => ({
      items,
      productItems,
      shopGroups,
      totalItems,
      totalAmount,
      deliveryFeeAmount,
      isDeliveryFeeLoading,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      removeShopFromCart,
      syncPricesFromProducts,
      syncDeliveryFee,
    }),
    [
      items,
      productItems,
      shopGroups,
      totalItems,
      totalAmount,
      deliveryFeeAmount,
      isDeliveryFeeLoading,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      removeShopFromCart,
      syncPricesFromProducts,
      syncDeliveryFee,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }

  return context;
}
