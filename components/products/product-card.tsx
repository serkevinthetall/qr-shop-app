import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { QuantityStepper } from '@/components/quantity-stepper';
import { IconButton } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { LiquidSurface } from '@/components/liquid-surface';
import { ProductRibbonBadge } from '@/components/products/product-ribbon';
import { useCart } from '@/contexts/cart-context';
import { useLanguage } from '@/contexts/language-context';
import { useAppColors, useThemeMode } from '@/contexts/theme-context';
import { useWishlist } from '@/contexts/wishlist-context';
import { useResponsive } from '@/hooks/use-responsive';
import { showAlert } from '@/utils/show-alert';
import {
  bogoCartSplit,
  isPromotionLive,
  productPromotionOf,
  type ProductPromotion,
} from '@/lib/product-promotion';
import {
  containsMyanmarScript,
  fontFamilyForContent,
} from '@/constants/fonts';
import type { Product } from '@/types/product';
import {
  formatCardNumber,
  formatCardPrice,
  formatPrice,
  getProductImageUri,
  priceChannelLabel,
  lineTotalForQty,
  retailKs,
  wholesaleKs,
  wholesaleMinQtyOf,
  wholesaleQtyHint,
} from '@/types/product';
import { inputCaretProps } from '@/constants/text-input';
import { hapticLight, hapticSuccess, withHapticPress } from '@/utils/haptics';
import {
  isLiquidUiEnabled,
  liquidGlassBorder,
  liquidGlassFill,
} from '@/utils/liquid-ui';

/** Keep wholesale / no-wholesale strips the same height (one-line layout). */
/** Grid: side-by-side retail / wholesale panels. List: one-line wholesale strip. */
const GRID_PRICE_PANEL_H = 52;
/** Phone cards stack retail / wholesale like the mall store. */
const GRID_PRICE_STACK_H = 68;
/** Side-by-side price cells clip on tablet-width cards. */
export const STACK_GRID_PRICE_MAX_WIDTH = 280;
const LIST_FOOTER_STRIP_H = 40;

export function shouldStackGridPrices(
  cardWidth: number | undefined,
  isPhoneLayout: boolean,
) {
  if (isPhoneLayout) return true;
  if (cardWidth == null) return false;
  return cardWidth < STACK_GRID_PRICE_MAX_WIDTH;
}

export function getNameBlockHeight(
  language: string,
  fontSize: number,
  content?: string | null,
) {
  // Grid card title is a single truncated line.
  const useMy =
    language === 'my' || containsMyanmarScript(content);
  const lineMultiplier = useMy ? 1.85 : 1.35;
  return Math.ceil(fontSize * lineMultiplier) + 2;
}

export function getProductCardMinHeight(
  cardWidth: number,
  rs: (n: number) => number,
  language: string,
  nameFontSize: number,
  pricePanelH = GRID_PRICE_PANEL_H,
) {
  const imageHeight = cardWidth;
  const nameHeight = getNameBlockHeight(language, nameFontSize);
  const contentPadding = 18;
  /** Title/cart row + price panel. */
  const bottomRow = Math.max(rs(34), 34) + 10 + pricePanelH;

  return Math.ceil(imageHeight + contentPadding + nameHeight + bottomRow);
}

/** Yellow chip: % off only (never invent % from Ks-off). */
function percentOffChip(
  promo: ProductPromotion,
  channel: 'retail' | 'wholesale',
): number | null {
  if (promo.kind !== 'percent_off' || !isPromotionLive(promo)) return null;
  const n =
    channel === 'wholesale'
      ? Math.floor(Number(promo.percentWholesale ?? promo.percent) || 0)
      : Math.floor(Number(promo.percentRetail ?? promo.percent) || 0);
  return n >= 1 ? n : null;
}

type CartFeedback = (product: Product) => void;

type ProductCardProps = {
  product: Product;
  onCartFeedback?: CartFeedback;
  onPressCard?: () => void;
  width?: number;
};

function useProductCartQty(productId: string) {
  const { productItems } = useCart();
  return productItems.find(
    (item) => String(item.product.id) === String(productId),
  )?.quantity ?? 0;
}

function CardQtyControl({
  product,
  onCartFeedback,
  onOpenOptions,
}: {
  product: Product;
  onCartFeedback?: CartFeedback;
  /** Variant family — open options instead of adding a random SKU. */
  onOpenOptions?: () => void;
}) {
  const colors = useAppColors();
  const { t } = useLanguage();
  const { isDark } = useThemeMode();
  const { rs } = useResponsive();
  const { addToCart, updateQuantity, removeFromCart } = useCart();
  const quantity = useProductCartQty(product.id);
  const btnSize = Math.max(rs(32), 32);
  const [draft, setDraft] = useState(String(quantity));
  const inputRef = useRef<TextInput>(null);
  const liquid = isLiquidUiEnabled();
  const stock =
    product.sellWhenOutOfStock === true
      ? null
      : product.stock == null
        ? null
        : Math.max(0, Math.floor(Number(product.stock) || 0));
  const oos =
    product.canOrder === false ||
    (stock != null && stock <= 0 && product.sellWhenOutOfStock !== true);

  useEffect(() => {
    setDraft(String(quantity));
  }, [quantity]);

  const bumpFeedback = () => {
    onCartFeedback?.(product);
  };

  const notifyStockMax = () => {
    if (stock == null || stock <= 0) return;
    showAlert(
      t('checkout.stockShortageTitle'),
      t('products.onlyNLeft', { n: stock }),
    );
  };

  const applyQuantity = (next: number) => {
    if (next <= 0) {
      removeFromCart(product.id);
      return;
    }

    updateQuantity(product.id, next);
  };

  const commitDraft = () => {
    const parsed = Number.parseInt(draft, 10);

    if (!Number.isFinite(parsed)) {
      setDraft(String(quantity));
      return;
    }

    if (stock != null && parsed > stock) {
      notifyStockMax();
      applyQuantity(stock);
      setDraft(String(stock));
      return;
    }

    applyQuantity(parsed);
    setDraft(String(Math.max(parsed, 0)));
  };

  const handlePlus = () => {
    inputRef.current?.blur();
    Keyboard.dismiss();

    if (onOpenOptions) {
      hapticLight();
      onOpenOptions();
      return;
    }

    if (quantity <= 0) {
      if (stock != null && stock < 1) {
        notifyStockMax();
        return;
      }
      hapticSuccess();
      addToCart(product, 1);
      bumpFeedback();
      return;
    }

    if (stock != null && quantity >= stock) {
      notifyStockMax();
      return;
    }

    hapticLight();
    updateQuantity(product.id, quantity + 1);
  };

  const handleMinus = () => {
    inputRef.current?.blur();
    Keyboard.dismiss();
    hapticLight();

    if (quantity <= 1) {
      removeFromCart(product.id);
      return;
    }
    updateQuantity(product.id, quantity - 1);
  };

  /** Not buyable (Marketplace/App off, OOS) — hide quick-add +. */
  if (oos && quantity <= 0) {
    if (stock != null && stock <= 0 && product.sellWhenOutOfStock !== true) {
      return (
        <Text
          style={{
            fontSize: rs(10),
            fontWeight: '600',
            color: colors.textMuted,
            flexShrink: 0,
          }}
          numberOfLines={1}>
          {t('products.outOfStock')}
        </Text>
      );
    }
    return null;
  }

  if (quantity <= 0) {
    const radius = btnSize / 2;
    const solidPrimary = colors.primary.length === 7 ? colors.primary : '#2A9D98';

    return (
      <Pressable
        onPress={handlePlus}
        accessibilityRole="button"
        accessibilityLabel="Add to cart"
        style={[
          styles.plusOnly,
          {
            width: btnSize,
            height: btnSize,
            borderRadius: radius,
            backgroundColor: solidPrimary,
          },
        ]}>
        {/* Fake glass over the full button — solid teal stays underneath. */}
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.plusGlassCover,
            { borderRadius: radius },
          ]}
        />
        <MaterialCommunityIcons name="plus" size={rs(22)} color="#FFFFFF" />
      </Pressable>
    );
  }

  return (
    <View
      style={[
        styles.qtyPill,
        {
          backgroundColor: liquid ? liquidGlassFill(isDark) : colors.inputBg,
        },
      ]}>
      <Pressable
        onPress={handleMinus}
        accessibilityRole="button"
        accessibilityLabel="Decrease quantity"
        style={[
          styles.pillSideBtn,
          {
            width: btnSize - 4,
            height: btnSize - 4,
            borderRadius: (btnSize - 4) / 2,
            backgroundColor: colors.card,
          },
        ]}>
        <MaterialCommunityIcons name="minus" size={rs(18)} color={colors.text} />
      </Pressable>

      <TextInput
        ref={inputRef}
        value={draft}
        onChangeText={(text) => setDraft(text.replace(/\D/g, ''))}
        onBlur={commitDraft}
        onSubmitEditing={() => {
          commitDraft();
          inputRef.current?.blur();
          Keyboard.dismiss();
        }}
        keyboardType="number-pad"
        returnKeyType="done"
        selectTextOnFocus
        maxLength={6}
        accessibilityLabel="Quantity"
        style={[styles.qtyInput, { color: colors.text, fontSize: rs(14), lineHeight: rs(18) }]}
        {...inputCaretProps(isDark)}
      />

      <Pressable
        onPress={handlePlus}
        accessibilityRole="button"
        accessibilityLabel="Increase quantity"
        style={[
          styles.pillSideBtn,
          {
            width: btnSize - 4,
            height: btnSize - 4,
            borderRadius: (btnSize - 4) / 2,
            backgroundColor: colors.primary,
          },
        ]}>
        <MaterialCommunityIcons name="plus" size={rs(18)} color={colors.onPrimary} />
      </Pressable>
    </View>
  );
}

export function ProductCard({ product, onCartFeedback, onPressCard, width }: ProductCardProps) {
  const colors = useAppColors();
  const { isDark } = useThemeMode();
  const { rs, isPhoneLayout } = useResponsive();
  const { fs, language, t } = useLanguage();
  const { isSaved, toggle } = useWishlist();
  const isFamily = (product.variantCount ?? 1) > 1;
  const saved = isSaved(product.id);
  const imageUri = getProductImageUri(product);
  const nameFontSize = fs(rs(14));
  const metaSize = fs(rs(10));
  const priceSize = isPhoneLayout ? 13 : rs(14);
  const badgeSize = fs(rs(9));
  const nameFace = fontFamilyForContent(language, product.name, 'bold');
  const liquid = isLiquidUiEnabled();
  const retail = retailKs(product);
  const wholesale = wholesaleKs(product);
  const minQty = wholesaleMinQtyOf(product);
  const hasWholesale = wholesale != null && wholesale > 0;
  /** Channel Off — not the same as OOS. */
  const catalogOnly = product.canOrder === false;
  /** Retail always pairs with WS price or “unavailable”. */
  const showWholesaleColumn =
    !catalogOnly &&
    (hasWholesale || product.wholesaleUnavailable === true || retail != null);
  const stackPricePanel =
    shouldStackGridPrices(width, isPhoneLayout) &&
    showWholesaleColumn &&
    !catalogOnly;
  const pricePanelH = stackPricePanel ? GRID_PRICE_STACK_H : GRID_PRICE_PANEL_H;
  const cardMinHeight =
    width != null
      ? getProductCardMinHeight(width, rs, language, nameFontSize, pricePanelH)
      : undefined;
  const retailPrice = retail ?? Math.max(0, Math.floor(product.list_price || 0));
  /** Mall cards show the listed SKU price, not a min–max family range. */
  const retailDisplay = formatCardPrice(retailPrice, language);
  const retailCompare =
    !isFamily &&
    product.compare_at != null &&
    Number(product.compare_at) > retailPrice
      ? Math.floor(Number(product.compare_at))
      : null;
  const promo = productPromotionOf(product);
  const wsPercent = hasWholesale ? percentOffChip(promo, 'wholesale') : null;
  const retailPercent = !isFamily ? percentOffChip(promo, 'retail') : null;
  const someSoldOut = Boolean(product.someSoldOut);
  const stripBg = liquid
    ? isDark
      ? 'rgba(42, 157, 152, 0.22)'
      : 'rgba(13, 148, 136, 0.14)'
    : colors.primaryMuted;
  const stripFg = colors.text;
  const stripBorder = liquid ? liquidGlassBorder(isDark) : colors.border;

  return (
    <LiquidSurface
      remountKey={product.id}
      contentMode="backdrop"
      style={[
        styles.card,
        {
          borderColor: liquid ? liquidGlassBorder(isDark) : colors.border,
          width: width ?? '48%',
          minHeight: cardMinHeight,
          backgroundColor: liquid ? undefined : colors.card,
          // Don't clip GlassView — use cornerRadius on the effect instead.
          overflow: liquid ? 'visible' : 'hidden',
        },
      ]}
      backgroundColor={colors.card}
      cornerRadius={16}
      glassStyle="regular">
      <View>
        <Pressable onPress={onPressCard} disabled={!onPressCard}>
          <View style={[styles.imageWrap, { backgroundColor: colors.inputBg }]}>
            <Image
              source={{ uri: imageUri }}
              style={styles.image}
              contentFit="cover"
              transition={200}
            />
            {retailCompare != null || retailPercent != null ? (
              <View pointerEvents="none" style={styles.dealBadgeRow}>
                {retailCompare != null ? (
                  <View
                    style={[
                      styles.compareBadge,
                      styles.compareBadgeInline,
                      {
                        backgroundColor: isDark ? colors.card : '#ffffff',
                        borderColor: liquid ? liquidGlassBorder(isDark) : colors.border,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.compareBadgeText,
                        { color: colors.textMuted, fontSize: badgeSize },
                      ]}
                      numberOfLines={1}>
                      {formatPrice(retailCompare)}
                    </Text>
                  </View>
                ) : null}
                {retailPercent != null ? (
                  <View style={styles.percentBadge}>
                    <Text style={[styles.percentBadgeText, { fontSize: badgeSize }]} numberOfLines={1}>
                      -{retailPercent}%
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : product.ribbon ? (
              <ProductRibbonBadge ribbon={product.ribbon} />
            ) : null}
            {someSoldOut ? (
              <View
                pointerEvents="none"
                style={[
                  styles.someSoldOutBadge,
                  { backgroundColor: isDark ? 'rgba(0,0,0,0.55)' : 'rgba(68,64,60,0.75)' },
                ]}>
                <Text
                  style={{ color: '#fff', fontSize: badgeSize, fontWeight: '700' }}
                  numberOfLines={1}>
                  {t('products.someSoldOut')}
                </Text>
              </View>
            ) : null}
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={saved ? t('wishlist.remove') : t('wishlist.add')}
          hitSlop={10}
          onPress={withHapticPress(() => {
            // Family card → open options so wishlist saves a specific SKU.
            if (isFamily && onPressCard) {
              onPressCard();
              return;
            }
            toggle(product);
          })}
          style={styles.wishlistBtn}>
          <MaterialCommunityIcons
            name={saved ? 'heart' : 'heart-outline'}
            size={22}
            color={saved ? colors.danger : '#ffffff'}
            style={styles.wishlistIcon}
          />
        </Pressable>
      </View>

      <View style={styles.content}>
        <View style={styles.titleRow}>
          <View style={styles.titleTextWrap}>
            <Pressable
              onPress={onPressCard}
              disabled={!onPressCard}
              style={styles.titlePress}>
              <Text
                style={[
                  styles.name,
                  {
                    color: colors.text,
                    fontSize: nameFontSize,
                    ...(nameFace
                      ? { fontFamily: nameFace, fontWeight: 'normal' as const }
                      : null),
                  },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail">
                {product.name}
              </Text>
            </Pressable>
          </View>
          {isFamily ? (
            <Pressable
              onPress={onPressCard}
              disabled={!onPressCard}
              accessibilityRole="button"
              accessibilityLabel={t('wishlist.chooseVariant')}
              style={[
                styles.plusOnly,
                {
                  width: Math.max(rs(32), 32),
                  height: Math.max(rs(32), 32),
                  borderRadius: Math.max(rs(32), 32) / 2,
                  backgroundColor: colors.primary,
                  flexShrink: 0,
                },
              ]}>
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  styles.plusGlassCover,
                  { borderRadius: Math.max(rs(32), 32) / 2 },
                ]}
              />
              <MaterialCommunityIcons name="plus" size={rs(22)} color="#FFFFFF" />
            </Pressable>
          ) : (
            <CardQtyControl
              product={product}
              onCartFeedback={onCartFeedback}
            />
          )}
        </View>

        <View
          style={[
            styles.gridPriceStrip,
            {
              flexDirection: stackPricePanel ? 'column' : 'row',
              height: stackPricePanel ? undefined : GRID_PRICE_PANEL_H,
              minHeight: stackPricePanel ? GRID_PRICE_STACK_H : undefined,
              backgroundColor: stripBg,
              borderColor: stripBorder,
            },
          ]}>
          {catalogOnly ? (
            <View style={[styles.gridPriceCell, { alignItems: 'center' }]}>
              <Pressable
                onPress={onPressCard}
                disabled={!onPressCard}
                style={styles.gridPricePress}>
                <Text
                  style={[styles.price, styles.gridPriceValue, { color: colors.primary, fontSize: priceSize }]}
                  numberOfLines={1}
                  ellipsizeMode="tail">
                  {t('products.forView')}
                </Text>
              </Pressable>
            </View>
          ) : stackPricePanel ? (
            <>
              <Pressable
                onPress={onPressCard}
                disabled={!onPressCard}
                style={styles.stackPriceRow}>
                <Text
                  style={[styles.gridPriceLabel, { color: colors.primary, fontSize: badgeSize }]}
                  numberOfLines={1}>
                  {t('products.retail')}
                </Text>
                <View style={styles.stackPriceValueWrap}>
                  <Text
                    style={[
                      styles.price,
                      styles.stackPriceValue,
                      { color: stripFg, fontSize: priceSize },
                    ]}
                    numberOfLines={1}
                    ellipsizeMode="tail">
                    {retailDisplay}
                  </Text>
                </View>
              </Pressable>
              <View
                style={[
                  styles.stackPriceDivider,
                  {
                    backgroundColor: isDark
                      ? 'rgba(255,255,255,0.35)'
                      : 'rgba(15, 118, 110, 0.35)',
                  },
                ]}
              />
              <View style={styles.stackPriceRow}>
                <Text
                  style={[
                    styles.gridPriceLabelMuted,
                    { color: colors.textMuted, fontSize: badgeSize, flexShrink: 0 },
                  ]}
                  numberOfLines={1}>
                  {hasWholesale && minQty != null && minQty > 0
                    ? t('products.wholesaleMinShort', {
                        n: formatCardNumber(minQty, language),
                      })
                    : t('products.wholesale')}
                </Text>
                {hasWholesale ? (
                  <View style={styles.stackPriceValueRow}>
                    <Text
                      style={[
                        styles.footerStripPrice,
                        styles.stackPriceValue,
                        { color: stripFg, fontSize: priceSize },
                      ]}
                      numberOfLines={1}
                      ellipsizeMode="tail">
                      {formatCardPrice(wholesale!, language)}
                    </Text>
                    {wsPercent != null ? (
                      <View style={styles.percentChip}>
                        <Text style={[styles.percentChipText, { fontSize: badgeSize }]}>
                          -{wsPercent}%
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <View style={styles.stackPriceValueWrap}>
                    <Text
                      style={[
                        styles.stackPriceValue,
                        {
                          color: colors.textMuted,
                          fontSize: 12,
                          fontWeight: '700',
                        },
                      ]}
                      numberOfLines={1}>
                      {t('products.unavailable')}
                    </Text>
                  </View>
                )}
              </View>
            </>
          ) : (
            <>
          <View style={styles.gridPriceCell}>
            <Pressable
              onPress={onPressCard}
              disabled={!onPressCard}
              style={styles.gridPricePress}>
              <Text
                style={[styles.gridPriceLabel, styles.gridPriceValue, { color: colors.primary, fontSize: badgeSize }]}
                numberOfLines={1}
                ellipsizeMode="tail">
                {t('products.retail')}
              </Text>
              <Text
                style={[styles.price, styles.gridPriceValue, { color: stripFg, fontSize: priceSize }]}
                numberOfLines={1}
                ellipsizeMode="tail">
                {retailDisplay}
              </Text>
            </Pressable>
          </View>

          {showWholesaleColumn ? (
            <>
              <View
                style={[
                  styles.gridPriceDivider,
                  {
                    backgroundColor: isDark
                      ? 'rgba(255,255,255,0.35)'
                      : 'rgba(15, 118, 110, 0.35)',
                  },
                ]}
              />

              <View style={styles.gridPriceCell}>
                {hasWholesale ? (
                  <>
                    <Text
                      style={[
                        styles.gridPriceLabelMuted,
                        styles.gridPriceValue,
                        { color: colors.textMuted, fontSize: badgeSize },
                      ]}
                      numberOfLines={1}
                      ellipsizeMode="tail">
                      {minQty != null && minQty > 0
                        ? t('products.wholesaleMinShort', { n: minQty })
                        : t('products.wholesale')}
                    </Text>
                    <View style={styles.footerStripPriceRowCentered}>
                      <Text
                        style={[styles.footerStripPrice, styles.gridPriceValue, { color: stripFg, fontSize: priceSize }]}
                        numberOfLines={1}
                        ellipsizeMode="tail">
                        {formatCardPrice(wholesale!, language)}
                      </Text>
                      {wsPercent != null ? (
                        <View style={styles.percentChip}>
                          <Text style={[styles.percentChipText, { fontSize: badgeSize }]}>
                            -{wsPercent}%
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </>
                ) : (
                  <Text
                    style={[
                      styles.gridPriceLabelMuted,
                      styles.gridPriceValue,
                      { color: colors.textMuted, fontSize: badgeSize },
                    ]}
                    numberOfLines={2}
                    ellipsizeMode="tail">
                    {t('products.notAvailableWholesale')}
                  </Text>
                )}
              </View>
            </>
          ) : null}
            </>
          )}
        </View>
      </View>
    </LiquidSurface>
  );
}

type ProductListItemProps = {
  product: Product;
  onCartFeedback?: CartFeedback;
  onPressCard?: () => void;
};

export function ProductListItem({ product, onCartFeedback, onPressCard }: ProductListItemProps) {
  const colors = useAppColors();
  const { isDark } = useThemeMode();
  const { rs } = useResponsive();
  const { fs, language, t } = useLanguage();
  const { isSaved, toggle } = useWishlist();
  const isFamily = (product.variantCount ?? 1) > 1;
  const saved = isSaved(product.id);
  const imageUri = getProductImageUri(product);
  const liquid = isLiquidUiEnabled();
  const metaSize = fs(rs(10));
  const priceSize = rs(14);
  const badgeSize = fs(rs(9));
  const nameFace = fontFamilyForContent(language, product.name, 'bold');
  const retail = retailKs(product);
  const wholesale = wholesaleKs(product);
  const minQty = wholesaleMinQtyOf(product);
  const hasWholesale = wholesale != null && wholesale > 0;
  const catalogOnly = product.canOrder === false;
  const showWholesaleColumn =
    !catalogOnly &&
    (hasWholesale || product.wholesaleUnavailable === true || retail != null);
  const retailPrice = retail ?? Math.max(0, Math.floor(product.list_price || 0));
  const familyRange =
    isFamily &&
    product.familyPriceMinKs != null &&
    product.familyPriceMaxKs != null
      ? product.familyPriceMinKs === product.familyPriceMaxKs
        ? formatPrice(product.familyPriceMinKs)
        : `${formatPrice(product.familyPriceMinKs)} – ${formatPrice(product.familyPriceMaxKs)}`
      : null;
  const retailDisplay = familyRange || formatPrice(retailPrice);
  const retailCompare =
    !isFamily &&
    product.compare_at != null &&
    Number(product.compare_at) > retailPrice
      ? Math.floor(Number(product.compare_at))
      : null;
  const promo = productPromotionOf(product);
  const wsPercent = hasWholesale ? percentOffChip(promo, 'wholesale') : null;
  const retailPercent = !isFamily ? percentOffChip(promo, 'retail') : null;
  const someSoldOut = Boolean(product.someSoldOut);
  const stripBg = liquid
    ? isDark
      ? 'rgba(42, 157, 152, 0.22)'
      : 'rgba(13, 148, 136, 0.14)'
    : colors.primaryMuted;
  const stripFg = colors.text;
  const stripBorder = liquid ? liquidGlassBorder(isDark) : colors.border;
  const btnSize = Math.max(rs(32), 32);

  return (
    <LiquidSurface
      remountKey={`list-${product.id}`}
      contentMode="backdrop"
      style={[
        styles.listItem,
        {
          borderColor: liquid ? liquidGlassBorder(isDark) : colors.border,
          backgroundColor: liquid ? undefined : colors.card,
          overflow: liquid ? 'visible' : 'hidden',
        },
      ]}
      backgroundColor={colors.card}
      cornerRadius={16}
      glassStyle="regular">
      <View style={[styles.listImageWrap, { backgroundColor: colors.inputBg }]}>
        <Pressable onPress={onPressCard} disabled={!onPressCard} style={StyleSheet.absoluteFillObject}>
          <Image
            source={{ uri: imageUri }}
            style={styles.listImage}
            contentFit="cover"
            transition={200}
          />
        </Pressable>
        {retailCompare != null || retailPercent != null ? (
          <View pointerEvents="none" style={[styles.dealBadgeRow, styles.listDealBadgeRow]}>
            {retailCompare != null ? (
              <View
                style={[
                  styles.compareBadge,
                  styles.compareBadgeInline,
                  styles.listCompareBadge,
                  {
                    backgroundColor: isDark ? colors.card : '#ffffff',
                    borderColor: liquid ? liquidGlassBorder(isDark) : colors.border,
                  },
                ]}>
                <Text
                  style={[styles.compareBadgeText, { color: colors.textMuted, fontSize: badgeSize }]}
                  numberOfLines={1}>
                  {formatPrice(retailCompare)}
                </Text>
              </View>
            ) : null}
            {retailPercent != null ? (
              <View style={[styles.percentBadge, styles.listPercentBadge]}>
                <Text style={[styles.percentBadgeText, { fontSize: badgeSize }]} numberOfLines={1}>
                  -{retailPercent}%
                </Text>
              </View>
            ) : null}
          </View>
        ) : product.ribbon ? (
          <ProductRibbonBadge ribbon={product.ribbon} />
        ) : null}
        {someSoldOut ? (
          <View
            pointerEvents="none"
            style={[
              styles.someSoldOutBadge,
              styles.listSomeSoldOutBadge,
              { backgroundColor: isDark ? 'rgba(0,0,0,0.55)' : 'rgba(68,64,60,0.75)' },
            ]}>
            <Text
              style={{ color: '#fff', fontSize: badgeSize, fontWeight: '700' }}
              numberOfLines={1}>
              {t('products.someSoldOut')}
            </Text>
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={saved ? t('wishlist.remove') : t('wishlist.add')}
          hitSlop={8}
          onPress={withHapticPress(() => {
            if (isFamily && onPressCard) {
              onPressCard();
              return;
            }
            toggle(product);
          })}
          style={styles.listWishlistBtn}>
          <MaterialCommunityIcons
            name={saved ? 'heart' : 'heart-outline'}
            size={18}
            color={saved ? colors.danger : '#ffffff'}
            style={styles.wishlistIcon}
          />
        </Pressable>
      </View>

      <View style={styles.listBody}>
        <View style={styles.listTitleRow}>
          <Pressable
            onPress={onPressCard}
            disabled={!onPressCard}
            style={styles.listNamePress}>
            <Text
              style={[
                styles.listName,
                {
                  color: colors.text,
                  fontSize: fs(rs(14)),
                  ...(nameFace
                    ? { fontFamily: nameFace, fontWeight: 'normal' as const }
                    : null),
                },
              ]}
              numberOfLines={1}
              ellipsizeMode="tail">
              {product.name}
            </Text>
          </Pressable>
          <View style={styles.listRightMeta}>
            {catalogOnly ? (
              <View style={[styles.retailBadge, { backgroundColor: colors.primaryMuted }]}>
                <Text
                  style={[styles.retailBadgeText, { color: colors.primary, fontSize: badgeSize }]}
                  numberOfLines={1}>
                  {t('products.forView')}
                </Text>
              </View>
            ) : (
              <>
                <Text
                  style={[styles.price, { color: colors.text, fontSize: priceSize }]}
                  numberOfLines={1}>
                  {retailDisplay}
                </Text>
                <View style={[styles.retailBadge, { backgroundColor: colors.primaryMuted }]}>
                  <Text
                    style={[styles.retailBadgeText, { color: colors.primary, fontSize: badgeSize }]}
                    numberOfLines={1}>
                    {t('products.retail')}
                  </Text>
                </View>
              </>
            )}
            {isFamily ? (
              <Pressable
                onPress={onPressCard}
                disabled={!onPressCard}
                accessibilityRole="button"
                accessibilityLabel={t('wishlist.chooseVariant')}
                style={[
                  styles.plusOnly,
                  {
                    width: btnSize,
                    height: btnSize,
                    borderRadius: btnSize / 2,
                    backgroundColor: colors.primary,
                  },
                ]}>
                <MaterialCommunityIcons name="plus" size={rs(22)} color="#FFFFFF" />
              </Pressable>
            ) : (
              <CardQtyControl
                product={product}
                onCartFeedback={onCartFeedback}
              />
            )}
          </View>
        </View>

        {catalogOnly ? (
          <View
            style={[
              styles.listFooterStrip,
              {
                height: LIST_FOOTER_STRIP_H,
                backgroundColor: stripBg,
                borderColor: stripBorder,
                justifyContent: 'center',
                alignItems: 'center',
              },
            ]}>
            <Text
              style={[styles.footerStripEmpty, { color: colors.primary, fontSize: metaSize, fontWeight: '800' }]}
              numberOfLines={1}>
              {t('products.forView')}
            </Text>
          </View>
        ) : showWholesaleColumn ? (
          <View
            style={[
              styles.listFooterStrip,
              {
                height: LIST_FOOTER_STRIP_H,
                backgroundColor: stripBg,
                borderColor: stripBorder,
              },
            ]}>
            {hasWholesale ? (
              <View style={styles.footerStripRow}>
                <Text
                  style={[styles.footerStripLabel, { color: stripFg, fontSize: metaSize }]}
                  numberOfLines={1}>
                  {minQty != null && minQty > 0
                    ? t('products.wholesaleMinShort', { n: minQty })
                    : t('products.wholesale')}
                </Text>
                <Text
                  style={[styles.footerStripPrice, { color: stripFg, fontSize: rs(13) }]}
                  numberOfLines={1}>
                  {formatPrice(wholesale!)}
                </Text>
                {wsPercent != null ? (
                  <View style={styles.percentChip}>
                    <Text style={[styles.percentChipText, { fontSize: badgeSize }]}>
                      -{wsPercent}%
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : (
              <Text
                style={[styles.footerStripEmpty, { color: stripFg, fontSize: metaSize }]}
                numberOfLines={1}>
                {t('products.notAvailableWholesale')}
              </Text>
            )}
          </View>
        ) : null}
      </View>
    </LiquidSurface>
  );
}

type CartLineItemProps = {
  product: Product;
  quantity: number;
  onQuantityChange: (quantity: number) => void;
  onRemove: () => void;
};

export function CartLineItem({
  product,
  quantity,
  onQuantityChange,
  onRemove,
}: CartLineItemProps) {
  const colors = useAppColors();
  const { rs } = useResponsive();
  const { fs, lh, language, t } = useLanguage();
  const imageUri = getProductImageUri(product);
  const nameFace = fontFamilyForContent(language, product.name, 'bold');
  const opacity = useRef(new Animated.Value(1)).current;
  const lineTotal = lineTotalForQty(product, quantity);
  const channelLabel = priceChannelLabel(product, t, quantity);
  const qtyHint = wholesaleQtyHint(product, quantity, t);
  const promo = productPromotionOf(product);
  const { paidQty, freeQty } = bogoCartSplit(quantity, promo);
  const showBogoSplit = promo.kind === 'bogo' && freeQty > 0;
  const stockMax =
    product.sellWhenOutOfStock === true
      ? undefined
      : product.stock == null
        ? undefined
        : Math.max(0, Math.floor(Number(product.stock) || 0));

  const animateAndRemove = () => {
    Animated.timing(opacity, {
      toValue: 0,
      duration: 220,
      useNativeDriver: true,
    }).start(() => {
      LayoutAnimation.configureNext(
        LayoutAnimation.create(220, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity),
      );
      onRemove();
    });
  };

  const handleDecreaseAtMin = () => {
    animateAndRemove();
  };

  const notifyStockMax = () => {
    if (stockMax == null || stockMax <= 0) return;
    showAlert(
      t('checkout.stockShortageTitle'),
      t('products.onlyNLeft', { n: stockMax }),
    );
  };

  return (
    <Animated.View style={{ opacity }}>
      <View style={styles.cartItem}>
        <View style={[styles.cartImageWrap, { backgroundColor: colors.inputBg }]}>
          <Image
            source={{ uri: imageUri }}
            style={styles.cartImage}
            contentFit="cover"
            transition={200}
          />
        </View>

        <View style={styles.cartContent}>
          <View style={styles.cartTopRow}>
            <Text
              style={[
                styles.cartName,
                {
                  color: colors.text,
                  fontSize: fs(rs(16)),
                  lineHeight: lh(16),
                  ...(nameFace
                    ? { fontFamily: nameFace, fontWeight: 'normal' as const }
                    : null),
                },
              ]}
              numberOfLines={2}>
              {product.name}
            </Text>
            <IconButton
              icon="trash-can-outline"
              size={20}
              iconColor={colors.danger}
              onPress={animateAndRemove}
              style={styles.trashButton}
            />
          </View>

          <Text
            style={[styles.priceChannel, { color: colors.textMuted, fontSize: fs(rs(9)) }]}
            numberOfLines={1}>
            {showBogoSplit
              ? t('cart.bogoPaid', { n: paidQty })
              : channelLabel}
          </Text>
          {qtyHint && !showBogoSplit ? (
            <Text
              style={[styles.priceHint, { color: colors.textMuted, fontSize: fs(rs(9)), marginBottom: 4 }]}
              numberOfLines={2}>
              {qtyHint}
            </Text>
          ) : null}

          <View style={styles.cartBottomRow}>
            <Text style={[styles.cartPrice, { color: colors.primary, fontSize: rs(16) }]}>
              {formatPrice(lineTotal)}
            </Text>

            <QuantityStepper
              value={quantity}
              onChange={onQuantityChange}
              onDecreaseAtMin={handleDecreaseAtMin}
              max={stockMax}
              onAttemptAboveMax={notifyStockMax}
              fontSize={rs(15)}
              iconSize={16}
              borderColor={colors.border}
              backgroundColor={colors.inputBg}
              textColor={colors.text}
            />
          </View>
        </View>
      </View>

      {showBogoSplit ? (
        <View style={[styles.cartItem, styles.cartFreeItem]}>
          <View
            style={[
              styles.cartImageWrap,
              { backgroundColor: colors.inputBg, opacity: 0.85 },
            ]}>
            <Image
              source={{ uri: imageUri }}
              style={styles.cartImage}
              contentFit="cover"
              transition={200}
            />
          </View>
          <View style={styles.cartContent}>
            <Text
              style={[
                styles.cartName,
                {
                  color: colors.text,
                  fontSize: fs(rs(16)),
                  lineHeight: lh(16),
                  ...(nameFace
                    ? { fontFamily: nameFace, fontWeight: 'normal' as const }
                    : null),
                },
              ]}
              numberOfLines={2}>
              {product.name}
            </Text>
            <Text
              style={[styles.priceChannel, { color: colors.primary, fontSize: fs(rs(9)), fontWeight: '700' }]}
              numberOfLines={1}>
              {t('cart.bogoFree', {
                buy: promo.buyQty ?? 1,
                get: promo.getQty ?? 1,
              })}
              {` · ×${freeQty}`}
            </Text>
            <View style={styles.cartBottomRow}>
              <Text style={[styles.cartPrice, { color: colors.primary, fontSize: rs(16) }]}>
                {t('cart.bogoFreePrice')}
              </Text>
            </View>
          </View>
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    marginBottom: 12,
    overflow: 'hidden',
    borderRadius: 16,
    borderWidth: 1,
  },
  imageWrap: {
    width: '100%',
    aspectRatio: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  wishlistBtn: {
    position: 'absolute',
    right: 8,
    top: 8,
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  wishlistIcon: {
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  content: {
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
    minHeight: 32,
  },
  titleTextWrap: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
  },
  titlePress: {
    width: '100%',
  },
  name: {
    fontWeight: '700',
    width: '100%',
    overflow: 'hidden',
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  retailBadge: {
    flexShrink: 0,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  retailBadgeText: {
    fontWeight: '800',
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  gridPriceStrip: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  gridPriceCell: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 10,
    justifyContent: 'center',
    gap: 3,
    overflow: 'hidden',
  },
  gridPriceCellPhone: {
    paddingHorizontal: 6,
  },
  gridPricePress: {
    width: '100%',
    minWidth: 0,
    overflow: 'hidden',
  },
  gridPriceValue: {
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  gridPriceDivider: {
    width: 1,
    alignSelf: 'stretch',
    marginVertical: 8,
  },
  gridPriceLabel: {
    fontWeight: '700',
    letterSpacing: 0.2,
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  gridPriceLabelMuted: {
    fontWeight: '600',
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  stackPriceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 8,
    minWidth: 0,
  },
  stackPriceValueWrap: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  stackPriceValueRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  stackPriceValue: {
    flexShrink: 1,
    textAlign: 'right',
    maxWidth: '100%',
  },
  stackPriceDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 8,
  },
  someSoldOutBadge: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    zIndex: 3,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  listSomeSoldOutBadge: {
    left: 6,
    bottom: 6,
  },
  dealBadgeRow: {
    position: 'absolute',
    left: 8,
    top: 8,
    zIndex: 2,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
    maxWidth: '72%',
  },
  listDealBadgeRow: {
    left: 4,
    top: 4,
    maxWidth: 64,
    gap: 3,
  },
  compareBadge: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: StyleSheet.hairlineWidth,
  },
  compareBadgeInline: {
    position: 'relative',
    left: 0,
    top: 0,
  },
  listCompareBadge: {
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  compareBadgeText: {
    fontWeight: '700',
    textDecorationLine: 'line-through',
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  percentBadge: {
    backgroundColor: '#facc15',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  listPercentBadge: {
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  percentBadgeText: {
    color: '#111827',
    fontWeight: '800',
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 32,
  },
  priceCol: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  priceInline: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: 6,
  },
  priceChannel: {
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 1,
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  priceHint: {
    fontWeight: '500',
    marginTop: 2,
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  price: {
    flexShrink: 1,
    fontWeight: '700',
    overflow: 'hidden',
    maxWidth: '100%',
  },
  priceStrike: {
    flexShrink: 1,
    fontWeight: '500',
    textDecorationLine: 'line-through',
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  footerStrip: {
    marginTop: 10,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  footerStripStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 2,
  },
  footerStripLine: {
    width: '100%',
  },
  footerStripLineCentered: {
    alignItems: 'center',
  },
  footerStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  footerStripLabelStacked: {
    fontWeight: '600',
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  footerStripLabel: {
    flex: 1,
    minWidth: 0,
    fontWeight: '600',
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  footerStripPriceRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footerStripPriceRowCentered: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
    maxWidth: '100%',
  },
  footerStripPrice: {
    flexShrink: 1,
    fontWeight: '800',
    overflow: 'hidden',
    maxWidth: '100%',
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  footerStripEmpty: {
    fontWeight: '700',
    textAlign: 'center',
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  percentChip: {
    backgroundColor: '#facc15',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  percentChipText: {
    color: '#111827',
    fontWeight: '800',
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  plusOnly: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
  },
  /** Full-button fake frost on top of solid primary. */
  plusGlassCover: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.4)',
  },
  qtyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexGrow: 0,
    flexShrink: 0,
    borderRadius: 999,
    paddingHorizontal: 3,
    paddingVertical: 3,
    gap: 2,
  },
  pillSideBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 0,
    flexShrink: 0,
  },
  qtyInput: {
    // Fixed width — RN Web TextInput expands to fill the row without this.
    width: 36,
    flexGrow: 0,
    flexShrink: 0,
    paddingHorizontal: 2,
    paddingVertical: 0,
    textAlign: 'center',
    fontWeight: '700',
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' as const } : null),
    ...(Platform.OS === 'android'
      ? { includeFontPadding: false, textAlignVertical: 'center' as const }
      : { includeFontPadding: false }),
  },
  listItem: {
    marginBottom: 12,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 12,
  },
  listImageWrap: {
    width: 88,
    height: 88,
    overflow: 'hidden',
    borderRadius: 14,
    position: 'relative',
    flexShrink: 0,
  },
  listWishlistBtn: {
    position: 'absolute',
    right: 4,
    top: 4,
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  listImage: {
    width: '100%',
    height: '100%',
  },
  listBody: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    gap: 8,
  },
  listTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  listNamePress: {
    flex: 1,
    minWidth: 0,
  },
  listName: {
    fontWeight: '700',
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  },
  listRightMeta: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  listFooterStrip: {
    width: '100%',
    borderRadius: 10,
    paddingHorizontal: 10,
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  cartItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 14,
  },
  cartFreeItem: {
    paddingTop: 0,
    marginTop: -4,
    opacity: 0.98,
  },
  cartImageWrap: {
    width: 68,
    height: 68,
    overflow: 'hidden',
    borderRadius: 16,
  },
  cartImage: {
    width: '100%',
    height: '100%',
  },
  cartContent: {
    flex: 1,
    marginLeft: 14,
    justifyContent: 'center',
  },
  cartTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  cartName: {
    flex: 1,
    marginRight: 8,
    fontWeight: '700',
  },
  trashButton: {
    margin: 0,
    marginTop: -4,
    width: 36,
    height: 36,
  },
  cartPrice: {
    fontWeight: '700',
    flexShrink: 1,
  },
  cartBottomRow: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
});
