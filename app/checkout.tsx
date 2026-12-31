import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
      findNodeHandle,
    Image,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    UIManager,
    View,
} from 'react-native';
import { showAlert } from '@/utils/show-alert';
import { Button } from 'react-native-paper';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { CelebrationBurst } from '@/components/celebration-burst';
import {
    FulfillmentCheckoutSection,
    type FulfillmentAvailability,
    type FulfillmentCheckoutHandle,
} from '@/components/checkout/fulfillment-section';
import { DatePickerField } from '@/components/date-picker-field';
import { DetailHeaderBar } from '@/components/detail-header-bar';
import { InlineErrorBanner } from '@/components/inline-error-banner';
import { KeyboardAwareScrollView } from '@/components/keyboard-aware-scroll-view';
import { OrderSuccessModal } from '@/components/order-success-modal';
import type { FulfillmentMethod } from '@/types/pickup-point';
import { MYANMAR_FONTS } from '@/constants/fonts';
import { inputCaretProps } from '@/constants/text-input';
import { useAuth } from '@/contexts/auth-context';
import { useCart } from '@/contexts/cart-context';
import { useLanguage } from '@/contexts/language-context';
import { useAppColors, useThemeMode } from '@/contexts/theme-context';
import { useResponsive } from '@/hooks/use-responsive';
import { fetchAddresses } from '@/services/address-api';
import { getUserFacingError } from '@/services/auth-error';
import {
    applyStockShortageToItems,
    confirmStockShortage,
    findCartStockShortage,
    refreshCheckoutStockShortage,
    type CartStockLine,
    type StockShortage,
} from '@/services/checkout-stock';
import { checkoutOrder, OrderApiError } from '@/services/order-api';
import { peekShopChromeSession } from '@/services/shop-session';
import {
    fetchShopPayments,
    isWalletPayment,
    resolvePaymentMediaUrl,
    type ShopPaymentMethod,
} from '@/services/shop-payments-api';
import { openStoreReviewPage, shouldAutoPromptStoreRating } from '@/services/store-review';
import { uploadPaymentSlip } from '@/services/upload-api';
import { formatAddressLine } from '@/types/address';
import { bogoCartSplit, productPromotionOf } from '@/lib/product-promotion';
import { formatPrice, lineTotalForQty, unitPriceForQty } from '@/types/product';
import { hapticSuccess } from '@/utils/haptics';
import { isLiquidUiEnabled } from '@/utils/liquid-ui';

export default function CheckoutScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ shopId?: string }>();
  const colors = useAppColors();
  const { isDark } = useThemeMode();
  const insets = useSafeAreaInsets();
  const { rs, horizontalPadding, contentMaxWidth } = useResponsive();
  const { token, user } = useAuth();
  const {
    productItems,
    shopGroups,
    removeShopFromCart,
    removeFromCart,
    updateQuantity,
    syncDeliveryFee,
  } = useCart();
  const { language, t, fs, lh } = useLanguage();
  const liquid = isLiquidUiEnabled();
  const fulfillmentRef = useRef<FulfillmentCheckoutHandle>(null);
  const scrollRef = useRef<ScrollView>(null);
  const notesFieldRef = useRef<View>(null);
  const [fulfillmentMethod, setFulfillmentMethod] = useState<FulfillmentMethod | null>(null);
  const [fulfillmentClosed, setFulfillmentClosed] = useState(false);
  const [quotedFeeKs, setQuotedFeeKs] = useState(0);

  const paramShopId = String(params.shopId || '').trim();
  const [selectedShopId, setSelectedShopId] = useState(paramShopId);

  useEffect(() => {
    if (paramShopId) {
      setSelectedShopId(paramShopId);
      return;
    }
    if (shopGroups.length === 1) {
      setSelectedShopId(shopGroups[0].shopId);
    }
  }, [paramShopId, shopGroups]);

  /** One merchant per checkout — cart may hold several shops. */
  const checkoutShopId = selectedShopId;
  const checkoutShopName = useMemo(() => {
    return (
      shopGroups.find((g) => g.shopId === checkoutShopId)?.shopName ||
      productItems.find((item) => String(item.product.shopId || '') === checkoutShopId)?.product
        .shopName ||
      ''
    );
  }, [checkoutShopId, productItems, shopGroups]);
  const checkoutItems = useMemo(() => {
    if (!checkoutShopId) return [];
    return productItems.filter((item) => {
      let id = String(item.product.shopId || '').trim();
      if (!id) {
        const raw = String(item.product.id || '');
        const idx = raw.indexOf('__');
        if (idx > 0) id = raw.slice(0, idx);
      }
      return id === checkoutShopId;
    });
  }, [checkoutShopId, productItems]);

  const displayTotal = useMemo(() => {
    const productsTotal = checkoutItems.reduce(
      (sum, item) => sum + lineTotalForQty(item.product, item.quantity),
      0,
    );
    const fee = fulfillmentMethod === 'pickup' || fulfillmentClosed ? 0 : quotedFeeKs;
    return productsTotal + fee;
  }, [checkoutItems, fulfillmentClosed, fulfillmentMethod, quotedFeeKs]);

  const deliveryFeeAmount =
    fulfillmentMethod === 'pickup' || fulfillmentClosed ? 0 : Math.max(0, quotedFeeKs);
  const deliveryFeeLabel = formatPrice(deliveryFeeAmount);

  const [paymentMethods, setPaymentMethods] = useState<ShopPaymentMethod[]>([]);
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [preferredDeliveryDate, setPreferredDeliveryDate] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [slipLocalUri, setSlipLocalUri] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [showCelebration, setShowCelebration] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [successFulfillment, setSuccessFulfillment] = useState<FulfillmentMethod | null>(null);
  const [promptStoreRating, setPromptStoreRating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const showCheckoutFailure = useCallback((message: string) => {
    const msg = String(message || '').trim();
    if (!msg) return;
    setError(msg);
    showAlert(t('checkout.placeFailedTitle'), msg);
    requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd?.({ animated: true });
    });
  }, [t]);

  const handleAddressError = useCallback((message: string) => {
    showCheckoutFailure(message);
  }, [showCheckoutFailure]);

  const handleFulfillmentChange = useCallback((method: FulfillmentMethod) => {
    setFulfillmentMethod((prev) => (prev === method ? prev : method));
    if (method === 'pickup') {
      setPreferredDeliveryDate('');
      setDeliveryNotes('');
      setPaymentMethod((current) => {
        const hasCash = paymentMethods.some((m) => m.id === 'cash' && m.enabled);
        if (hasCash) return 'cash';
        return current === 'cash' ? 'cod' : current;
      });
    } else if (method === 'delivery' || method === 'express') {
      setPaymentMethod((current) => {
        if (current !== 'cash') return current;
        const hasCod = paymentMethods.some((m) => m.id === 'cod' && m.enabled);
        return hasCod ? 'cod' : current;
      });
    }
  }, [paymentMethods]);

  /** Switching shop clears method until that shop's options load. */
  useEffect(() => {
    setFulfillmentMethod(null);
    setFulfillmentClosed(false);
    setQuotedFeeKs(0);
  }, [checkoutShopId]);

  const handleAddressSelectionChange = useCallback((_addressId: string | null) => {
    // Township / fee refresh is handled inside FulfillmentCheckoutSection.
  }, []);

  const handleAvailabilityChange = useCallback((availability: FulfillmentAvailability) => {
    setFulfillmentClosed(availability.closed);
    setQuotedFeeKs(availability.feeKs);
  }, []);

  /**
   * Checkout shows fee from fulfillment quotes — strip cart Delivery line so
   * method toggles do not flicker the cart / totals.
   */
  useEffect(() => {
    void syncDeliveryFee({ mode: 'pickup' });
  }, [checkoutShopId, syncDeliveryFee]);

  useEffect(() => {
    if (!checkoutShopId) {
      setPaymentMethods([]);
      return;
    }
    let cancelled = false;
    void fetchShopPayments(checkoutShopId)
      .then((list) => {
        if (cancelled) return;
        const methods = (list || []).filter((m) => m.enabled);
        const fallback =
          methods.length > 0
            ? methods
            : [
                {
                  id: 'cod',
                  enabled: true,
                  qrUrl: null,
                  label: 'Cash on delivery',
                  shortLabel: 'COD',
                  needsQr: false,
                } satisfies ShopPaymentMethod,
              ];
        setPaymentMethods(fallback);
        setPaymentMethod((current) =>
          fallback.some((m) => m.id === current) ? current : fallback[0]?.id || 'cod',
        );
      })
      .catch(() => {
        if (cancelled) return;
        setPaymentMethods([
          {
            id: 'cod',
            enabled: true,
            qrUrl: null,
            label: 'Cash on delivery',
            shortLabel: 'COD',
            needsQr: false,
          },
        ]);
        setPaymentMethod('cod');
      });
    return () => {
      cancelled = true;
    };
  }, [checkoutShopId]);

  useEffect(() => {
    if (!isWalletPayment(paymentMethod)) {
      setSlipLocalUri(null);
    }
  }, [paymentMethod]);

  /** Delivery / express must never keep Pay at store selected. */
  useEffect(() => {
    if (fulfillmentMethod !== 'delivery' && fulfillmentMethod !== 'express') return;
    if (paymentMethod !== 'cash') return;
    const hasCod = paymentMethods.some((m) => m.id === 'cod' && m.enabled);
    const next =
      (hasCod ? 'cod' : paymentMethods.find((m) => m.id !== 'cash')?.id) || 'cod';
    setPaymentMethod(next);
  }, [fulfillmentMethod, paymentMethod, paymentMethods]);

  const visiblePaymentMethods = useMemo(() => {
    return paymentMethods.filter((method) => {
      if (method.id === 'cash') return fulfillmentMethod === 'pickup';
      if (method.id === 'cod')
        return fulfillmentMethod === 'delivery' || fulfillmentMethod === 'express';
      return true;
    });
  }, [paymentMethods, fulfillmentMethod]);

  const selectedPayment = useMemo(
    () => paymentMethods.find((m) => m.id === paymentMethod) || paymentMethods[0] || null,
    [paymentMethod, paymentMethods],
  );
  const walletSelected = isWalletPayment(paymentMethod);
  const walletQrUri = resolvePaymentMediaUrl(selectedPayment?.qrUrl);

  const stockConfirmCopy = useCallback(
    (shortage: StockShortage) => ({
      title: t('checkout.stockShortageTitle'),
      body:
        shortage.available > 0
          ? t('checkout.stockShortageAdjustBody', {
              name: shortage.name,
              requested: shortage.requested,
              available: shortage.available,
            })
          : t('checkout.stockShortageRemoveBody', {
              name: shortage.name,
            }),
      yes: t('checkout.stockShortageYes'),
      no: t('checkout.stockShortageNo'),
    }),
    [t],
  );

  const syncCartToShortage = useCallback(
    (shortage: StockShortage) => {
      const id =
        String(shortage.productId || '').trim() ||
        checkoutItems.find((i) => i.product.name === shortage.name)?.product.id ||
        '';
      if (!id) return;
      if (shortage.available <= 0) {
        removeFromCart(id);
      } else {
        updateQuantity(id, shortage.available);
      }
    },
    [checkoutItems, removeFromCart, updateQuantity],
  );

  /**
   * Loop: live shortage → Yes/No → adjust cart working set → re-check.
   * Returns null if buyer cancels or cart empties.
   */
  const resolveStockForCheckout = useCallback(
    async (items: CartStockLine[]): Promise<CartStockLine[] | null> => {
      let working = items;
      for (let guard = 0; guard < 12; guard += 1) {
        const live = await refreshCheckoutStockShortage(working, token);
        const shortage = live || findCartStockShortage(working);
        if (!shortage) return working;
        const ok = await confirmStockShortage(shortage, stockConfirmCopy(shortage));
        if (!ok) return null;
        working = applyStockShortageToItems(working, shortage);
        syncCartToShortage(shortage);
        if (!working.length) {
          setError(t('checkout.errorEmptyCart'));
          setSlipLocalUri(null);
          return null;
        }
      }
      return working;
    },
    [stockConfirmCopy, syncCartToShortage, t, token],
  );

  const checkoutStockKey = useMemo(
    () =>
      checkoutItems
        .map((i) => `${i.product.id}:${i.quantity}`)
        .sort()
        .join('|'),
    [checkoutItems],
  );

  /** Refresh live stock when opening checkout so sold-out lines are fixed early. */
  useFocusEffect(
    useCallback(() => {
      if (!checkoutShopId || !checkoutItems.length) return;
      void resolveStockForCheckout(checkoutItems);
      // checkoutStockKey — re-run when line qty/id set changes, not every render
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [checkoutShopId, checkoutStockKey, resolveStockForCheckout]),
  );

  const today = useMemo(() => new Date(), []);

  const scrollNotesIntoView = useCallback(() => {
    const delay = Platform.OS === 'ios' ? 280 : 120;

    setTimeout(() => {
      const scrollHandle = findNodeHandle(scrollRef.current);
      const fieldHandle = findNodeHandle(notesFieldRef.current);

      if (!scrollHandle || !fieldHandle) {
        scrollRef.current?.scrollToEnd({ animated: true });
        return;
      }

      UIManager.measureLayout(
        fieldHandle,
        scrollHandle,
        () => {
          scrollRef.current?.scrollToEnd({ animated: true });
        },
        (_x, y) => {
          scrollRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
        },
      );
    }, delay);
  }, []);

  const pickSlip = async () => {
    /** Never encourage KPay slip upload when this shop already cannot fulfill. */
    const resolved = await resolveStockForCheckout(checkoutItems);
    if (!resolved) {
      setSlipLocalUri(null);
      return;
    }

    if (Platform.OS !== 'android') {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        setError(t('checkout.errorPhotoPermission'));
        return;
      }
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      setSlipLocalUri(result.assets[0].uri);
      setError('');
    }
  };

  const handleCheckout = async () => {
    if (!token) {
      showCheckoutFailure(t('checkout.errorNotSignedIn'));
      return;
    }

    if (!checkoutShopId || !checkoutItems.length) {
      showCheckoutFailure(
        shopGroups.length > 1
          ? t('cart.selectShopToCheckout')
          : t('checkout.errorEmptyCart'),
      );
      return;
    }

    if (fulfillmentClosed) {
      showCheckoutFailure(t('fulfillment.closedCheckout'));
      return;
    }

    setError('');
    setIsSubmitting(true);

    try {
      /** Stock first — Yes adjusts qty / removes OOS; No aborts. */
      const resolvedItems = await resolveStockForCheckout(checkoutItems);
      if (!resolvedItems) {
        setSlipLocalUri(null);
        return;
      }

      if (walletSelected && !slipLocalUri) {
        showCheckoutFailure(t('checkout.errorUploadScreenshot'));
        return;
      }

      const selection = await fulfillmentRef.current?.resolveSelection();

      if (!selection) {
        throw new Error(
          fulfillmentMethod === 'pickup'
            ? t('checkout.errorSelectPickup')
            : t('checkout.errorSelectAddress'),
        );
      }

      const addresses = await fetchAddresses(token);
      const selected = addresses.find((a) => a.id === String(selection.addressId));
      const addressText = selected
        ? formatAddressLine(selected) || String(selected.street || selected.city || '')
        : '';
      const townshipId = selected?.zip ? String(selected.zip) : undefined;

      let paymentSlipUrl: string | undefined;
      if (walletSelected && slipLocalUri) {
        paymentSlipUrl = await uploadPaymentSlip(token, slipLocalUri);
      }

      const isDoor =
        selection.fulfillmentMethod === 'delivery' ||
        selection.fulfillmentMethod === 'express';
      await checkoutOrder(token, {
        paymentMethod,
        paymentSlipUrl,
        preferredDeliveryDate: isDoor ? preferredDeliveryDate.trim() : '',
        deliveryNotes: isDoor ? deliveryNotes.trim() : '',
        fulfillmentMethod: selection.fulfillmentMethod,
        addressId: String(selection.addressId),
        addressText: addressText || undefined,
        townshipId,
        buyerName: user?.name || undefined,
        buyerPhone: user?.phone || user?.login || undefined,
        pickupPointId:
          selection.fulfillmentMethod === 'pickup' ? String(selection.pickupPointId) : '',
        items: resolvedItems.map((item) => ({
          product_id: String(item.product.id),
          quantity: item.quantity,
          shop_id: item.product.shopId,
          sku_id: item.product.productId,
        })),
      });

      removeShopFromCart(checkoutShopId);
      hapticSuccess();
      setShowCelebration(true);
      const canAskRating = await shouldAutoPromptStoreRating();
      setPromptStoreRating(canAskRating);
      setSuccessFulfillment(selection.fulfillmentMethod);
      setShowSuccessModal(true);
    } catch (err) {
      const stockFromApi =
        err instanceof OrderApiError && err.code === 'insufficient_stock'
          ? ({
              productId: String(
                err.details?.productId ||
                  checkoutItems.find(
                    (i) => i.product.name === err.details?.productName,
                  )?.product.id ||
                  '',
              ),
              name: String(err.details?.productName || '').trim() || 'item',
              available: Math.max(0, Math.floor(Number(err.details?.available) || 0)),
              requested:
                checkoutItems.find(
                  (i) =>
                    String(i.product.id) === String(err.details?.productId) ||
                    i.product.name === err.details?.productName,
                )?.quantity ?? 1,
            } satisfies StockShortage)
          : null;

      if (stockFromApi && (stockFromApi.productId || stockFromApi.name)) {
        const ok = await confirmStockShortage(
          stockFromApi,
          stockConfirmCopy(stockFromApi),
        );
        if (ok) {
          syncCartToShortage(stockFromApi);
          setSlipLocalUri(null);
          setError('');
          setIsSubmitting(false);
          setTimeout(() => {
            void handleCheckout();
          }, 50);
          return;
        }
        showCheckoutFailure(
          t('checkout.errorNotEnoughStock', {
            name: stockFromApi.name,
            available: stockFromApi.available,
          }),
        );
      } else {
        const raw = err instanceof Error ? err.message.trim() : '';
        const withAvail = raw.match(
          /^Not enough stock for (.+?)\.\s*You can order up to (\d+)\.?$/i,
        );
        const bare = !withAvail ? raw.match(/^Not enough stock for (.+)$/i) : null;
        if (withAvail || bare) {
          const name = (withAvail?.[1] || bare?.[1] || '').trim();
          const available =
            withAvail?.[2] != null
              ? Number(withAvail[2])
              : Math.max(
                  0,
                  Math.floor(
                    Number(
                      checkoutItems.find((i) => i.product.name === name)?.product
                        .stock,
                    ) || 0,
                  ),
                );
          const hit = checkoutItems.find((i) => i.product.name === name);
          const shortage: StockShortage = {
            productId: String(hit?.product.id || ''),
            name,
            available,
            requested: hit?.quantity ?? 1,
          };
          if (shortage.productId) {
            const ok = await confirmStockShortage(
              shortage,
              stockConfirmCopy(shortage),
            );
            if (ok) {
              syncCartToShortage(shortage);
              setSlipLocalUri(null);
              setError('');
              setIsSubmitting(false);
              setTimeout(() => {
                void handleCheckout();
              }, 50);
              return;
            }
          }
          showCheckoutFailure(
            t('checkout.errorNotEnoughStock', { name, available }),
          );
        } else {
          const apiMsg =
            err instanceof OrderApiError && err.message.trim()
              ? err.message.trim()
              : '';
          const message =
            apiMsg ||
            getUserFacingError(err, t('errors.checkoutFailed'), t) ||
            t('errors.checkoutFailed');
          showCheckoutFailure(message);
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: colors.background }]}
      edges={liquid ? [] : ['top']}>
      <DetailHeaderBar title={t('checkout.title')} />

      <KeyboardAwareScrollView
        ref={scrollRef}
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            maxWidth: contentMaxWidth,
            alignSelf: 'center',
            width: '100%',
            paddingBottom: Math.max(24, insets.bottom + 16),
          },
        ]}>
        {!checkoutShopId && shopGroups.length > 1 ? (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text
              style={[
                styles.cardTitle,
                { color: colors.text, fontSize: fs(16), lineHeight: lh(16) },
              ]}>
              {t('cart.selectShopToCheckout')}
            </Text>
            {shopGroups.map((group) => (
              <Pressable
                key={group.shopId}
                onPress={() => setSelectedShopId(group.shopId)}
                style={[
                  styles.shopPickRow,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.inputBg,
                  },
                ]}>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      color: colors.text,
                      fontSize: fs(15),
                      lineHeight: lh(15),
                      fontWeight: '700',
                    }}
                    numberOfLines={1}>
                    {group.shopName}
                  </Text>
                  <Text
                    style={{
                      color: colors.textMuted,
                      fontSize: fs(12),
                      lineHeight: lh(12),
                      marginTop: 2,
                    }}>
                    {t('cart.itemsCount', { count: group.itemCount })} · {formatPrice(group.subtotal)}
                  </Text>
                </View>
                <Text style={{ color: colors.primary, fontWeight: '700' }}>{t('cart.checkoutShop')}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {checkoutShopId && checkoutShopName ? (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text
              style={{
                color: colors.textMuted,
                fontSize: fs(12),
                lineHeight: lh(12),
                fontWeight: '700',
                letterSpacing: 0.3,
              }}>
              {t('cart.oneShopOnly')}
            </Text>
            <Text
              style={{
                color: colors.text,
                fontSize: fs(16),
                lineHeight: lh(16),
                fontWeight: '800',
                marginTop: 4,
              }}
              numberOfLines={2}>
              {checkoutShopName}
            </Text>
            {shopGroups.length > 1 ? (
              <Pressable onPress={() => setSelectedShopId('')} style={{ marginTop: 8 }}>
                <Text style={{ color: colors.primary, fontSize: fs(13), fontWeight: '600' }}>
                  {t('cart.selectShopToCheckout')}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {token && checkoutShopId ? (
          <FulfillmentCheckoutSection
            key={checkoutShopId}
            ref={fulfillmentRef}
            token={token}
            shopId={checkoutShopId}
            onError={handleAddressError}
            onFulfillmentChange={handleFulfillmentChange}
            onAddressSelectionChange={handleAddressSelectionChange}
            onAvailabilityChange={handleAvailabilityChange}
          />
        ) : checkoutShopId ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}>
            <Text
              style={[
                styles.cardTitle,
                { color: colors.text, fontSize: fs(16), lineHeight: lh(16) },
              ]}>
              {t('fulfillment.howToFulfill')}
            </Text>
            <Text
              style={{
                color: colors.textMuted,
                fontSize: fs(14),
                lineHeight: lh(14),
                marginBottom: 12,
              }}>
              {t('checkout.errorNotSignedIn')}
            </Text>
            <Button
              mode="contained"
              onPress={() =>
                router.push(
                  `/login?returnTo=${encodeURIComponent(
                    `/checkout?shopId=${checkoutShopId}`,
                  )}` as Href,
                )
              }>
              {t('web.signIn')}
            </Button>
          </View>
        ) : null}

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text, fontSize: fs(16), lineHeight: lh(16) }]}>{t('checkout.orderSummary')}</Text>

          {checkoutItems.map((item) => {
            const unit = unitPriceForQty(item.product, item.quantity);
            const lineTotal = lineTotalForQty(item.product, item.quantity);
            const promo = productPromotionOf(item.product);
            const { paidQty, freeQty } = bogoCartSplit(item.quantity, promo);
            const showBogo = promo.kind === 'bogo' && freeQty > 0;

            return (
              <View key={item.product.id}>
                <View
                  style={[styles.summaryLine, { borderBottomColor: colors.border }]}>
                  <View style={styles.summaryLineTop}>
                    <Text
                      style={[styles.summaryLineName, { color: colors.text, fontSize: fs(15), lineHeight: lh(15) }]}
                      numberOfLines={2}>
                      {item.product.name}
                    </Text>
                    <Text
                      style={[styles.summaryLineTotal, { color: colors.primary, fontSize: fs(15), lineHeight: lh(15) }]}>
                      {formatPrice(lineTotal)}
                    </Text>
                  </View>
                  <Text style={[styles.summaryLineMeta, { color: colors.textMuted, fontSize: fs(13), lineHeight: lh(13) }]}>
                    {showBogo
                      ? `${t('cart.bogoPaid', { n: paidQty })} · ${formatPrice(unit)}`
                      : `${t('orderDetail.qty')}: ${item.quantity} × ${formatPrice(unit)}`}
                  </Text>
                </View>
                {showBogo ? (
                  <View
                    style={[styles.summaryLine, { borderBottomColor: colors.border }]}>
                    <View style={styles.summaryLineTop}>
                      <Text
                        style={[styles.summaryLineName, { color: colors.text, fontSize: fs(15), lineHeight: lh(15) }]}
                        numberOfLines={2}>
                        {item.product.name}
                      </Text>
                      <Text
                        style={[styles.summaryLineTotal, { color: colors.primary, fontSize: fs(15), lineHeight: lh(15) }]}>
                        {t('cart.bogoFreePrice')}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.summaryLineMeta,
                        { color: colors.primary, fontSize: fs(13), lineHeight: lh(13), fontWeight: '600' },
                      ]}>
                      {t('cart.bogoFree', {
                        buy: promo.buyQty ?? 1,
                        get: promo.getQty ?? 1,
                      })}
                      {` · ×${freeQty}`}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })}

          <View style={[styles.summaryLine, { borderBottomColor: colors.border }]}>
            <View style={styles.summaryLineTop}>
              <Text style={[styles.summaryLineName, { color: colors.text, fontSize: fs(15), lineHeight: lh(15) }]}>
                {t('cart.deliveryFee')}
              </Text>
              <Text style={[styles.summaryLineTotal, { color: colors.primary, fontSize: fs(15), lineHeight: lh(15) }]}>
                {deliveryFeeLabel}
              </Text>
            </View>
          </View>

          <View style={[styles.summaryDivider, { borderTopColor: colors.border }]} />
          <View style={styles.summaryTotalRow}>
            <Text style={[styles.summaryTotalLabel, { color: colors.text, fontSize: fs(16), lineHeight: lh(16) }]}>
              {t('common.total')}
            </Text>
            <Text style={[styles.total, { color: colors.primary, fontSize: fs(22), lineHeight: lh(22) }]}>
              {formatPrice(displayTotal)}
            </Text>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text
            style={[
              styles.paymentEyebrow,
              { color: colors.textMuted, fontSize: fs(11), lineHeight: lh(11) },
            ]}>
            {t('checkout.payment')}
          </Text>
          <View style={styles.paymentChips}>
            {visiblePaymentMethods.map((method) => {
              const selected = method.id === paymentMethod;
              const label =
                method.id === 'cash'
                  ? t('checkout.cash')
                  : method.id === 'cod'
                    ? t('checkout.cod')
                    : method.shortLabel || method.label;
              return (
                <Pressable
                  key={method.id}
                  onPress={() => setPaymentMethod(method.id)}
                  style={[
                    styles.paymentChip,
                    {
                      borderColor: selected ? colors.primary : colors.border,
                      backgroundColor: selected ? colors.primaryMuted : colors.surface,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}>
                  <Text
                    style={{
                      color: selected ? colors.primary : colors.text,
                      fontSize: fs(13),
                      fontWeight: '600',
                    }}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={{ color: colors.textMuted, fontSize: fs(12), lineHeight: lh(12), marginTop: 8 }}>
            {walletSelected
              ? t('checkout.scanWallet', {
                  wallet: selectedPayment?.shortLabel || selectedPayment?.label || paymentMethod,
                })
              : t('checkout.payOnReceive')}
          </Text>

          {walletSelected ? (
            <View style={styles.walletBlock}>
              {walletQrUri ? (
                <Image source={{ uri: walletQrUri }} style={styles.walletQr} resizeMode="contain" />
              ) : (
                <Text style={{ color: colors.danger, fontSize: fs(12), lineHeight: lh(12) }}>
                  {t('checkout.scanWallet', {
                    wallet: selectedPayment?.shortLabel || paymentMethod,
                  })}
                </Text>
              )}
              <Text
                style={{
                  color: colors.text,
                  fontSize: fs(12),
                  fontWeight: '600',
                  marginTop: 12,
                }}>
                {t('checkout.transferSlipRequired')}
              </Text>
              {slipLocalUri ? (
                <Image source={{ uri: slipLocalUri }} style={styles.slipPreview} resizeMode="cover" />
              ) : null}
              <View style={styles.slipActions}>
                <Button mode="outlined" icon="camera" onPress={pickSlip} style={styles.uploadButton}>
                  {slipLocalUri ? t('checkout.replaceSlip') : t('checkout.uploadScreenshot')}
                </Button>
                {slipLocalUri ? (
                  <Pressable onPress={() => setSlipLocalUri(null)}>
                    <Text style={{ color: colors.textMuted, fontSize: fs(12), fontWeight: '600' }}>
                      {t('checkout.removeSlip')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>

        {fulfillmentMethod === 'delivery' || fulfillmentMethod === 'express' ? (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <DatePickerField
              label={t('checkout.preferredDeliveryDate')}
              value={preferredDeliveryDate}
              onChange={setPreferredDeliveryDate}
              minimumDate={today}
              placeholder={t('checkout.selectDate')}
            />
            <View
              ref={notesFieldRef}
              style={[
                styles.notesField,
                {
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                },
              ]}>
              <Text
                style={[
                  styles.notesLabel,
                  { color: colors.textMuted, fontSize: fs(rs(12)), lineHeight: lh(12) },
                ]}>
                {t('checkout.deliveryNotes')}
              </Text>
              <TextInput
                value={deliveryNotes}
                onChangeText={setDeliveryNotes}
                onFocus={scrollNotesIntoView}
                placeholder={t('checkout.deliveryNotesPlaceholder')}
                placeholderTextColor={colors.textMuted}
                returnKeyType="done"
                blurOnSubmit
                multiline
                textAlignVertical="top"
                style={[
                  styles.notesInput,
                  {
                    color: colors.text,
                    fontSize: fs(15),
                    // Myanmar glyphs need room — never force a tight height/lineHeight.
                    ...(language === 'my'
                      ? { fontFamily: MYANMAR_FONTS.regular }
                      : null),
                  },
                ]}
                {...inputCaretProps(isDark)}
              />
            </View>
          </View>
        ) : null}

        {error ? (
          <InlineErrorBanner
            message={error}
            onDismiss={() => setError('')}
            style={{ marginHorizontal: 0, marginBottom: 12 }}
          />
        ) : null}

        <Button
          mode="contained"
          onPress={handleCheckout}
          loading={isSubmitting}
          disabled={
            isSubmitting ||
            fulfillmentClosed ||
            !checkoutShopId ||
            !fulfillmentMethod
          }
          contentStyle={styles.submitButton}>
          {t('checkout.placeOrder')}
        </Button>
      </KeyboardAwareScrollView>

      <OrderSuccessModal
        visible={showSuccessModal}
        fulfillmentMethod={successFulfillment}
        onDone={() => {
          setShowSuccessModal(false);
          if (promptStoreRating) {
            void openStoreReviewPage();
          }
          const sessionShopId = peekShopChromeSession();
          if (sessionShopId && checkoutShopId && sessionShopId === checkoutShopId) {
            router.replace(
              `/shop/${encodeURIComponent(checkoutShopId)}` as Href,
            );
          } else {
            router.replace('/(tabs)/orders' as Href);
          }
        }}
      />

      <CelebrationBurst active={showCelebration} onFinished={() => setShowCelebration(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  content: {
    paddingTop: 16,
    paddingBottom: 32,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
  shopPickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginTop: 8,
  },
  summaryLine: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  summaryLineTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  summaryLineName: {
    flex: 1,
    minWidth: 0,
    fontWeight: '600',
  },
  summaryLineMeta: {
    marginTop: 4,
  },
  summaryLineTotal: {
    flexShrink: 0,
    fontWeight: '700',
    textAlign: 'right',
  },
  summaryDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
    marginBottom: 12,
  },
  summaryTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  summaryTotalLabel: {
    fontWeight: '600',
  },
  meta: {
    fontSize: 14,
  },
  total: {
    fontWeight: '700',
  },
  input: {
    marginBottom: 8,
  },
  notesField: {
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    marginBottom: 8,
  },
  notesLabel: {
    marginBottom: 4,
  },
  notesInput: {
    minHeight: 48,
    padding: 0,
    margin: 0,
  },
  couponBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
  },
  couponCode: {
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  couponAmount: {
    marginTop: 6,
  },
  couponSelectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  couponSelectRowDisabled: {
    opacity: 0.5,
  },
  couponSelectLabel: {
    flex: 1,
    marginLeft: 4,
  },
  paymentEyebrow: {
    fontWeight: '600',
    letterSpacing: 0.4,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  paymentChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  paymentChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  walletBlock: {
    marginTop: 12,
  },
  walletQr: {
    width: 180,
    height: 180,
    alignSelf: 'center',
    borderRadius: 12,
  },
  slipPreview: {
    width: 160,
    height: 160,
    alignSelf: 'center',
    borderRadius: 12,
    marginTop: 10,
  },
  slipActions: {
    marginTop: 12,
    gap: 10,
    alignItems: 'flex-start',
  },
  uploadButton: {
    alignSelf: 'stretch',
  },
  submitButton: {
    paddingVertical: 8,
  },
});
