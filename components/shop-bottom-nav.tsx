import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter, type Href } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCart } from '@/contexts/cart-context';
import { useChat } from '@/contexts/chat-context';
import { useLanguage } from '@/contexts/language-context';
import { useAppColors, useThemeMode } from '@/contexts/theme-context';
import { useResponsive } from '@/hooks/use-responsive';
import { hapticLight } from '@/utils/haptics';
import {
  isLiquidTabBarEnabled,
  LIQUID_TAB_PILL_HEIGHT,
  liquidTabBarIconInactive,
  liquidTabBarLabelInactive,
  liquidTabBarUnderlay,
  liquidTabBarWash,
} from '@/utils/liquid-ui';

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
 * Same rule as main tabs: show on phone / native / browser &lt; 768; hide on website ≥ 768.
 */
export function ShopBottomNav() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useAppColors();
  const { isDark } = useThemeMode();
  const { t, fs, language } = useLanguage();
  const { showBottomNav } = useResponsive();
  const { totalItems } = useCart();
  const { unreadCount } = useChat();

  /** Previous rule: never show bottom nav on wide website chrome. */
  if (!showBottomNav) return null;

  const floating =
    Platform.OS !== 'android' && isLiquidTabBarEnabled();
  const bottomPad = floating ? Math.max(insets.bottom, 10) : Math.max(insets.bottom, 8);
  const inactiveColor = floating
    ? liquidTabBarIconInactive(isDark)
    : colors.tabIconDefault;
  const inactiveLabel = floating
    ? liquidTabBarLabelInactive(isDark)
    : colors.tabIconDefault;

  const barInner = (
    <View style={styles.row}>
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
              <MaterialIcons name={tab.icon} size={22} color={inactiveColor} />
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
                color: inactiveLabel,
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

  if (floating) {
    return (
      <View pointerEvents="box-none" style={[styles.floatWrap, { paddingBottom: bottomPad }]}>
        <View
          style={[
            styles.pill,
            {
              backgroundColor: liquidTabBarWash(isDark),
              borderColor: liquidTabBarUnderlay(isDark),
              height: LIQUID_TAB_PILL_HEIGHT + (language === 'my' ? 4 : 0),
            },
          ]}>
          {barInner}
        </View>
      </View>
    );
  }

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
      {barInner}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
  },
  floatWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    zIndex: 20,
  },
  pill: {
    width: '88%',
    maxWidth: 420,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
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
