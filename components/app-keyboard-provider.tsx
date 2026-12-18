import { type ReactNode } from 'react';
import { Platform } from 'react-native';

/**
 * Soft-wrap KeyboardProvider so Expo Go / stale APKs without the native
 * module still boot. Full keyboard avoidance needs a rebuild that includes
 * `react-native-keyboard-controller`.
 */
export function AppKeyboardProvider({ children }: { children: ReactNode }) {
  if (Platform.OS === 'web') {
    return <>{children}</>;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { KeyboardProvider } = require('react-native-keyboard-controller') as {
      KeyboardProvider: (props: {
        children: ReactNode;
        preload?: boolean;
      }) => ReactNode;
    };
    return <KeyboardProvider preload={false}>{children}</KeyboardProvider>;
  } catch (err) {
    console.warn(
      '[keyboard] react-native-keyboard-controller unavailable — continuing without it:',
      err instanceof Error ? err.message : err,
    );
    return <>{children}</>;
  }
}
