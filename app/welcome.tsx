import { useRouter } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { markWelcomeSeen } from '@/constants/onboarding';
import { useLanguage } from '@/contexts/language-context';
import { useAppColors, useThemeMode } from '@/contexts/theme-context';
import { useResponsive } from '@/hooks/use-responsive';

const LOGO_LIGHT = require('@/assets/images/icon.png');
const LOGO_DARK = require('@/assets/images/logo-dark.png');

export default function WelcomeScreen() {
  const router = useRouter();
  const colors = useAppColors();
  const { isDark } = useThemeMode();
  const { rs, contentMaxWidth, horizontalPadding } = useResponsive();
  const { t, lh, language } = useLanguage();

  const titleSize = language === 'my' ? rs(22) : rs(26);
  const subtitleSize = language === 'my' ? rs(12) : rs(14);
  const hintSize = language === 'my' ? rs(12) : rs(13);
  const logoSize = rs(88);

  const handleContinue = async () => {
    await markWelcomeSeen();
    router.replace('/login');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <Pressable
        style={styles.pressable}
        onPress={handleContinue}
        accessibilityRole="button"
        accessibilityLabel={t('welcome.getStarted')}>
        <View
          style={[
            styles.content,
            { paddingHorizontal: horizontalPadding, maxWidth: contentMaxWidth },
          ]}>
          <Image
            source={isDark ? LOGO_DARK : LOGO_LIGHT}
            style={{ width: logoSize, height: logoSize, marginBottom: 24, alignSelf: 'center' }}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
          />

          <Text
            style={[
              styles.title,
              { color: colors.text, fontSize: titleSize, lineHeight: lh(titleSize) },
            ]}>
            {t('welcome.title')}
          </Text>
          <Text
            style={[
              styles.subtitle,
              { color: colors.textMuted, fontSize: subtitleSize, lineHeight: lh(subtitleSize) },
            ]}>
            {t('welcome.subtitle')}
          </Text>

          <Text
            style={[
              styles.hint,
              { color: colors.textMuted, fontSize: hintSize, lineHeight: lh(hintSize) },
            ]}>
            {t('welcome.tapToContinue')}
          </Text>
        </View>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
  },
  pressable: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
  },
  content: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  title: {
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 12,
  },
  subtitle: {
    textAlign: 'center',
    marginBottom: 28,
  },
  hint: {
    textAlign: 'center',
    fontWeight: '600',
  },
});
