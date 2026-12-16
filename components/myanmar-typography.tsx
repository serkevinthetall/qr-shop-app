import { useEffect, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { MYANMAR_FONTS } from '@/constants/fonts';
import { useLanguage } from '@/contexts/language-context';

const WEB_STYLE_ID = 'qrshop-app-myanmar-typography';

/**
 * Keep `material` / MaterialIcons in the stack: Expo icons are also
 * [dir=auto] Text on web, and a Pyidaungsu-only !important face turns
 * them into □/? tofu. Per-glyph fallback restores icon PUA characters.
 */
const WEB_CSS = `
.lang-my [dir="auto"]:not([data-qr-icon]):not([data-qr-num]),
.lang-my input,
.lang-my textarea {
  font-family: ${MYANMAR_FONTS.regular}, "Pyidaungsu", material, MaterialIcons, MyanmarText, sans-serif !important;
  line-height: 1.75 !important;
  overflow: visible !important;
  padding-top: 0.12em;
  padding-bottom: 0.2em;
}
.lang-my [dir="auto"]:not([data-qr-icon]):not([data-qr-num]).font-bold,
.lang-my [dir="auto"]:not([data-qr-icon]):not([data-qr-num]).font-extrabold,
.lang-my [dir="auto"]:not([data-qr-icon]):not([data-qr-num]).font-semibold,
.lang-my .font-bold[dir="auto"]:not([data-qr-icon]):not([data-qr-num]),
.lang-my .font-extrabold[dir="auto"]:not([data-qr-icon]):not([data-qr-num]),
.lang-my .font-semibold[dir="auto"]:not([data-qr-icon]):not([data-qr-num]) {
  font-family: ${MYANMAR_FONTS.bold}, "Pyidaungsu", material, MaterialIcons, MyanmarText, sans-serif !important;
  font-weight: 700 !important;
}
.lang-my [dir="auto"]:not([data-qr-icon]):not([data-qr-num]).font-medium,
.lang-my .font-medium[dir="auto"]:not([data-qr-icon]):not([data-qr-num]) {
  font-family: ${MYANMAR_FONTS.medium}, "Pyidaungsu", material, MaterialIcons, MyanmarText, sans-serif !important;
  font-weight: 500 !important;
}
`;

/** Apply Pyidaungsu on web while App language is Myanmar. */
export function MyanmarTypography({ children }: { children: ReactNode }) {
  const { language } = useLanguage();
  const isMyanmar = language === 'my';

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    document.documentElement.classList.toggle('lang-my', isMyanmar);
    document.body?.classList.toggle('lang-my', isMyanmar);

    let el = document.getElementById(WEB_STYLE_ID) as HTMLStyleElement | null;
    if (isMyanmar) {
      if (!el) {
        el = document.createElement('style');
        el.id = WEB_STYLE_ID;
        el.textContent = WEB_CSS;
        document.head.appendChild(el);
      } else {
        el.textContent = WEB_CSS;
      }
    } else if (el) {
      el.remove();
    }

    return () => {
      document.documentElement.classList.remove('lang-my');
      document.body?.classList.remove('lang-my');
      document.getElementById(WEB_STYLE_ID)?.remove();
    };
  }, [isMyanmar]);

  return children;
}
