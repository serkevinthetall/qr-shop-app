import { useEffect, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { MYANMAR_FONTS } from '@/constants/fonts';
import { useLanguage } from '@/contexts/language-context';

const WEB_STYLE_ID = 'qrshop-app-myanmar-typography';

/**
 * Apply Pyidaungsu to copy only.
 *
 * Expo / Paper icons are also [dir=auto] Text on web (MaterialIcons,
 * material-community). Forcing Pyidaungsu with !important replaces their
 * face; .notdef tofu does not fall through the font stack, so icons break.
 * Exclude role=img + restore any node that still carries an icon face inline.
 */
const WEB_CSS = `
.lang-my [dir="auto"]:not([data-qr-icon]):not([data-qr-num]):not([role="img"]),
.lang-my input,
.lang-my textarea {
  font-family: ${MYANMAR_FONTS.regular}, "Pyidaungsu", MyanmarText, sans-serif !important;
  line-height: 1.75 !important;
  overflow: visible !important;
  padding-top: 0.12em;
  padding-bottom: 0.2em;
}
.lang-my [dir="auto"]:not([data-qr-icon]):not([data-qr-num]):not([role="img"]).font-bold,
.lang-my [dir="auto"]:not([data-qr-icon]):not([data-qr-num]):not([role="img"]).font-extrabold,
.lang-my [dir="auto"]:not([data-qr-icon]):not([data-qr-num]):not([role="img"]).font-semibold,
.lang-my .font-bold[dir="auto"]:not([data-qr-icon]):not([data-qr-num]):not([role="img"]),
.lang-my .font-extrabold[dir="auto"]:not([data-qr-icon]):not([data-qr-num]):not([role="img"]),
.lang-my .font-semibold[dir="auto"]:not([data-qr-icon]):not([data-qr-num]):not([role="img"]) {
  font-family: ${MYANMAR_FONTS.bold}, "Pyidaungsu", MyanmarText, sans-serif !important;
  font-weight: 700 !important;
}
.lang-my [dir="auto"]:not([data-qr-icon]):not([data-qr-num]):not([role="img"]).font-medium,
.lang-my .font-medium[dir="auto"]:not([data-qr-icon]):not([data-qr-num]):not([role="img"]) {
  font-family: ${MYANMAR_FONTS.medium}, "Pyidaungsu", MyanmarText, sans-serif !important;
  font-weight: 500 !important;
}
.lang-my [role="img"][dir="auto"],
.lang-my [data-qr-icon],
.lang-my [dir="auto"][style*="material-community"],
.lang-my [dir="auto"][style*="font-family: material"],
.lang-my [dir="auto"][style*="font-family:material"],
.lang-my [dir="auto"][style*="MaterialIcons"] {
  font-family: material-community, material, MaterialIcons !important;
  line-height: 1 !important;
  padding-top: 0 !important;
  padding-bottom: 0 !important;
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
