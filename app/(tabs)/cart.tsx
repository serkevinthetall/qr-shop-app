import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Button } from 'react-native-paper';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { CartLineItem } from '@/components/products/product-card';
import { LiquidSurface } from '@/components/liquid-surface';
import { useCart } from '@/contexts/cart-context';
import { useLanguage } from '@/contexts/language-context';
import { useLiquidTabBarScrollProps } from '@/contexts/liquid-tab-bar-visibility';
import { useAppColors } from '@/contexts/theme-context';
import { useResponsive } from '@/hooks/use-responsive';
import { formatPrice } from '@/types/product';
import { withHapticPress } from '@/utils/haptics';
import { liquidTabBarClearance, tabScreenBottomPadding } from '@/utils/liquid-ui';

export default function CartScreen() {
  const router = useRouter();
  const colors = useAppColors();
  const insets = useSafeAreaInsets();
  const { rs, horizontalPadding, contentMaxWidth, isWebsiteLayout } = useResponsive();
  const topEdges = isWebsiteLayout ? ([] as const) : (['top'] as const);
  const tabBarScrollProps = useLiquidTabBarScrollProps();
  const {
    productItems,
    cartShopName,
    totalAmount,
    totalItems,
    deliveryFeeAmount,
    isDeliveryFeeLoading,
    updateQuantity,
    removeFromCart,
    syncDeliveryFee,
  } = useCart();
  const { t, fs, lh } = useLanguage();
  const footerExtraBottom = liquidTabBarClearance(insets.bottom);

  useFocusEffect(
    useCallback(() => {
      if (productItems.length) {
        void syncDeliveryFee();
      }
    }, [productItems.length, syncDeliveryFee]),
  );

  const deliveryFeeLabel = useMemo(() => {
    if (isDeliveryFeeLoading && deliveryFeeAmount <= 0) {
      return t('cart.deliveryLoading');
    }
    return formatPrice(Math.max(0, deliveryFeeAmount));
  }, [deliveryFeeAmount, isDeliveryFeeLoading, t]);

  const listData = useMemo(() => productItems, [productItems]);

  if (!listData.length) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={topEdges}>
        <View style={[styles.emptyWrap, { paddingHorizontal: horizontalPadding }]}>
          <Text style={[styles.emptyText, { color: colors.textMuted, fontSize: fs(rs(15)), lineHeight: lh(15) }]}>
            {t('cart.empty')}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={topEdges}>
      <View style={[styles.content, { paddingHorizontal: horizontalPadding, maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}>
        <FlatList
          data={listData}
          keyExtractor={(item) => String(item.product.id)}
          contentContainerStyle={styles.listContent}
          style={{ backgroundColor: colors.background }}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          {...tabBarScrollProps}
          renderItem={({ item }) => (
            <CartLineItem
              product={item.product}
              quantity={item.quantity}
              onQuantityChange={(nextQuantity) => updateQuantity(item.product.id, nextQuantity)}
              onRemove={() => removeFromCart(item.product.id)}
            />
          )}
        />
      </View>

      <LiquidSurface
        style={[
          styles.footer,
          {
            paddingHorizontal: horizontalPadding,
            // Keep checkout above the floating liquid pill when that bar is on.
            paddingBottom: 16 + footerExtraBottom,
          },
        ]}
        backgroundColor={colors.surface}
        glassStyle="regular">
        <View style={[styles.footerInner, { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}>
          <View style={styles.handle}>
            <View style={[styles.handleBar, { backgroundColor: colors.border }]} />
          </View>

          {cartShopName ? (
            <View style={styles.summaryRow}>
              <Text
                style={[
                  styles.summaryLabel,
                  { color: colors.textMuted, fontSize: fs(rs(13)), lineHeight: lh(13) },
                ]}>
                {t('cart.oneShopOnly')}
              </Text>
              <Text
                style={[
                  styles.summaryValue,
                  { color: colors.text, fontSize: fs(rs(13)), lineHeight: lh(13), fontWeight: '600' },
                ]}
                numberOfLines={1}>
                {cartShopName}
              </Text>
            </View>
          ) : null}

          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: colors.textMuted, fontSize: fs(rs(14)), lineHeight: lh(14) }]}>
              {t('cart.quantity')}
            </Text>
            <Text style={[styles.summaryValue, { color: colors.text, fontSize: fs(rs(14)), lineHeight: lh(14) }]}>
              {t('cart.itemsCount', { count: totalItems })}
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: colors.textMuted, fontSize: fs(rs(14)), lineHeight: lh(14) }]}>
              {t('cart.deliveryFee')}
            </Text>
            <Text style={[styles.summaryValue, { color: colors.text, fontSize: fs(rs(14)), lineHeight: lh(14) }]}>
              {deliveryFeeLabel}
            </Text>
          </View>

          <View style={[styles.divider, { borderTopColor: colors.border }]} />

          <View style={styles.summaryRow}>
            <Text style={[styles.totalLabel, { color: colors.text, fontSize: fs(rs(16)), lineHeight: lh(16) }]}>
              {t('common.total')}
            </Text>
            <Text style={[styles.totalValue, { color: colors.primary, fontSize: rs(22) }]}>
              {formatPrice(totalAmount)}
            </Text>
          </View>

          <Button
            mode="contained"
            icon="arrow-right"
            onPress={withHapticPress(() => router.push('/checkout' as Href), 'medium')}
            style={styles.checkoutButtonWrap}
            contentStyle={styles.checkoutButton}
            labelStyle={{ fontSize: fs(rs(15)), lineHeight: lh(15), fontWeight: '700' }}>
            {t('cart.proceedToCheckout')}
          </Button>
        </View>
      </LiquidSurface>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingTop: 16,
  },
  title: {
    fontWeight: '700',
    marginBottom: 16,
  },
  listContent: {
    paddingBottom: tabScreenBottomPadding(),
    paddingRight: 4,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    marginTop: 8,
    textAlign: 'center',
    lineHeight: 22,
  },
  footer: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
    paddingBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 12,
  },
  footerInner: {},
  handle: {
    alignItems: 'center',
    marginBottom: 12,
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  summaryLabel: {
    fontWeight: '500',
  },
  summaryValue: {
    fontWeight: '600',
  },
  divider: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    marginBottom: 12,
  },
  totalLabel: {
    fontWeight: '700',
  },
  totalValue: {
    fontWeight: '800',
  },
  checkoutButtonWrap: {
    marginTop: 6,
    borderRadius: 14,
  },
  checkoutButton: {
    paddingVertical: 8,
    flexDirection: 'row-reverse',
  },
});
