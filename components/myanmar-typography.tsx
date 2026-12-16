import { useEffect, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { MYANMAR_FONTS } from '@/constants/fonts';
import { useLanguage } from '@/contexts/language-context';

const WEB_STYLE_ID = 'qrshop-app-myanmar-typography';

/** Myanmar + basic Latin only — icon PUA is outside this range. */
const MYANMAR_UNICODE_RANGE =
  'U+0000-00FF, U+200C-200D, U+1000-109F, U+A9E0-A9FF, U+AA60-AA7F';

/** Match Expo / Paper icon Text nodes (inline font-family: material*). */
const NOT_ICON =
  ':not([data-qr-icon]):not([data-qr-num]):not([role="img"]):not([style*="material"])';

function findFontFaceSrc(family: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(rules || [])) {
      if (rule instanceof CSSFontFaceRule) {
        const name = String(rule.style.fontFamily || '').replace(/["']/g, '');
        if (name === family && rule.style.src) return rule.style.src;
      }
    }
  }
  return null;
}

function buildWebCss(): string {
  const regularSrc =
    findFontFaceSrc(MYANMAR_FONTS.regular) ||
    `local('${MYANMAR_FONTS.regular}'), local('Pyidaungsu')`;
  const boldSrc =
    findFontFaceSrc(MYANMAR_FONTS.bold) ||
    `local('${MYANMAR_FONTS.bold}'), local('Pyidaungsu Bold')`;

  return `
@font-face {
  font-family: "QRShopMyanmar";
  font-style: normal;
  font-weight: 100 500;
  src: ${regularSrc};
  unicode-range: ${MYANMAR_UNICODE_RANGE};
}
@font-face {
  font-family: "QRShopMyanmar";
  font-style: normal;
  font-weight: 600 900;
  src: ${boldSrc};
  unicode-range: ${MYANMAR_UNICODE_RANGE};
}
.lang-my [dir="auto"]${NOT_ICON},
.lang-my input,
.lang-my textarea {
  font-family: "QRShopMyanmar", MyanmarText, sans-serif !important;
  line-height: 1.75 !important;
  overflow: visible !important;
  padding-top: 0.12em;
  padding-bottom: 0.2em;
}
.lang-my [dir="auto"]${NOT_ICON}.font-bold,
.lang-my [dir="auto"]${NOT_ICON}.font-extrabold,
.lang-my [dir="auto"]${NOT_ICON}.font-semibold,
.lang-my .font-bold[dir="auto"]${NOT_ICON},
.lang-my .font-extrabold[dir="auto"]${NOT_ICON},
.lang-my .font-semibold[dir="auto"]${NOT_ICON} {
  font-family: "QRShopMyanmar", MyanmarText, sans-serif !important;
  font-weight: 700 !important;
}
.lang-my [dir="auto"]${NOT_ICON}.font-medium,
.lang-my .font-medium[dir="auto"]${NOT_ICON} {
  font-family: "QRShopMyanmar", MyanmarText, sans-serif !important;
  font-weight: 500 !important;
}
`;
}

/** Apply Pyidaungsu on web while App language is Myanmar — without blanking icons. */
export function MyanmarTypography({ children }: { children: ReactNode }) {
  const { language } = useLanguage();
  const isMyanmar = language === 'my';

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    document.documentElement.classList.toggle('lang-my', isMyanmar);
    document.body?.classList.toggle('lang-my', isMyanmar);

    let el = document.getElementById(WEB_STYLE_ID) as HTMLStyleElement | null;
    if (isMyanmar) {
      const css = buildWebCss();
      if (!el) {
        el = document.createElement('style');
        el.id = WEB_STYLE_ID;
        el.textContent = css;
        document.head.appendChild(el);
      } else {
        el.textContent = css;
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
