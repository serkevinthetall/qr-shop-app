import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter, type Href } from 'expo-router';
import {
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HapticTabPressable } from '@/components/haptic-tab';
import { useCart } from '@/contexts/cart-context';
import { useChat } from '@/contexts/chat-context';
import { useLanguage } from '@/contexts/language-context';
import { useAppColors, useThemeMode } from '@/contexts/theme-context';
import { useResponsive } from '@/hooks/use-responsive';
import {
  ANDROID_TAB_BAR_CONTENT_HEIGHT,
  LIQUID_TAB_PILL_HEIGHT,
  liquidTabBarIconInactive,
  liquidTabBarLabelInactive,
} from '@/utils/liquid-ui';

type TabKey = 'products' | 'cart' | 'orders' | 'account';

/** Same width ratio as main Home `LiquidFloatingTabBar`. */
const PILL_WIDTH_RATIO = 0.8;

const TABS: {
  key: TabKey;
  href: Href;
  icon: keyof typeof MaterialIcons.glyphMap;
  labelKey: 'tabs.products' | 'tabs.cart' | 'tabs.orders' | 'tabs.account';
}[] = [
  { key: 'products', href: '/(tabs)' as Href, icon: 'inventory-2', labelKey: 'tabs.products' },
  { key: 'cart', href: '/(tabs)/cart' as Href, icon: 'shopping-cart', labelKey: 'tabs.cart' },
  { key: 'orders', href: '/(tabs)/orders' as Href, icon: 'receipt-long', labelKey: 'tabs.orders' },
  { key: 'account', href: '/(tabs)/account' as Href, icon: 'person', labelKey: 'tabs.account' },
];

/**
 * Phone bottom bar for the shop storefront (outside Tabs).
 * iOS (+ web phone): solid floating white pill. Android: flat strip.
 * Tab press = same haptic + pop + easter burst as Home.
 */
export function ShopBottomNav() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const colors = useAppColors();
  const { isDark } = useThemeMode();
  const { t, language } = useLanguage();
  const { showBottomNav } = useResponsive();
  const { totalItems } = useCart();
  const { unreadCount } = useChat();

  if (!showBottomNav) return null;

  const isAndroid = Platform.OS === 'android';
  const isMyanmar = language === 'my';
  const floating = !isAndroid;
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
        const label = t(tab.labelKey);
        return (
          <HapticTabPressable
            key={tab.key}
            accessibilityLabel={label}
            onPress={() => router.push(tab.href)}
            style={styles.item}>
            <View style={styles.itemInner}>
              <View style={styles.iconWrap}>
                <MaterialIcons name={tab.icon} size={24} color={inactiveColor} />
                {badgeCount > 0 ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {badgeCount > 99 ? '99+' : badgeCount}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                // Don't clip Myanmar ink (same as MarketplaceTabBar).
                allowFontScaling={false}
                style={[
                  styles.tabLabel,
                  floating ? styles.tabLabelFloating : styles.tabLabelFlat,
                  isMyanmar ? styles.tabLabelMyanmar : null,
                  { color: inactiveLabel },
                ]}>
                {label}
              </Text>
            </View>
          </HapticTabPressable>
        );
      })}
    </View>
  );

  if (floating) {
    const pillWidth = Math.round(width * PILL_WIDTH_RATIO);
    const pillHeight = LIQUID_TAB_PILL_HEIGHT + (isMyanmar ? 4 : 0);
    const pillBg = isDark ? colors.tabBar : '#FFFFFF';
    return (
      <View pointerEvents="box-none" style={styles.barDock}>
        <View
          style={[
            styles.barShell,
            {
              width: pillWidth,
              height: pillHeight,
              marginBottom: Math.max(insets.bottom, 12),
              backgroundColor: pillBg,
            },
          ]}>
          {barInner}
        </View>
      </View>
    );
  }

  const androidBottomPad = Math.max(insets.bottom, 8);
  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.tabBarBorder,
          ...(isAndroid
            ? {
                height:
                  ANDROID_TAB_BAR_CONTENT_HEIGHT +
                  androidBottomPad +
                  (isMyanmar ? 4 : 0),
                paddingTop: 6,
                paddingBottom: androidBottomPad,
                elevation: 0,
                shadowOpacity: 0,
              }
            : {
                paddingBottom: androidBottomPad,
                paddingTop: isMyanmar ? 4 : 8,
              }),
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
  barDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    zIndex: 20,
  },
  barShell: {
    borderRadius: 999,
    overflow: 'visible',
    paddingHorizontal: 8,
    paddingTop: 4,
    paddingBottom: 4,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
  },
  item: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemInner: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  iconWrap: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontWeight: '600',
    textAlign: 'center',
    width: '100%',
    includeFontPadding: false,
    overflow: 'visible',
    ...(Platform.OS === 'android'
      ? { textAlignVertical: 'center' as const }
      : null),
  },
  tabLabelFloating: {
    fontSize: 10,
    marginTop: 1,
  },
  tabLabelFlat: {
    fontSize: 12,
    marginTop: 2,
  },
  tabLabelMyanmar: {
    fontSize: 11,
    lineHeight: 16,
    paddingTop: Platform.OS === 'android' ? 1 : 0,
  },
  badge: {
    position: 'absolute',
    right: -8,
    top: -4,
    minHeight: 16,
    minWidth: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: '#ef4444',
    paddingHorizontal: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#fff',
  },
});
