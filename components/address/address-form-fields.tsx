import { StyleSheet, Text, View } from 'react-native';
import { Button, HelperText, TextInput } from 'react-native-paper';

import { TownshipPicker } from '@/components/address/township-picker';
import type { Township } from '@/constants/townships';
import { findTownshipByCity } from '@/constants/townships';
import { textInputContentStyle, paperTextInputContentStyle, inputCaretProps } from '@/constants/text-input';
import { useLanguage } from '@/contexts/language-context';
import { useAppColors, useThemeMode } from '@/contexts/theme-context';
import { useResponsive } from '@/hooks/use-responsive';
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
  const { rs } = useResponsive();
  const update = (patch: Partial<AddressFormValues>) => {
    onChange({ ...values, ...patch });
  };

  const inputContentStyle =
    language === 'my' ? paperTextInputContentStyle(language, fs) : textInputContentStyle;

  const renderLabel = (text: string) => (
    <Text style={[styles.fieldLabel, { color: colors.textMuted, fontSize: fs(rs(13)), lineHeight: lh(13) }]}>{text}</Text>
  );

  return (
    <View>
      <View style={styles.field}>
        {renderLabel(t('addressForm.label'))}
        <TextInput
          value={values.name}
          onChangeText={(name) => update({ name })}
          mode="outlined"
          dense
          placeholder={t('addressForm.labelPlaceholder')}
          style={styles.input}
          contentStyle={inputContentStyle}
          {...inputCaretProps(isDark)}
        />
      </View>
      {requirePhone ? (
        <View style={styles.field}>
          {renderLabel(t('addressForm.phone'))}
          <TextInput
            value={values.phone}
            onChangeText={(phone) => update({ phone })}
            mode="outlined"
            dense
            keyboardType="phone-pad"
            error={!!phoneError}
            style={styles.input}
            contentStyle={inputContentStyle}
            {...inputCaretProps(isDark)}
          />
          {phoneError ? <HelperText type="error">{phoneError}</HelperText> : null}
        </View>
      ) : null}
      <View style={styles.field}>
        {renderLabel(t('addressForm.street'))}
        <TextInput
          value={values.street}
          onChangeText={(street) => update({ street })}
          mode="outlined"
          dense
          style={styles.input}
          contentStyle={inputContentStyle}
          {...inputCaretProps(isDark)}
        />
      </View>
      <View style={styles.field}>
        {renderLabel(t('addressForm.apartment'))}
        <TextInput
          value={values.street2}
          onChangeText={(street2) => update({ street2 })}
          mode="outlined"
          dense
          style={styles.input}
          contentStyle={inputContentStyle}
          {...inputCaretProps(isDark)}
        />
      </View>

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
            selectedTownship: township,
          })
        }
        error={townshipError}
      />

      {formError ? <HelperText type="error">{formError}</HelperText> : null}

      {onSubmit && submitLabel ? (
        <Button mode="contained" onPress={onSubmit} loading={isSubmitting} disabled={isSubmitting}>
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
    marginBottom: 8,
  },
  fieldLabel: {
    marginBottom: 4,
    fontWeight: '600',
  },
  input: {
    marginBottom: 0,
  },
});
