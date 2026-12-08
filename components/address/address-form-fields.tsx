import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, HelperText } from 'react-native-paper';

import { TownshipPicker } from '@/components/address/township-picker';
import type { Township } from '@/constants/townships';
import { findTownshipByCity } from '@/constants/townships';
import { MYANMAR_FONTS } from '@/constants/fonts';
import {
  paperFieldLabelStyle,
  paperButtonContentStyle,
  paperButtonLabelStyle,
  inputCaretProps,
  TEXT_INPUT_FONT_SIZE,
} from '@/constants/text-input';
import { useLanguage } from '@/contexts/language-context';
import { useAppColors, useThemeMode } from '@/contexts/theme-context';
import type { PublishedTownship } from '@/services/address-api';
import type { Address } from '@/types/address';

export type AddressFormValues = {
  name: string;
  phone: string;
  street: string;
  street2: string;
  townshipQuery: string;
  selectedTownship: Township | null;
};

export const emptyAddressForm: AddressFormValues = {
  name: '',
  phone: '',
  street: '',
  street2: '',
  townshipQuery: '',
  selectedTownship: null,
};

type AddressFormFieldsProps = {
  values: AddressFormValues;
  onChange: (values: AddressFormValues) => void;
  townshipError?: string;
  phoneError?: string;
  formError?: string;
  submitLabel?: string;
  isSubmitting?: boolean;
  onSubmit?: () => void;
  token?: string | null;
  /** When false, phone is optional (Platform addresses do not store phone). */
  requirePhone?: boolean;
};

export function AddressFormFields({
  values,
  onChange,
  townshipError,
  phoneError,
  formError,
  submitLabel,
  isSubmitting,
  onSubmit,
  token,
  requirePhone = false,
}: AddressFormFieldsProps) {
  const { t, fs, lh, language } = useLanguage();
  const colors = useAppColors();
  const { isDark } = useThemeMode();
  const update = (patch: Partial<AddressFormValues>) => {
    onChange({ ...values, ...patch });
  };

  const renderLabel = (text: string) => (
    <Text style={[paperFieldLabelStyle(language, fs, lh), { color: colors.textMuted }]}>{text}</Text>
  );

  const fieldTextStyle = [
    styles.fieldInput,
    {
      color: colors.text,
      fontSize: fs(TEXT_INPUT_FONT_SIZE),
      fontFamily: language === 'my' ? MYANMAR_FONTS.regular : undefined,
    },
  ];

  const renderOutlinedInput = ({
    value,
    onChangeText,
    placeholder,
    keyboardType,
    error,
    autoCapitalize,
  }: {
    value: string;
    onChangeText: (next: string) => void;
    placeholder?: string;
    keyboardType?: 'default' | 'phone-pad';
    error?: boolean;
    autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  }) => (
    <View
      style={[
        styles.outlinedField,
        {
          borderColor: error ? colors.danger : colors.border,
          backgroundColor: colors.card,
        },
      ]}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize ?? 'sentences'}
        style={fieldTextStyle}
        {...inputCaretProps(isDark)}
      />
    </View>
  );

  return (
    <View>
      <View style={styles.field}>
        {renderLabel(t('addressForm.label'))}
        {renderOutlinedInput({
          value: values.name,
          onChangeText: (name) => update({ name }),
          placeholder: t('addressForm.labelPlaceholder'),
          autoCapitalize: 'words',
        })}
      </View>
      {requirePhone ? (
        <View style={styles.field}>
          {renderLabel(t('addressForm.phone'))}
          {renderOutlinedInput({
            value: values.phone,
            onChangeText: (phone) => update({ phone }),
            keyboardType: 'phone-pad',
            error: !!phoneError,
            autoCapitalize: 'none',
          })}
          {phoneError ? <HelperText type="error">{phoneError}</HelperText> : null}
        </View>
      ) : null}
      <TownshipPicker
        token={token}
        value={values.townshipQuery}
        selectedTownship={values.selectedTownship}
        onChangeText={(townshipQuery) =>
          update({
            townshipQuery,
            selectedTownship: null,
          })
        }
        onSelect={(township) =>
          update({
            townshipQuery: township.name,
            selectedTownship: township?.id ? township : null,
          })
        }
        error={townshipError}
      />

      <View style={styles.field}>
        {renderLabel(t('addressForm.street'))}
        {renderOutlinedInput({
          value: values.street,
          onChangeText: (street) => update({ street }),
          placeholder: t('addressForm.streetPlaceholder'),
        })}
      </View>

      {formError ? <HelperText type="error">{formError}</HelperText> : null}

      {onSubmit && submitLabel ? (
        <Button
          mode="contained"
          onPress={onSubmit}
          loading={isSubmitting}
          disabled={isSubmitting}
          contentStyle={paperButtonContentStyle(language)}
          labelStyle={paperButtonLabelStyle(language, fs, lh)}>
          {submitLabel}
        </Button>
      ) : null}
    </View>
  );
}

export function addressFormFromCityPrefill(city?: string | false) {
  if (!city || typeof city !== 'string') {
    return emptyAddressForm;
  }

  const township = findTownshipByCity(city);

  return {
    ...emptyAddressForm,
    townshipQuery: city,
    selectedTownship: township,
  };
}

export function addressFormFromAddress(
  address: Address,
  published?: PublishedTownship[],
  language: 'en' | 'my' = 'en',
): AddressFormValues {
  const townshipId = address.zip ? String(address.zip) : '';
  const street = address.street ? String(address.street) : '';
  const fromPublished = published?.find((row) => row.id === townshipId);
  let selectedTownship: Township | null = null;
  let townshipQuery = '';

  if (fromPublished) {
    const name =
      language === 'my'
        ? String(fromPublished.nameMm || fromPublished.nameEn || fromPublished.name || '')
        : String(fromPublished.nameEn || fromPublished.nameMm || fromPublished.name || '');
    selectedTownship = {
      id: fromPublished.id,
      name,
      state: fromPublished.state,
      zip: fromPublished.postalCode || '',
      country: 'Myanmar',
    };
    townshipQuery = name;
  } else {
    /** Fallback: try matching old city/location text against local list. */
    const city = address.city ? String(address.city) : '';
    selectedTownship = findTownshipByCity(city);
    townshipQuery = selectedTownship?.name || city;
  }

  return {
    name: String(address.name),
    phone: address.phone ? String(address.phone) : '',
    street,
    street2: address.street2 ? String(address.street2) : '',
    townshipQuery,
    selectedTownship,
  };
}

const styles = StyleSheet.create({
  field: {
    marginBottom: 14,
  },
  outlinedField: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  fieldInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
    margin: 0,
    borderWidth: 0,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
    ...(Platform.OS === 'android'
      ? { includeFontPadding: false, textAlignVertical: 'center' as const }
      : null),
  },
});
