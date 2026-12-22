import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DetailHeaderBar } from '@/components/detail-header-bar';
import { ProductCard } from '@/components/products/product-card';
import { useLanguage } from '@/contexts/language-context';
import { useProductQuickView } from '@/contexts/product-quick-view-context';
import { useAppColors } from '@/contexts/theme-context';
import { useWishlist } from '@/contexts/wishlist-context';
import { useResponsive } from '@/hooks/use-responsive';
import { variantAttrLabel } from '@/lib/product-variants';
import { rememberProductPreview } from '@/services/product-preview-cache';
import type { Product } from '@/types/product';
import { isLiquidUiEnabled } from '@/utils/liquid-ui';

export default function WishlistScreen() {
  const router = useRouter();
  const colors = useAppColors();
  const { t, fs, lh } = useLanguage();
  const { openProductQuickView } = useProductQuickView();
  const { items, count, hasItems, clear } = useWishlist();
  const { horizontalPadding, contentMaxWidth, gridGap, gridColumns, width } =
    useResponsive();
  const liquid = isLiquidUiEnabled();
  /** Actual grid row width after padding / max-width — drives card size on resize. */
  const [gridWidth, setGridWidth] = useState(0);

  const cols = Math.max(1, gridColumns);
  const cardWidth = useMemo(() => {
    if (gridWidth > 0) {
      return Math.floor((gridWidth - gridGap * (cols - 1)) / cols);
    }
    // Fallback before first layout (same formula as Home).
    const usable = Math.min(width, contentMaxWidth) - horizontalPadding * 2;
    return Math.max(1, Math.floor((usable - gridGap * (cols - 1)) / cols));
  }, [gridWidth, gridGap, cols, width, contentMaxWidth, horizontalPadding]);

  const openDetail = (item: Product) => {
    rememberProductPreview(item);
    openProductQuickView(item);
  };

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: colors.background }]}
      edges={liquid ? [] : ['top']}>
      <DetailHeaderBar title={t('wishlist.title')} />
      {!hasItems ? (
        <View style={styles.empty}>
          <MaterialIcons name="favorite-border" size={40} color={colors.textMuted} />
          <Text
            style={{
              marginTop: 12,
              color: colors.text,
              fontWeight: '800',
              fontSize: fs(18),
              lineHeight: lh(18),
            }}>
            {t('wishlist.empty')}
          </Text>
          <Text
            style={{
              marginTop: 6,
              color: colors.textMuted,
              textAlign: 'center',
              fontSize: fs(13),
              lineHeight: lh(13),
              paddingHorizontal: 24,
            }}>
            {t('wishlist.emptyHint')}
          </Text>
          <Button
            mode="contained"
            onPress={() => router.push('/(tabs)' as Href)}
            style={{ marginTop: 20, alignSelf: 'center' }}>
            {t('wishlist.browseProducts')}
          </Button>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: horizontalPadding,
            paddingTop: 12,
            paddingBottom: 28,
            maxWidth: contentMaxWidth,
            width: '100%',
            alignSelf: 'center',
          }}>
          <View style={styles.countRow}>
            <Text style={{ color: colors.textMuted, fontSize: fs(13) }}>
              {count === 1
                ? t('wishlist.savedOne', { n: count })
                : t('wishlist.savedMany', { n: count })}
            </Text>
            <Pressable onPress={clear} hitSlop={8}>
              <Text style={{ color: colors.primary, fontWeight: '700', fontSize: fs(12) }}>
                {t('wishlist.clearAll')}
              </Text>
            </Pressable>
          </View>
          <View
            key={`wish-grid-${cols}`}
            style={[styles.grid, { gap: gridGap }]}
            onLayout={(event) => {
              const next = Math.round(event.nativeEvent.layout.width);
              if (next > 0 && next !== gridWidth) setGridWidth(next);
            }}>
            {items.map((item) => {
              const label = variantAttrLabel(item);
              const display: Product = {
                ...item,
                // One wishlist row = one SKU (never a collapsed family).
                variantCount: 1,
                name:
                  label && !String(item.name || '').includes(label)
                    ? `${item.name} · ${label}`
                    : item.name,
              };
              return (
                <View key={item.id} style={{ width: cardWidth, maxWidth: '100%' }}>
                  <ProductCard
                    product={display}
                    width={cardWidth}
                    onPressCard={() => openDetail(item)}
                  />
                </View>
              );
            })}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
  },
});
