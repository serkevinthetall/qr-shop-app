'use no memo';

import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Redirect, Tabs } from 'expo-router';
import { BottomTabBar, type BottomTabBarProps } from 'expo-router/tabs';
import React from 'react';
import {
  Animated,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HapticTab } from '@/components/haptic-tab';
import { LoadingScreen } from '@/components/loading-screen';
import { WebsiteHeader } from '@/components/web/website-header';
import { useAuth } from '@/contexts/auth-context';
import { useCart } from '@/contexts/cart-context';
import { useChat } from '@/contexts/chat-context';
import { useLanguage } from '@/contexts/language-context';
import {
  LiquidTabBarVisibilityProvider,
  useLiquidTabBarTranslateY,
} from '@/contexts/liquid-tab-bar-visibility';
import { useAppColors, useThemeMode } from '@/contexts/theme-context';
import { useResponsive } from '@/hooks/use-responsive';
import {
  ANDROID_TAB_BAR_CONTENT_HEIGHT,
  LIQUID_TAB_PILL_HEIGHT,
  liquidTabBarIconActive,
  liquidTabBarIconHaloFill,
  liquidTabBarIconInactive,
  liquidTabBarLabelActive,
  liquidTabBarLabelInactive,
} from '@/utils/liquid-ui';

const PILL_HEIGHT = LIQUID_TAB_PILL_HEIGHT;
const PILL_WIDTH_RATIO = 0.8;
const ANDROID_TAB_CONTENT_HEIGHT = ANDROID_TAB_BAR_CONTENT_HEIGHT;
const ICON_SLOT = 28;

function TabIconSlot({ children }: { children: React.ReactNode }) {
  return <View style={styles.iconSlot}>{children}</View>;
}

/** Static teal halo for the focused icon on the floating pill only. */
function TabIconHalo({
  focused,
  enabled,
  isDark,
  children,
}: {
  focused: boolean;
  enabled: boolean;
  isDark: boolean;
  children: React.ReactNode;
}) {
  if (!enabled) {
    return <TabIconSlot>{children}</TabIconSlot>;
  }

  const haloFill = liquidTabBarIconHaloFill(isDark, focused);

  return (
    <View style={[styles.iconHalo, haloFill ? { backgroundColor: haloFill } : null]}>
      {children}
    </View>
  );
}

function CartTabIcon({
  color,
  size,
  focused,
  floating,
  isDark,
}: {
  color: string;
  size?: number;
  focused: boolean;
  floating: boolean;
  isDark: boolean;
}) {
  const { totalItems } = useCart();

  return (
    <TabIconHalo focused={focused} enabled={floating} isDark={isDark}>
      <View style={styles.cartIconWrap}>
        <MaterialIcons name="shopping-cart" size={size ?? 24} color={color} />
        {totalItems > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{totalItems > 99 ? '99+' : totalItems}</Text>
          </View>
        ) : null}
      </View>
    </TabIconHalo>
  );
}

function AccountTabIcon({
  color,
  size,
  focused,
  floating,
  isDark,
}: {
  color: string;
  size?: number;
  focused: boolean;
  floating: boolean;
  isDark: boolean;
}) {
  const { unreadCount } = useChat();

  return (
    <TabIconHalo focused={focused} enabled={floating} isDark={isDark}>
      <View style={styles.cartIconWrap}>
        <MaterialIcons name="person" size={size ?? 24} color={color} />
        {unreadCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
          </View>
        ) : null}
      </View>
    </TabIconHalo>
  );
}

function TabLabel({
  label,
  focused,
  floating,
  isDark,
  activeColor,
  inactiveColor,
  isMyanmar,
}: {
  label: string;
  focused: boolean;
  floating: boolean;
  isDark: boolean;
  activeColor: string;
  inactiveColor: string;
  isMyanmar: boolean;
}) {
  const color = floating
    ? focused
      ? liquidTabBarLabelActive(isDark)
      : liquidTabBarLabelInactive(isDark)
    : focused
      ? activeColor
      : inactiveColor;

  return (
    <Text
      numberOfLines={1}
      allowFontScaling={false}
      style={[
        styles.tabLabel,
        floating ? styles.tabLabelFloating : styles.tabLabelFlat,
        isMyanmar ? styles.tabLabelMyanmar : null,
        { color },
      ]}>
      {label}
    </Text>
  );
}

/** Solid white (or dark) pill fill — no blur / no transparency. */
function LiquidTabBarBackground() {
  const { isDark } = useThemeMode();
  const colors = useAppColors();
  return (
    <View
      pointerEvents="none"
      style={[styles.glassPill, { backgroundColor: isDark ? colors.tabBar : '#FFFFFF' }]}
    />
  );
}

/** Floating solid pill — iOS (+ web phone). */
function LiquidFloatingTabBar(props: BottomTabBarProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const translateY = useLiquidTabBarTranslateY();
  const pillWidth = Math.round(width * PILL_WIDTH_RATIO);
  const dockPad = Math.max(insets.bottom, 12);

  const { isDark } = useThemeMode();
  const colors = useAppColors();
  const pillBg = isDark ? colors.tabBar : '#FFFFFF';

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.barDock,
        {
          height: PILL_HEIGHT + dockPad,
          paddingBottom: dockPad,
          zIndex: 100,
          elevation: 100,
        },
        translateY ? { transform: [{ translateY }] } : null,
      ]}>
      <View
        style={[
          styles.barShell,
          {
            width: pillWidth,
            height: PILL_HEIGHT,
            backgroundColor: pillBg,
          },
        ]}>
        <BottomTabBar
          {...props}
          insets={{ ...props.insets, bottom: 0 }}
          style={{
            width: pillWidth,
            height: PILL_HEIGHT,
            alignSelf: 'center',
            backgroundColor: pillBg,
            borderTopWidth: 0,
            elevation: 0,
            // Stay in normal flow inside barShell — absolute + overflow:hidden
            // collapsed the pill to 0 height (invisible in Expo Go / iOS).
            position: 'relative',
          }}
        />
      </View>
    </Animated.View>
  );
}

function TabLayoutInner() {
  const colors = useAppColors();
  const { isDark } = useThemeMode();
  const insets = useSafeAreaInsets();
  const { user, isLoading: isAuthLoading } = useAuth();
  const { t, language } = useLanguage();
  const { showBottomNav, isWebsiteLayout } = useResponsive();
  const isAndroid = Platform.OS === 'android';
  const isMyanmar = language === 'my';
  // iOS (+ web phone): solid floating white pill. Android: flat strip.
  // Website layout never uses the floating pill (bottom bar is hidden).
  const floating = showBottomNav && !isAndroid;

  // Wait for session restore — otherwise a web tab hard-nav hits !user and
  // Redirects to login before kv/AsyncStorage finishes.
  if (isAuthLoading) {
    return <LoadingScreen />;
  }

  if (!user) {
    return <Redirect href="/login" />;
  }

  const activeColor = floating ? liquidTabBarIconActive(isDark) : colors.tabIconSelected;
  const inactiveColor = floating ? liquidTabBarIconInactive(isDark) : colors.tabIconDefault;
  const activeTint = activeColor;
  const inactiveTint = inactiveColor;
  const androidBottomPad = Math.max(insets.bottom, 8);

  // Floating custom tabBar docks itself; keep style non-absolute so BottomTabBar
  // lays out inside the pill (absolute here made Expo Go / iOS show nothing).
  const phoneTabBarStyle = floating
    ? {
        height: PILL_HEIGHT,
        backgroundColor: 'transparent',
        borderTopWidth: 0,
        elevation: 0,
        shadowOpacity: 0,
        paddingTop: 4,
        paddingBottom: 4,
        paddingHorizontal: 8,
        position: 'relative' as const,
      }
    : isAndroid
      ? {
          // Match flat iOS: flush bar + hairline only (no elevation — that
          // made the bar look like a floating slab over the system nav).
          backgroundColor: colors.tabBar,
          borderTopColor: colors.tabBarBorder,
          borderTopWidth: StyleSheet.hairlineWidth,
          elevation: 0,
          shadowOpacity: 0,
          height: ANDROID_TAB_CONTENT_HEIGHT + androidBottomPad + (isMyanmar ? 4 : 0),
          paddingTop: 6,
          paddingBottom: androidBottomPad,
        }
      : {
          // Older iOS flat bar — small Myanmar bump so Burmese labels aren't tight.
          backgroundColor: colors.tabBar,
          borderTopColor: colors.tabBarBorder,
          borderTopWidth: StyleSheet.hairlineWidth,
          ...(isMyanmar ? { paddingTop: 4 } : null),
        };

  // Wide browser only — hide bottom tabs; native app keeps phoneTabBarStyle.
  const tabBarStyle = showBottomNav
    ? phoneTabBarStyle
    : { display: 'none' as const, height: 0, overflow: 'hidden' as const };

  const labelFor =
    (key: 'tabs.products' | 'tabs.cart' | 'tabs.orders' | 'tabs.account') =>
    ({ focused }: { focused: boolean }) => (
      <TabLabel
        label={t(key)}
        focused={focused}
        floating={floating}
        isDark={isDark}
        activeColor={activeColor}
        inactiveColor={inactiveColor}
        isMyanmar={isMyanmar}
      />
    );

  return (
    <View style={styles.shell}>
      {isWebsiteLayout ? <WebsiteHeader /> : null}
      <Tabs
        // Remount on language / theme so pill colors + EN/MY metrics stay correct.
        key={`tabs-${language}-${isDark ? 'dark' : 'light'}-${floating ? 'float' : 'flat'}-${showBottomNav ? 'nav' : 'web'}`}
        tabBar={floating ? (props) => <LiquidFloatingTabBar {...props} /> : undefined}
        screenOptions={{
          tabBarActiveTintColor: activeTint,
          tabBarInactiveTintColor: inactiveTint,
          headerShown: false,
          tabBarButton: HapticTab,
          tabBarShowLabel: true,
          tabBarHideOnKeyboard: isAndroid,
          tabBarStyle,
          tabBarBackground: floating ? () => <LiquidTabBarBackground /> : undefined,
          tabBarItemStyle: {
            flex: 1,
            minWidth: 0,
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: 0,
          },
          tabBarIconStyle: {
            marginTop: 0,
            marginBottom: 0,
          },
          tabBarLabelStyle: {
            marginTop: 2,
            marginBottom: 0,
          },
        }}>
        <Tabs.Screen
          name="index"
          options={{
            title: t('tabs.products'),
            tabBarLabel: labelFor('tabs.products'),
            tabBarIcon: ({ focused, size }) => (
              <TabIconHalo focused={focused} enabled={floating} isDark={isDark}>
                <MaterialIcons
                  name="inventory-2"
                  size={size ?? 24}
                  color={focused ? activeColor : inactiveColor}
                />
              </TabIconHalo>
            ),
          }}
        />
        <Tabs.Screen
          name="cart"
          options={{
            title: t('tabs.cart'),
            tabBarLabel: labelFor('tabs.cart'),
            tabBarIcon: ({ focused, size }) => (
              <CartTabIcon
                color={focused ? activeColor : inactiveColor}
                size={size}
                focused={focused}
                floating={floating}
                isDark={isDark}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="orders"
          options={{
            title: t('tabs.orders'),
            tabBarLabel: labelFor('tabs.orders'),
            tabBarIcon: ({ focused, size }) => (
              <TabIconHalo focused={focused} enabled={floating} isDark={isDark}>
                <MaterialIcons
                  name="receipt-long"
                  size={size ?? 24}
                  color={focused ? activeColor : inactiveColor}
                />
              </TabIconHalo>
            ),
          }}
        />
        <Tabs.Screen
          name="account"
          options={{
            title: t('tabs.account'),
            tabBarLabel: labelFor('tabs.account'),
            tabBarIcon: ({ focused, size }) => (
              <AccountTabIcon
                focused={focused}
                size={size}
                color={focused ? activeColor : inactiveColor}
                floating={floating}
                isDark={isDark}
              />
            ),
          }}
        />
      </Tabs>
    </View>
  );
}

export default function TabLayout() {
  if (Platform.OS === 'android') {
    return <TabLayoutInner />;
  }

  return (
    <LiquidTabBarVisibilityProvider>
      <TabLayoutInner />
    </LiquidTabBarVisibilityProvider>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
  },
  barDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    // Full-bleed hit area above home indicator; scenes stay full-bleed under it.
    width: '100%',
  },
  barShell: {
    borderRadius: 999,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  glassPill: {
    ...StyleSheet.absoluteFill,
    borderRadius: 999,
    overflow: 'hidden',
  },
  iconSlot: {
    width: ICON_SLOT,
    height: ICON_SLOT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconHalo: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartIconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontWeight: '600',
    textAlign: 'center',
    includeFontPadding: false,
    ...(Platform.OS === 'android' ? { textAlignVertical: 'center' as const } : null),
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
    // Natural metrics — fixed lineHeight clips Burmese; keep block centered via icon slot.
    lineHeight: undefined,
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
