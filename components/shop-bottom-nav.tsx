import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCart } from '@/contexts/cart-context';
import { useChat } from '@/contexts/chat-context';
import { useLanguage } from '@/contexts/language-context';
import { useAppColors } from '@/contexts/theme-context';
import { useResponsive } from '@/hooks/use-responsive';
import { hapticLight } from '@/utils/haptics';

type TabKey = 'products' | 'cart' | 'orders' | 'account';

const TABS: {
  key: TabKey;
  href: Href;
  icon: keyof typeof MaterialIcons.glyphMap;
  labelKey: 'tabs.products' | 'tabs.cart' | 'tabs.orders' | 'tabs.account';
}[] = [
  { key: 'products', href: '/(tabs)' as Href, icon: 'storefront', labelKey: 'tabs.products' },
  { key: 'cart', href: '/(tabs)/cart' as Href, icon: 'shopping-cart', labelKey: 'tabs.cart' },
  { key: 'orders', href: '/(tabs)/orders' as Href, icon: 'receipt-long', labelKey: 'tabs.orders' },
  { key: 'account', href: '/(tabs)/account' as Href, icon: 'person', labelKey: 'tabs.account' },
];

/**
 * Phone bottom bar for the root shop storefront (outside Tabs navigator).
 * Hidden on website layout — same rule as the main tab bar.
 */
export function ShopBottomNav() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useAppColors();
  const { t, fs, language } = useLanguage();
  const { showBottomNav } = useResponsive();
  const { totalItems } = useCart();
  const { unreadCount } = useChat();

  if (!showBottomNav) return null;

  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.tabBarBorder,
          paddingBottom: bottomPad,
          paddingTop: language === 'my' ? 6 : 8,
        },
      ]}>
      {TABS.map((tab) => {
        const badgeCount =
          tab.key === 'cart' ? totalItems : tab.key === 'account' ? unreadCount : 0;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="button"
            accessibilityLabel={t(tab.labelKey)}
            onPress={() => {
              hapticLight();
              router.push(tab.href);
            }}
            style={styles.item}
            hitSlop={4}>
            <View style={styles.iconWrap}>
              <MaterialIcons name={tab.icon} size={22} color={colors.tabIconDefault} />
              {badgeCount > 0 ? (
                <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                  <Text style={styles.badgeText}>
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text
              style={{
                color: colors.tabIconDefault,
                fontSize: fs(10),
                fontWeight: '600',
                marginTop: 2,
              }}
              numberOfLines={1}>
              {t(tab.labelKey)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  iconWrap: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '700',
    lineHeight: 11,
  },
});
