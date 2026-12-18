import 'react-native-url-polyfill/auto';
import '@/utils/ignore-dev-warnings';
import '../global.css';

import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { NavigationBar } from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { Analytics } from '@vercel/analytics/react';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { MD3DarkTheme, MD3LightTheme, PaperProvider, type MD3Theme } from 'react-native-paper';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import 'react-native-reanimated';

import { getAppColors } from '@/constants/app-colors';
import { MyanmarTypography } from '@/components/myanmar-typography';
import { MYANMAR_FONTS, myanmarFontsReady } from '@/constants/fonts';
import { hydratePreferredApiBase } from '@/constants/api';
import { AndroidSystemNavScrim } from '@/components/android-system-nav-scrim';
import { NotificationBootstrap } from '@/components/notification-bootstrap';
import { OfflineNotice } from '@/components/offline-notice';
import { ForceUpdateModal } from '@/components/force-update-modal';
import { ServerDownNotice } from '@/components/server-down-notice';
import { WebNavDrawer } from '@/components/web/web-nav-drawer';
import { AppStatusProvider } from '@/contexts/app-status-context';
import { AuthProvider } from '@/contexts/auth-context';
import { CartProvider } from '@/contexts/cart-context';
import { ChatProvider } from '@/contexts/chat-context';
import { LanguageProvider, useLanguage } from '@/contexts/language-context';
import { NetworkProvider } from '@/contexts/network-context';
import { NotificationProvider } from '@/contexts/notification-context';
import { ThemeProvider, useThemeMode } from '@/contexts/theme-context';
import { WebNavProvider } from '@/contexts/web-nav-context';
import { ProductQuickViewProvider } from '@/contexts/product-quick-view-context';
import { WishlistProvider } from '@/contexts/wishlist-context';
import { initAppAnalytics, trackAppOpen } from '@/services/analytics';
import { ensurePhotoLibraryPermissionAtLaunch } from '@/services/photo-library-permission';
import { initSslPinning } from '@/services/ssl-pinning';

// Map the central app palette onto the React Native Paper theme so Paper
// components (buttons, inputs, switches, etc.) match the rest of the app.
// Edit colors in `constants/app-colors.ts`.
function withBrandColors(theme: MD3Theme, isDark: boolean): MD3Theme {
  const c = getAppColors(isDark);

  return {
    ...theme,
    colors: {
      ...theme.colors,
      primary: c.primary,
      onPrimary: c.onPrimary,
      primaryContainer: c.primaryContainer,
      onPrimaryContainer: c.onPrimaryContainer,
      secondary: c.primary,
      onSecondary: c.onPrimary,
      secondaryContainer: c.primaryContainer,
      onSecondaryContainer: c.onPrimaryContainer,
      tertiary: c.primary,
      tertiaryContainer: c.primaryContainer,
      onTertiaryContainer: c.onPrimaryContainer,
      background: c.background,
      surface: c.surface,
      onSurface: c.text,
      onSurfaceVariant: c.textMuted,
      error: c.danger,
      outline: c.border,
    },
  };
}

function withBurmeseFonts(theme: MD3Theme): MD3Theme {
  // Apply Myanmar fontFamily only. Do NOT set a theme lineHeight — Paper
  // Snackbar / labels use body fonts, and a tight lineHeight clips Burmese
  // glyphs. TextInput caret sizing stays in `contentStyle` constants instead.
  if (!myanmarFontsReady()) return theme;

  const fonts = Object.fromEntries(
    Object.entries(theme.fonts).map(([variant, config]) => {
      if (config && typeof config === 'object' && 'fontSize' in config) {
        const typed = config as { fontSize: number; lineHeight?: number; fontWeight?: string };
        const { lineHeight: _omit, fontWeight, ...rest } = typed;

        const family =
          fontWeight === '700' || fontWeight === 'bold'
            ? MYANMAR_FONTS.bold
            : fontWeight === '600'
              ? MYANMAR_FONTS.semibold
              : fontWeight === '500'
                ? MYANMAR_FONTS.medium
                : MYANMAR_FONTS.regular;

        return [variant, { ...rest, fontFamily: family }];
      }

      return [variant, config];
    }),
  ) as MD3Theme['fonts'];

  return { ...theme, fonts };
}

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { isDark } = useThemeMode();
  const { language } = useLanguage();
  const colors = getAppColors(isDark);
  const baseTheme = withBrandColors(isDark ? MD3DarkTheme : MD3LightTheme, isDark);
  const paperTheme = language === 'my' ? withBurmeseFonts(baseTheme) : baseTheme;

  useEffect(() => {
    // Android: use tabBar color as the window root so the transparent system
    // nav (Expo Go edge-to-edge) does not sit on the same gray as the screen.
    // iOS: keep the normal screen background.
    const root =
      Platform.OS === 'android' ? colors.tabBar : colors.background;
    void SystemUI.setBackgroundColorAsync(root);
  }, [colors.background, colors.tabBar]);

  // expo-navigation-bar style = icon/content color (not bar fill):
  // - "light" → light glyphs (use on dark chrome)
  // - "dark"  → dark glyphs (use on light chrome)
  // Bar fill stays transparent (enforceContrast=false); SystemUI + scrim match tabBar.
  const androidNavStyle = isDark ? 'light' : 'dark';

  return (
    <PaperProvider theme={paperTheme}>
      <NavigationThemeProvider value={isDark ? DarkTheme : DefaultTheme}>
        <OfflineNotice />
        <ServerDownNotice />
        <ForceUpdateModal />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="welcome" />
          <Stack.Screen name="login" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="checkout" />
          <Stack.Screen name="addresses" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="messages" />
          <Stack.Screen name="wishlist" />
          <Stack.Screen name="chat/[shopId]" />
          <Stack.Screen name="shop/[shopId]" />
          <Stack.Screen name="product/[id]" />
          <Stack.Screen name="change-password" />
          <Stack.Screen name="order/[id]" />
          <Stack.Screen name="modal" options={{ presentation: 'modal', title: 'Modal' }} />
        </Stack>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        {Platform.OS === 'android' ? (
          <NavigationBar style={androidNavStyle} hidden={false} />
        ) : null}
        <AndroidSystemNavScrim />
        {/* Vercel Analytics only tracks the web app, not native Android/iOS. */}
        {Platform.OS === 'web' ? <Analytics /> : null}
      </NavigationThemeProvider>
    </PaperProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    [MYANMAR_FONTS.regular]: require('../assets/fonts/Pyidaungsu-Regular.ttf'),
    [MYANMAR_FONTS.bold]: require('../assets/fonts/Pyidaungsu-Bold.ttf'),
  });

  useEffect(() => {
    // Pin API hosts on iOS before any failover probes / auth traffic.
    void initSslPinning().finally(() => {
      void hydratePreferredApiBase();
    });
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
      initAppAnalytics()
        .then(trackAppOpen)
        .catch(() => {});
      // After splash — photo access for KPay slip upload (not mid-checkout).
      const t = setTimeout(() => {
        void ensurePhotoLibraryPermissionAtLaunch();
      }, 600);
      return () => clearTimeout(t);
    }
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    if (!fontError) return;
    console.warn(
      '[fonts] Pyidaungsu failed to load — Myanmar will use system face until fixed:',
      fontError.message || fontError,
    );
  }, [fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <KeyboardProvider preload={false}>
        <ThemeProvider>
          <LanguageProvider>
            <NetworkProvider>
              <AppStatusProvider>
                <AuthProvider>
                  <NotificationProvider>
                    <ChatProvider>
                      <CartProvider>
                        <WishlistProvider>
                          <ProductQuickViewProvider>
                            <WebNavProvider>
                              <NotificationBootstrap />
                              <MyanmarTypography>
                                <RootNavigator />
                              </MyanmarTypography>
                              <WebNavDrawer />
                            </WebNavProvider>
                          </ProductQuickViewProvider>
                        </WishlistProvider>
                      </CartProvider>
                    </ChatProvider>
                  </NotificationProvider>
                </AuthProvider>
              </AppStatusProvider>
            </NetworkProvider>
          </LanguageProvider>
        </ThemeProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}
