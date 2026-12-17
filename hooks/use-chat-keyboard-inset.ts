import { Platform } from 'react-native';
import {
  useAnimatedKeyboard,
  useAnimatedStyle,
} from 'react-native-reanimated';

/**
 * Chat keyboard inset — iOS tracks height on the UI thread (no React re-render).
 * Android uses window resize; web has no soft keyboard pad.
 */
export function useChatKeyboardInset(closedFooterPad: number) {
  const keyboard = useAnimatedKeyboard();
  const padIos = Platform.OS === 'ios';

  const containerStyle = useAnimatedStyle(() => ({
    paddingBottom: padIos ? keyboard.height.value : 0,
  }));

  const footerStyle = useAnimatedStyle(() => {
    const open = padIos && keyboard.height.value > 1;
    return { paddingBottom: open ? 8 : closedFooterPad };
  });

  return { containerStyle, footerStyle };
}
