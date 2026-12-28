import { Image as ExpoImage } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import { ProductFoodInfoSheet } from '@/components/product-food-info-sheet';
import { ProductListItem } from '@/components/products/product-card';
import { ProductMediaGallery } from '@/components/products/product-media-gallery';
import { QuantityStepper } from '@/components/quantity-stepper';
import { useAuth } from '@/contexts/auth-context';
import { useCart } from '@/contexts/cart-context';
import { useLanguage } from '@/contexts/language-context';
import { useAppColors, useThemeMode } from '@/contexts/theme-context';
import { useWishlist } from '@/contexts/wishlist-context';
import { setPendingChatProduct } from '@/services/chat-pending';
import { fetchProductById, fetchVariantSiblings } from '@/services/product-api';
import { rememberProductPreview } from '@/services/product-preview-cache';
import {
  ensureShopBrand,
  peekShopBrand,
} from '@/services/shop-brand-cache';
import type { Product } from '@/types/product';
import {
  compareAtForQty,
  formatPrice,
  getProductImageUri,
  priceChannelLabel,
  unitPriceForQty,
  wholesaleQtyHint,
} from '@/types/product';
import {
  variantAttrLabel,
  variantOptionLabels,
} from '@/lib/product-variants';
import { hapticLight, hapticSuccess } from '@/utils/haptics';
import { showAlert } from '@/utils/show-alert';

type Props = {
  product: Product | null;
  /** Shop-scoped similar products when opened from a shop page. */
  shopId?: string;
  onClose: () => void;
  onOpenSimilar?: (product: Product) => void;
};

/**
 * Centered buy popup — card tap opens this instead of the full PDP.
 */
export function ProductQuickViewModal({
  product,
  shopId,
  onClose,
  onOpenSimilar,
}: Props) {
  const visible = Boolean(product);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const colors = useAppColors();
  const { isDark } = useThemeMode();
  const { language, t, fs } = useLanguage();
  const { token } = useAuth();
  const { addToCart } = useCart();
  const { isSaved, toggle: toggleWishlist } = useWishlist();
  const [qty, setQty] = useState(1);
  const [justAdded, setJustAdded] = useState(false);
  const [similar, setSimilar] = useState<Product[]>([]);
  const [siblings, setSiblings] = useState<Product[]>([]);
  const [selectedSkuId, setSelectedSkuId] = useState('');
  const [variantPicked, setVariantPicked] = useState(false);
  const [shopLogoUrl, setShopLogoUrl] = useState('');
  const similarGenRef = useRef(0);

  useEffect(() => {
    if (!product) return;
    setQty(1);
    setJustAdded(false);
    setSelectedSkuId(product.id);
    setVariantPicked(false);
    setSiblings([product]);
    let cancelled = false;
    void fetchVariantSiblings(product, token).then((rows) => {
      if (cancelled || !rows.length) return;
      setSiblings(rows);
      const current = rows.find((r) => r.id === product.id);
      const currentOk =
        current &&
        current.canOrder !== false &&
        (current.sellWhenOutOfStock ||
          current.stock == null ||
          Number(current.stock) > 0);
      if (currentOk) {
        setSelectedSkuId(current.id);
        return;
      }
      const firstIn =
        rows.find(
          (r) =>
            r.canOrder !== false &&
            (r.sellWhenOutOfStock ||
              r.stock == null ||
              Number(r.stock) > 0),
        ) ?? rows[0];
      if (firstIn) setSelectedSkuId(firstIn.id);
    });
    return () => {
      cancelled = true;
    };
  }, [product?.id, token]);

  useEffect(() => {
    if (!product) {
      setShopLogoUrl('');
      return;
    }
    const direct = String(product.shopId || shopId || '').trim();
    const composite = String(product.id || '');
    const sep = composite.indexOf('__');
    const resolved =
      direct || (sep > 0 ? composite.slice(0, sep) : '');
    if (!resolved) {
      setShopLogoUrl('');
      return;
    }
    const cached = peekShopBrand(resolved);
    if (cached?.logoUrl) {
      setShopLogoUrl(cached.logoUrl);
      return;
    }
    let cancelled = false;
    void ensureShopBrand(resolved).then((brand) => {
      if (!cancelled) setShopLogoUrl(brand?.logoUrl || '');
    });
    return () => {
      cancelled = true;
    };
  }, [product?.id, product?.shopId, shopId]);

  useEffect(() => {
    if (!product?.id) {
      setSimilar([]);
      return;
    }
    const generation = ++similarGenRef.current;
    const scopeShop = String(shopId || '').trim() || undefined;
    let cancelled = false;
    void (async () => {
      try {
        const full = await fetchProductById(product.id, token, {
          similarLimit: 6,
          shopId: scopeShop,
        });
        if (cancelled || generation !== similarGenRef.current) return;
        const exclude = new Set(
          [product.id, ...siblings.map((s) => s.id)].filter(Boolean),
        );
        setSimilar(full.similarProducts.filter((item) => !exclude.has(item.id)));
      } catch {
        if (cancelled || generation !== similarGenRef.current) return;
        setSimilar([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [product?.id, shopId, token, siblings]);

  useEffect(() => {
    if (!justAdded) return;
    const timer = setTimeout(() => setJustAdded(false), 3500);
    return () => clearTimeout(timer);
  }, [justAdded]);

  if (!visible || !product) return null;

  const sku =
    siblings.find((s) => s.id === selectedSkuId) ?? product;
  const variantLabels = variantOptionLabels(siblings);
  const showVariantPicker = siblings.length > 1;
  const saved = isSaved(sku.id);
  const unitPrice = unitPriceForQty(sku, qty);
  const compareAt = compareAtForQty(sku, qty);
  const channelLabel = priceChannelLabel(sku, t, qty);
  const qtyHint = wholesaleQtyHint(sku, qty, t);
  const stockMax =
    sku.stock != null && sku.stock >= 0 && !sku.sellWhenOutOfStock
      ? Math.max(0, Math.floor(sku.stock))
      : undefined;
  const orderable =
    sku.canOrder !== false &&
    (stockMax == null || stockMax > 0 || sku.sellWhenOutOfStock === true);
  const buttonTotal = unitPrice * qty;
  const titleSize = 18;
  const titleLh = 32;

  const cardShadow =
    Platform.OS === 'web'
      ? ({
          boxShadow: isDark
            ? '0 24px 64px rgba(0,0,0,0.45)'
            : '0 20px 50px rgba(15, 40, 34, 0.18)',
        } as const)
      : {
          shadowColor: '#0c1f1a',
          shadowOpacity: isDark ? 0.45 : 0.16,
          shadowRadius: 28,
          shadowOffset: { width: 0, height: 14 },
          elevation: 18,
        };

  function onQtyChange(n: number) {
    if (stockMax == null) {
      setQty(Math.max(1, n));
      return;
    }
    setQty(Math.min(Math.max(1, n), Math.max(1, stockMax)));
  }

  function notifyStockMax() {
    if (stockMax == null || stockMax <= 0) return;
    showAlert(
      t('checkout.stockShortageTitle'),
      t('products.onlyNLeft', { n: stockMax }),
    );
  }

  function handleAddToCart() {
    if (!orderable) return;
    const capped =
      stockMax == null ? qty : Math.min(Math.max(1, qty), Math.max(1, stockMax));
    if (stockMax != null && stockMax <= 0 && !sku.sellWhenOutOfStock) return;
    hapticSuccess();
    addToCart(sku, capped);
    setJustAdded(true);
  }

  function handleMessageShop() {
    const shopId = resolveShopId();
    if (!shopId) return;
    hapticLight();
    setPendingChatProduct(shopId, {
      productId: sku.productId || sku.id,
      name: sku.name,
      priceLabel: formatPrice(unitPrice),
      imageUrl: getProductImageUri(sku) || undefined,
    });
    router.push(`/chat/${encodeURIComponent(shopId)}` as Href);
    onClose();
  }

  function resolveShopId() {
    const direct = String(sku.shopId || product.shopId || '').trim();
    if (direct) return direct;
    // Mall composite id: shopId__productId
    const composite = String(sku.id || product.id || '');
    const sep = composite.indexOf('__');
    return sep > 0 ? composite.slice(0, sep) : '';
  }

  function openShop() {
    const shopId = resolveShopId();
    if (!shopId) return;
    hapticLight();
    const qs = new URLSearchParams();
    const name = product.shopName?.trim();
    if (name) qs.set('name', name);
    if (shopLogoUrl) qs.set('logo', shopLogoUrl);
    const q = qs.toString();
    const href =
      `/shop/${encodeURIComponent(shopId)}${q ? `?${q}` : ''}` as Href;
    onClose();
    // Soft navigate after modal close — keeps auth session (no full remount → login).
    setTimeout(() => {
      router.push(href);
    }, 50);
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={[
          styles.backdrop,
          {
            backgroundColor: isDark ? 'rgba(0,0,0,0.62)' : 'rgba(12, 31, 26, 0.48)',
            paddingTop: Math.max(insets.top, 20),
            paddingBottom: Math.max(insets.bottom, 20),
          },
        ]}
        pointerEvents="box-none">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { zIndex: 0 }]}
        />
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              zIndex: 2,
              ...cardShadow,
            },
          ]}
          pointerEvents="auto">
          <View style={[styles.imageWrap, { backgroundColor: colors.inputBg }]}>
            <ProductMediaGallery
              sku={variantPicked ? sku : siblings[0] ?? sku}
              siblings={siblings.length ? siblings : [sku]}
              height={280}
            />
            <View style={styles.imageActions} pointerEvents="box-none">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={saved ? t('wishlist.remove') : t('wishlist.add')}
                onPress={() => {
                  hapticLight();
                  toggleWishlist(sku);
                }}
                style={[
                  styles.roundBtn,
                  {
                    backgroundColor: isDark
                      ? 'rgba(20,28,26,0.78)'
                      : 'rgba(252,253,251,0.92)',
                    borderColor: colors.border,
                  },
                ]}>
                <MaterialIcons
                  name={saved ? 'favorite' : 'favorite-border'}
                  size={18}
                  color={saved ? colors.danger : colors.text}
                />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                onPress={onClose}
                style={[
                  styles.roundBtn,
                  {
                    backgroundColor: isDark
                      ? 'rgba(20,28,26,0.78)'
                      : 'rgba(252,253,251,0.92)',
                    borderColor: colors.border,
                  },
                ]}>
                <MaterialIcons name="close" size={18} color={colors.text} />
              </Pressable>
            </View>
          </View>

          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}>
            {product.shopName ? (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={product.shopName}
                disabled={!resolveShopId()}
                onPress={openShop}
                hitSlop={12}
                style={{
                  marginBottom: 6,
                  alignSelf: 'flex-start',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  maxWidth: '100%',
                }}>
                {shopLogoUrl ? (
                  <ExpoImage
                    source={{ uri: shopLogoUrl }}
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: 4,
                      backgroundColor: colors.inputBg,
                    }}
                    contentFit="cover"
                  />
                ) : (
                  <View
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: 4,
                      backgroundColor: colors.primaryMuted,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <Text
                      style={{
                        color: colors.primary,
                        fontSize: 8,
                        fontWeight: '700',
                        lineHeight: 10,
                      }}
                      numberOfLines={1}>
                      {product.shopName.trim().slice(0, 2).toUpperCase()}
                    </Text>
                  </View>
                )}
                <Text
                  style={{
                    color: colors.primary,
                    fontSize: fs(12),
                    fontWeight: '700',
                    textDecorationLine: 'underline',
                    flexShrink: 1,
                  }}
                  numberOfLines={1}>
                  {product.shopName}
                </Text>
              </Pressable>
            ) : null}
            <Text
              style={{
                color: colors.text,
                fontSize: titleSize,
                lineHeight: titleLh,
                fontWeight: '700',
              }}
              numberOfLines={3}>
              {sku.name}
            </Text>
            {variantAttrLabel(sku) ? (
              <Text
                style={{
                  color: colors.textMuted,
                  fontSize: fs(12),
                  fontWeight: '600',
                  marginTop: 4,
                }}
                numberOfLines={1}>
                {variantAttrLabel(sku)}
              </Text>
            ) : null}

            {showVariantPicker ? (
              <View style={{ marginTop: 12, gap: 8 }}>
                <Text
                  style={{
                    color: colors.textMuted,
                    fontSize: fs(11),
                    fontWeight: '700',
                  }}>
                  {t('wishlist.chooseVariant')}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {siblings.map((s, idx) => {
                    const on = s.id === sku.id;
                    const label = variantLabels[idx] || `Option ${idx + 1}`;
                    const oos =
                      s.canOrder === false ||
                      (!s.sellWhenOutOfStock &&
                        s.stock != null &&
                        Number(s.stock) <= 0);
                    return (
                      <Pressable
                        key={s.id}
                        disabled={oos}
                        onPress={() => {
                          if (oos) return;
                          hapticLight();
                          setVariantPicked(true);
                          setSelectedSkuId(s.id);
                          setQty(1);
                        }}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 8,
                          borderRadius: 999,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: on ? colors.primary : colors.border,
                          backgroundColor: on ? colors.primaryMuted : colors.inputBg,
                          opacity: oos ? 0.45 : 1,
                        }}>
                        <Text
                          style={{
                            color: on ? colors.primary : colors.text,
                            fontSize: fs(12),
                            fontWeight: '700',
                            textDecorationLine: oos ? 'line-through' : 'none',
                          }}>
                          {oos ? `${label} · ${t('products.outOfStock')}` : label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <View
              style={[styles.pricePanel, { backgroundColor: colors.primaryMuted }]}>
              <Text
                style={{
                  color: colors.textMuted,
                  fontSize: fs(11),
                  fontWeight: '600',
                  marginBottom: 2,
                }}
                numberOfLines={1}>
                {channelLabel}
              </Text>
              <Text
                style={{
                  color: colors.primary,
                  fontSize: fs(20),
                  fontWeight: '700',
                }}>
                {formatPrice(unitPrice)}
              </Text>
              {compareAt != null ? (
                <Text
                  style={{
                    color: colors.textMuted,
                    fontSize: fs(13),
                    marginTop: 2,
                    textDecorationLine: 'line-through',
                  }}>
                  {formatPrice(compareAt)}
                </Text>
              ) : null}
              {qtyHint ? (
                <Text
                  style={{
                    color: colors.textMuted,
                    fontSize: fs(11),
                    lineHeight: language === 'my' ? 18 : 15,
                    marginTop: 6,
                    textAlign: 'center',
                  }}>
                  {qtyHint}
                </Text>
              ) : null}
            </View>

            {orderable ? (
              <View style={styles.qtyRow}>
                <Text style={{ color: colors.textMuted, fontSize: fs(12), fontWeight: '600' }}>
                  {language === 'my' ? 'အရေအတွက်' : 'Quantity'}
                </Text>
                <QuantityStepper
                  value={qty}
                  onChange={onQtyChange}
                  min={1}
                  max={stockMax}
                  onAttemptAboveMax={notifyStockMax}
                  borderColor={colors.border}
                  backgroundColor={colors.surface}
                  textColor={colors.text}
                  fontSize={15}
                  iconSize={18}
                />
              </View>
            ) : (
              <Text
                style={{
                  color: colors.textMuted,
                  fontSize: fs(13),
                  fontWeight: '700',
                  marginTop: 14,
                }}>
                {language === 'my' ? 'ပစ္စည်းပြတ်' : 'Out of stock'}
              </Text>
            )}

            {sku.foodInfo?.enabled ? (
              <View style={{ marginTop: 12 }}>
                <ProductFoodInfoSheet
                  foodInfo={sku.foodInfo}
                  labels={{
                    ingredients:
                      language === 'my'
                        ? 'Ingredients | ပါဝင်ပစ္စည်းများ'
                        : 'Ingredients',
                    allergen:
                      language === 'my'
                        ? 'Allergen Information | ဓာတ်မတည့်မှုဆိုင်ရာ အချက်အလက်'
                        : 'Allergen Information',
                    nutrition:
                      language === 'my'
                        ? 'Nutrition Facts | အာဟာရဆိုင်ရာ အချက်အလက်'
                        : 'Nutrition Facts',
                    serving: language === 'my' ? 'တစ်ကြိမ်စားပမာဏ' : 'Serving size',
                    energy: language === 'my' ? 'စွမ်းအင်' : 'Energy',
                    fat: language === 'my' ? 'အဆီ' : 'Fat',
                    sodium: language === 'my' ? 'ဆိုဒီယမ်' : 'Sodium',
                    storage:
                      language === 'my'
                        ? 'Storage Instructions | သိမ်းဆည်းရန် ညွှန်ကြားချက်'
                        : 'Storage Instructions',
                    disclaimer:
                      language === 'my'
                        ? 'အထက်ပါ အချက်အလက်များသည် နမူနာသာဖြစ်သည်။'
                        : 'Information is provided by the merchant.',
                  }}
                />
              </View>
            ) : null}

            {similar.length > 0 ? (
              <View style={{ marginTop: 18 }}>
                <Text
                  style={{
                    color: colors.text,
                    fontSize: fs(14),
                    fontWeight: '700',
                    marginBottom: 10,
                  }}>
                  {language === 'my' ? 'ဆင်တူ ပစ္စည်းများ' : 'Similar products'}
                </Text>
                <View style={{ gap: 10 }}>
                  {similar.map((item) => (
                    <ProductListItem
                      key={item.id}
                      product={item}
                      onPressCard={() => {
                        rememberProductPreview(item);
                        onOpenSimilar?.(item);
                      }}
                      onCartFeedback={() => setJustAdded(true)}
                    />
                  ))}
                </View>
              </View>
            ) : null}
          </ScrollView>

          <View
            style={[
              styles.footer,
              { borderTopColor: colors.border, backgroundColor: colors.surface },
            ]}>
            {justAdded ? (
              <Pressable
                onPress={() => {
                  onClose();
                  router.push('/(tabs)/cart' as Href);
                }}
                style={[styles.addedBanner, { backgroundColor: colors.primaryMuted }]}>
                <View
                  style={[styles.checkDot, { backgroundColor: colors.primary }]}>
                  <MaterialIcons name="check" size={14} color="#fff" />
                </View>
                <Text
                  style={{
                    flex: 1,
                    color: colors.text,
                    fontSize: fs(12),
                    fontWeight: '600',
                  }}>
                  {t('products.addedToCart', { name: sku.name })}
                </Text>
                <Text
                  style={{ color: colors.primary, fontSize: fs(12), fontWeight: '700' }}>
                  {t('cart.title')}
                </Text>
              </Pressable>
            ) : null}
            <View style={styles.footerRow}>
              {sku.shopId || product.shopId ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={handleMessageShop}
                  style={[
                    styles.msgBtn,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.border,
                    },
                  ]}>
                  <MaterialIcons name="chat" size={20} color={colors.primary} />
                </Pressable>
              ) : null}
              <Button
                mode="contained"
                icon="cart"
                onPress={handleAddToCart}
                disabled={!orderable}
                buttonColor={colors.primary}
                textColor={colors.onPrimary}
                style={styles.addBtn}
                contentStyle={{ height: 48 }}
                labelStyle={{ fontSize: fs(13), fontWeight: '700' }}>
                {orderable
                  ? `${language === 'my' ? 'ထည့်ရန်' : 'Add'} · ${formatPrice(buttonTotal)}`
                  : language === 'my'
                    ? 'ပစ္စည်းပြတ်'
                    : 'Out of stock'}
              </Button>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** Helper for screens that still want preview cache + popup. */
export function openProductAsQuickView(
  product: Product,
  open: (p: Product) => void,
) {
  rememberProductPreview(product);
  open(product);
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '90%',
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  /**
   * Real bug: width:'100%' + aspectRatio:1 + maxHeight:320 makes Yoga shrink the
   * wrap to a square shorter than the card width, then leave that square on the
   * LEFT. Full-width fixed height + absolute contain image → photo sits middle.
   */
  imageWrap: {
    width: '100%',
    overflow: 'hidden',
    position: 'relative',
  },
  imageFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  imageActions: {
    position: 'absolute',
    top: 12,
    right: 12,
    zIndex: 2,
    flexDirection: 'row',
    gap: 8,
  },
  roundBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  scroll: {
    flexGrow: 0,
    maxHeight: 420,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 8,
  },
  pricePanel: {
    marginTop: 14,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  qtyRow: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
  },
  addedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  checkDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  msgBtn: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    flex: 1,
    borderRadius: 14,
  },
});
