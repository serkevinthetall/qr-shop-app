import { useEffect, useState } from 'react';
import { Keyboard, Platform, type ViewStyle } from 'react-native';

/**
 * Lift the chat composer above the soft keyboard.
 *
 * Expo Android is edge-to-edge — the window does not resize for the keyboard,
 * so `softwareKeyboardLayoutMode: resize` alone leaves the input covered.
 * Do not use Reanimated `useAnimatedKeyboard` (deprecated; disables Android
 * insets and often reports height 0).
 *
 * Offset is applied on the composer (`marginBottom`), not the screen root,
 * so nested flex / tab layouts cannot leave the input under Gboard.
 *
 * Web: no soft-keyboard pad.
 */
export function useChatKeyboardInset(closedFooterPad: number): {
  containerStyle: ViewStyle;
  footerStyle: ViewStyle;
} {
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(Math.max(0, event.endCoordinates?.height ?? 0));
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const open = keyboardHeight > 1;
  const lift = Platform.OS === 'web' ? 0 : keyboardHeight;

  return {
    /** Kept for call-site compatibility — lift lives on the composer. */
    containerStyle: {},
    footerStyle: {
      marginBottom: lift,
      paddingBottom: open ? 8 : closedFooterPad,
    },
  };
}
