import { type ComponentType, type ReactNode } from 'react';
import {
  KeyboardAvoidingView as RnKeyboardAvoidingView,
  Platform,
  View,
  type ViewProps,
} from 'react-native';

type Props = ViewProps & {
  children?: ReactNode;
  behavior?: 'height' | 'padding' | 'position' | 'translate-with-padding';
  enabled?: boolean;
  keyboardVerticalOffset?: number;
  automaticOffset?: boolean;
};

/**
 * Prefer `react-native-keyboard-controller` when native is linked; otherwise
 * fall back to RN `KeyboardAvoidingView` so Expo Go / stale builds still run.
 */
export function SafeKeyboardAvoidingView({
  children,
  behavior = 'padding',
  enabled = Platform.OS !== 'web',
  keyboardVerticalOffset,
  automaticOffset,
  style,
  ...rest
}: Props) {
  if (!enabled || Platform.OS === 'web') {
    return (
      <View style={style} {...rest}>
        {children}
      </View>
    );
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-keyboard-controller') as {
      KeyboardAvoidingView: ComponentType<Props>;
    };
    const KAV = mod.KeyboardAvoidingView;
    return (
      <KAV
        behavior={behavior}
        enabled={enabled}
        keyboardVerticalOffset={keyboardVerticalOffset}
        automaticOffset={automaticOffset}
        style={style}
        {...rest}>
        {children}
      </KAV>
    );
  } catch {
    return (
      <RnKeyboardAvoidingView
        behavior="padding"
        enabled={enabled}
        keyboardVerticalOffset={keyboardVerticalOffset ?? 0}
        style={style}
        {...rest}>
        {children}
      </RnKeyboardAvoidingView>
    );
  }
}
