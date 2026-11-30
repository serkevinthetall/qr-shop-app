import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { SectionList, StyleSheet, Text, View } from 'react-native';
import { Button } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CartLineItem } from '@/components/products/product-card';
import { useCart, type CartShopGroup } from '@/contexts/cart-context';
import { useLanguage } from '@/contexts/language-context';
import { useLiquidTabBarScrollProps } from '@/contexts/liquid-tab-bar-visibility';
import { useAppColors } from '@/contexts/theme-context';
import { useResponsive } from '@/hooks/use-responsive';
import { formatPrice } from '@/types/product';
import { withHapticPress } from '@/utils/haptics';
import { tabScreenBottomPadding } from '@/utils/liquid-ui';

type CartSection = {
  shopId: string;
  shopName: string;
  subtotal: number;
  itemCount: number;
  data: CartShopGroup['items'];
};

export default function CartScreen() {
  const router = useRouter();
  const colors = useAppColors();
  const { rs, horizontalPadding, contentMaxWidth, isWebsiteLayout } = useResponsive();
  const topEdges = isWebsiteLayout ? ([] as const) : (['top'] as const);
  const tabBarScrollProps = useLiquidTabBarScrollProps();
  const {
    shopGroups,
    productItems,
    updateQuantity,
    removeFromCart,
    syncDeliveryFee,
  } = useCart();
  const { t, fs, lh } = useLanguage();

  useFocusEffect(
    useCallback(() => {
      if (productItems.length) {
        void syncDeliveryFee();
      }
    }, [productItems.length, syncDeliveryFee]),
  );

  const sections = useMemo<CartSection[]>(
    () =>
      shopGroups.map((group) => ({
        shopId: group.shopId,
        shopName: group.shopName,
        subtotal: group.subtotal,
        itemCount: group.itemCount,
        data: group.items,
      })),
    [shopGroups],
  );

  if (!sections.length) {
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
        <SectionList
          sections={sections}
          keyExtractor={(item) => String(item.product.id)}
          contentContainerStyle={styles.listContent}
          style={{ backgroundColor: colors.background }}
          stickySectionHeadersEnabled={false}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          {...tabBarScrollProps}
          renderSectionHeader={({ section }) => (
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Text
                  style={[
                    styles.sectionTitle,
                    { color: colors.text, fontSize: fs(rs(15)), lineHeight: lh(15) },
                  ]}
                  numberOfLines={1}>
                  {section.shopName}
                </Text>
                <Text
                  style={{
                    color: colors.textMuted,
                    fontSize: fs(rs(12)),
                    lineHeight: lh(12),
                  }}>
                  {t('cart.itemsCount', { count: section.itemCount })}
                </Text>
              </View>
            </View>
          )}
          renderItem={({ item }) => (
            <CartLineItem
              product={item.product}
              quantity={item.quantity}
              onQuantityChange={(nextQuantity) => updateQuantity(item.product.id, nextQuantity)}
              onRemove={() => removeFromCart(item.product.id)}
            />
          )}
          renderSectionFooter={({ section }) => (
            <View style={[styles.sectionFooter, { borderColor: colors.border }]}>
              <View style={styles.summaryRow}>
                <Text
                  style={{
                    color: colors.textMuted,
                    fontSize: fs(rs(13)),
                    lineHeight: lh(13),
                  }}>
                  {t('cart.subtotal')}
                </Text>
                <Text
                  style={{
                    color: colors.text,
                    fontSize: fs(rs(14)),
                    lineHeight: lh(14),
                    fontWeight: '700',
                  }}>
                  {formatPrice(section.subtotal)}
                </Text>
              </View>
              <Button
                mode="contained"
                icon="arrow-right"
                onPress={withHapticPress(
                  () =>
                    router.push(
                      `/checkout?shopId=${encodeURIComponent(section.shopId)}` as Href,
                    ),
                  'medium',
                )}
                style={styles.shopCheckoutButton}
                contentStyle={styles.checkoutButton}
                labelStyle={{ fontSize: fs(rs(14)), lineHeight: lh(14), fontWeight: '700' }}>
                {t('cart.checkoutShop')}
              </Button>
            </View>
          )}
        />
      </View>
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
  listContent: {
    paddingBottom: tabScreenBottomPadding(),
    paddingRight: 4,
  },
  sectionHeader: {
    marginTop: 8,
    marginBottom: 8,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionTitle: {
    flex: 1,
    fontWeight: '800',
  },
  sectionFooter: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 18,
    marginTop: 4,
  },
  shopCheckoutButton: {
    marginTop: 8,
    borderRadius: 12,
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
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  checkoutButton: {
    paddingVertical: 6,
    flexDirection: 'row-reverse',
  },
});
