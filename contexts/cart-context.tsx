import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/contexts/auth-context';
import {
  deliveryFeeToProduct,
  isDeliveryCartProduct,
} from '@/services/delivery-fee-api';
import type { Product } from '@/types/product';
import { unitPriceForQty } from '@/types/product';

const CART_KEY = 'qr-app-cart';

export type CartItem = {
  product: Product;
  quantity: number;
};

export type AddToCartResult = {
  ok: true;
  /** True when cart was cleared of another shop so this SKU could be added. */
  switchedShop: boolean;
  previousShopName?: string;
};

type CartContextValue = {
  items: CartItem[];
  /** Product lines only (Delivery is shown in the cart summary, not the list). */
  productItems: CartItem[];
  /** Active cart shop (one shop at a time). */
  cartShopId: string;
  cartShopName: string;
  totalItems: number;
  totalAmount: number;
  deliveryFeeAmount: number;
  /** True while a delivery-fee quote request is in flight. */
  isDeliveryFeeLoading: boolean;
  addToCart: (product: Product, quantity?: number) => AddToCartResult;
  removeFromCart: (productId: string | number) => void;
  updateQuantity: (productId: string | number, quantity: number) => void;
  clearCart: () => void;
  syncPricesFromProducts: (products: Product[]) => void;
  /** Refresh Delivery line from main address or a specific checkout branch. */
  syncDeliveryFee: (options?: {
    addressId?: string | null;
    zip?: string;
    /** When pickup, strip Delivery line (fee always free). */
    mode?: 'delivery' | 'pickup';
  }) => Promise<void>;
};

const CartContext = createContext<CartContextValue | null>(null);

function withoutDelivery(items: CartItem[]) {
  return items.filter((item) => !isDeliveryCartProduct(item.product));
}

function shopIdOf(product: Product): string {
  const direct = String(product.shopId || '').trim();
  if (direct) return direct;
  const raw = String(product.id || '');
  const idx = raw.indexOf('__');
  return idx > 0 ? raw.slice(0, idx) : '';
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
        if (!stored) return;
        const parsed = JSON.parse(stored) as CartItem[];
        /** One shop per cart — keep the first shop if an old multi-shop cart was saved. */
        const products = withoutDelivery(parsed);
        const keepShop = products.map((item) => shopIdOf(item.product)).find(Boolean) || '';
        if (!keepShop) {
          setItems(parsed);
          return;
        }
        setItems(
          parsed.filter(
            (item) =>
              isDeliveryCartProduct(item.product) || shopIdOf(item.product) === keepShop,
          ),
        );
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
        const shopIds = [
          ...new Set(products.map((item) => shopIdOf(item.product)).filter(Boolean)),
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
          if (!q?.canDelivery || q.deliveryFeeKs == null) return sum;
          return sum + Math.max(0, Number(q.deliveryFeeKs) || 0);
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
    (product: Product, quantity = 1): AddToCartResult => {
      if (isDeliveryCartProduct(product)) {
        return { ok: true, switchedShop: false };
      }

      const products = withoutDelivery(itemsRef.current);
      const nextShop = shopIdOf(product);
      const existingShop = products.map((item) => shopIdOf(item.product)).find(Boolean) || '';
      const previousShopName =
        products.find((item) => shopIdOf(item.product) === existingShop)?.product.shopName ||
        undefined;
      const switchedShop = Boolean(
        existingShop && nextShop && existingShop !== nextShop && products.length > 0,
      );

      let shouldSyncFee = false;

      setItems((current) => {
        const base = switchedShop ? [] : withoutDelivery(current);
        const existing = base.find(
          (item) => String(item.product.id) === String(product.id),
        );
        const next = existing
          ? base.map((item) =>
              String(item.product.id) === String(product.id)
                ? { ...item, quantity: item.quantity + quantity }
                : item,
            )
          : [...base, { product, quantity }];

        shouldSyncFee = next.length > 0;
        return next;
      });

      if (shouldSyncFee) {
        void syncDeliveryFee();
      }

      return {
        ok: true,
        switchedShop,
        previousShopName: switchedShop ? previousShopName : undefined,
      };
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
            updated.wholesaleMinQty === item.product.wholesaleMinQty)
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

  const cartShopId = useMemo(() => {
    for (const item of productItems) {
      const id = shopIdOf(item.product);
      if (id) return id;
    }
    return '';
  }, [productItems]);

  const cartShopName = useMemo(() => {
    if (!cartShopId) return '';
    return (
      productItems.find((item) => shopIdOf(item.product) === cartShopId)?.product.shopName ||
      ''
    );
  }, [cartShopId, productItems]);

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
        return sum + unitPriceForQty(item.product, item.quantity) * item.quantity;
      }, 0),
    [items],
  );

  const value = useMemo(
    () => ({
      items,
      productItems,
      cartShopId,
      cartShopName,
      totalItems,
      totalAmount,
      deliveryFeeAmount,
      isDeliveryFeeLoading,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      syncPricesFromProducts,
      syncDeliveryFee,
    }),
    [
      items,
      productItems,
      cartShopId,
      cartShopName,
      totalItems,
      totalAmount,
      deliveryFeeAmount,
      isDeliveryFeeLoading,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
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
