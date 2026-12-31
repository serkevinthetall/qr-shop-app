import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useLanguage } from '@/contexts/language-context';
import { useAppColors } from '@/contexts/theme-context';
import { withHapticPress } from '@/utils/haptics';

type ViewMode = 'grid' | 'list';

type ViewModeToggleButtonProps = {
  viewMode: ViewMode;
  onChange?: (mode: ViewMode) => void;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

export function ViewModeToggleButton({
  viewMode,
  onChange,
  onPress,
  style,
}: ViewModeToggleButtonProps) {
  const colors = useAppColors();
  const { t } = useLanguage();

  const selectMode = (mode: ViewMode) => {
    if (mode === viewMode) {
      return;
    }
    if (onChange) {
      onChange(mode);
      return;
    }
    onPress?.();
  };

  return (
    <View
      style={[
        styles.wrap,
        { borderColor: colors.border, backgroundColor: colors.card },
        style,
      ]}
      accessibilityRole="tablist">
      <Pressable
        onPress={withHapticPress(() => selectMode('grid'))}
        style={[
          styles.button,
          { backgroundColor: viewMode === 'grid' ? colors.primary : 'transparent' },
        ]}
        accessibilityRole="button"
        accessibilityState={{ selected: viewMode === 'grid' }}
        accessibilityLabel={t('products.viewGrid')}>
        <MaterialCommunityIcons
          name="view-grid"
          size={18}
          color={viewMode === 'grid' ? colors.onPrimary : colors.icon}
        />
      </Pressable>
      <Pressable
        onPress={withHapticPress(() => selectMode('list'))}
        style={[
          styles.button,
          { backgroundColor: viewMode === 'list' ? colors.primary : 'transparent' },
        ]}
        accessibilityRole="button"
        accessibilityState={{ selected: viewMode === 'list' }}
        accessibilityLabel={t('products.viewList')}>
        <MaterialCommunityIcons
          name="format-list-bulleted"
          size={18}
          color={viewMode === 'list' ? colors.onPrimary : colors.icon}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    overflow: 'hidden',
    borderRadius: 8,
    borderWidth: 1,
    flexShrink: 0,
  },
  button: {
    width: 36,
    height: 31,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
