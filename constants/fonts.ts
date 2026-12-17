import { isLoaded } from 'expo-font';

/**
 * Hypertant Pyidaungsu (vendored TTF under assets/fonts/).
 * Source: https://github.com/hypertant/fonts — OFL-1.1
 * Standard Myanmar UI face (Regular + Bold).
 *
 * Family names must match `useFonts({ [MYANMAR_FONTS.regular]: require(...) })`.
 * Renaming the TTF alone does not change the registered family — update these
 * strings + require() paths together, then clear Metro (`expo start -c`).
 */
export const MYANMAR_FONTS = {
  regular: 'Pyidaungsu-Regular',
  /** No Medium face — use Regular. */
  medium: 'Pyidaungsu-Regular',
  semibold: 'Pyidaungsu-Bold',
  bold: 'Pyidaungsu-Bold',
} as const;

/** True only after useFonts succeeded — avoids RN “not loaded” spam. */
export function myanmarFontsReady(): boolean {
  try {
    return isLoaded(MYANMAR_FONTS.regular) && isLoaded(MYANMAR_FONTS.bold);
  } catch {
    return false;
  }
}

/** Myanmar + Extended-A/B — product names can mix scripts while UI is English. */
const MYANMAR_SCRIPT_RE = /[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]/;

/** True when `text` includes Myanmar script (even if app language is English). */
export function containsMyanmarScript(text: unknown): boolean {
  if (typeof text !== 'string' || !text) return false;
  return MYANMAR_SCRIPT_RE.test(text);
}

/**
 * Pyidaungsu when UI is Myanmar *or* the string itself has Myanmar glyphs.
 * Weight faces only — keep fontWeight "normal" with these families.
 */
export function fontFamilyForContent(
  language: string,
  content: string | null | undefined,
  weight: 'regular' | 'bold' = 'regular',
): string | undefined {
  if (!myanmarFontsReady()) return undefined;
  if (language !== 'my' && !containsMyanmarScript(content)) return undefined;
  return weight === 'bold' ? MYANMAR_FONTS.bold : MYANMAR_FONTS.regular;
}
