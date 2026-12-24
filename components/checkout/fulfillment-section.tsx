import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { ActivityIndicator, HelperText } from 'react-native-paper';

import {
  AddressCheckoutSection,
  type AddressCheckoutHandle,
} from '@/components/checkout/address-section';
import { LiquidSurface } from '@/components/liquid-surface';
import { useLanguage } from '@/contexts/language-context';
import { useAppColors, useThemeMode } from '@/contexts/theme-context';
import { useResponsive } from '@/hooks/use-responsive';
import { fetchAddresses } from '@/services/address-api';
import { getUserFacingError } from '@/services/auth-error';
import {
  fetchShopContact,
  fetchShopDeliveryQuote,
  fetchShopDeliverySettings,
} from '@/services/shop-delivery-api';
import { getDeliveryAddresses, getMainAddress } from '@/types/address';
import type { FulfillmentMethod } from '@/types/pickup-point';
import { formatPrice } from '@/types/product';
import { isLiquidUiEnabled, liquidGlassBorder } from '@/utils/liquid-ui';

export type FulfillmentCheckoutHandle = {
  resolveSelection: () => Promise<
    | { fulfillmentMethod: 'pickup'; pickupPointId: string; addressId: string }
    | { fulfillmentMethod: 'delivery'; addressId: string }
    | { fulfillmentMethod: 'express'; addressId: string }
  >;
};

export type FulfillmentAvailability = {
  closed: boolean;
  canPickup: boolean;
  canDelivery: boolean;
  canExpress: boolean;
  feeKs: number;
  shopPhone: string;
};

type FulfillmentCheckoutSectionProps = {
  token: string;
  shopId: string;
  /** Other shops in a multi-shop cart — fees are summed; options require all shops. */
  extraShopIds?: string[];
  onError: (message: string) => void;
  onFulfillmentChange: (method: FulfillmentMethod) => void;
  onAddressSelectionChange?: (addressId: string | null) => void;
  onAvailabilityChange?: (availability: FulfillmentAvailability) => void;
};


/**
 * Marketplace-style resolution:
 * 1) Buyer chip choice wins when still available
 * 2) Keep current method if still valid (no pickup→delivery snap on township hydrate)
 * 3) Else first-time default: delivery → express → pickup
 */
function resolveMethod(opts: {
  canPickup: boolean;
  canDelivery: boolean;
  canExpress: boolean;
  preferred?: FulfillmentMethod | null;
  current?: FulfillmentMethod | null;
}): FulfillmentMethod | null {
  const { canPickup, canDelivery, canExpress, preferred, current } = opts;
  if (preferred === 'delivery' && canDelivery) return 'delivery';
  if (preferred === 'express' && canExpress) return 'express';
  if (preferred === 'pickup' && canPickup) return 'pickup';
  if (current === 'delivery' && canDelivery) return 'delivery';
  if (current === 'express' && canExpress) return 'express';
  if (current === 'pickup' && canPickup) return 'pickup';
  if (canDelivery) return 'delivery';
  if (canExpress) return 'express';
  if (canPickup) return 'pickup';
  return null;
}

function MethodChip({
  label,
  selected,
  onPress,
  colors,
  fontSize,
  lineHeight,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  colors: ReturnType<typeof useAppColors>;
  fontSize: number;
  lineHeight: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        {
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: selected ? colors.primaryMuted : colors.card,
        },
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected }}>
      <Text
        style={[
          styles.chipLabel,
          {
            color: selected ? colors.primaryDark : colors.text,
            fontSize,
            lineHeight,
          },
        ]}
        numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export const FulfillmentCheckoutSection = forwardRef<
  FulfillmentCheckoutHandle,
  FulfillmentCheckoutSectionProps
>(function FulfillmentCheckoutSection(
  {
    token,
    shopId,
    extraShopIds = [],
    onError,
    onFulfillmentChange,
    onAddressSelectionChange,
    onAvailabilityChange,
  },
  ref,
) {
  const colors = useAppColors();
  const { isDark } = useThemeMode();
  const { rs } = useResponsive();
  const { t, fs, lh } = useLanguage();
  const liquid = isLiquidUiEnabled();
  const cardBorder = liquid ? liquidGlassBorder(isDark) : colors.border;

  const addressRef = useRef<AddressCheckoutHandle>(null);
  /** null until options resolve — avoids Delivery selected before it is available. */
  const [method, setMethod] = useState<FulfillmentMethod | null>(null);
  const methodRef = useRef<FulfillmentMethod | null>(null);
  const buyerChoiceRef = useRef<FulfillmentMethod | null>(null);
  /** Silent contact address for pickup orders (buyer phone / profile). */
  const selectedContactIdRef = useRef<string | null>(null);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [townshipId, setTownshipId] = useState<string | null>(null);
  const [townshipSeeded, setTownshipSeeded] = useState(false);
  const [isLoadingPickup, setIsLoadingPickup] = useState(true);
  const [isLoadingOptions, setIsLoadingOptions] = useState(true);
  const [pickupError, setPickupError] = useState('');
  const [pickupShopName, setPickupShopName] = useState('');
  const [pickupShopLocation, setPickupShopLocation] = useState('');
  const [pickupShopTownship, setPickupShopTownship] = useState('');
  const [canPickup, setCanPickup] = useState(false);
  const [canDelivery, setCanDelivery] = useState(false);
  const [canExpress, setCanExpress] = useState(false);
  /** Shop-level toggles (before township quote). */
  const [shopDeliveryOn, setShopDeliveryOn] = useState(false);
  const [shopExpressOn, setShopExpressOn] = useState(false);
  const [deliveryFeeKs, setDeliveryFeeKs] = useState<number | null>(null);
  const [expressFeeKs, setExpressFeeKs] = useState<number | null>(null);
  const [shopPhone, setShopPhone] = useState('');
  const shopPhoneRef = useRef('');
  shopPhoneRef.current = shopPhone;
  const [optionsReady, setOptionsReady] = useState(false);
  const optionsReadyRef = useRef(false);
  const [optionsError, setOptionsError] = useState('');
  const optionsErrorRef = useRef('');
  optionsErrorRef.current = optionsError;
  const [optionsRetry, setOptionsRetry] = useState(0);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onAvailabilityChangeRef = useRef(onAvailabilityChange);
  onAvailabilityChangeRef.current = onAvailabilityChange;
  const onFulfillmentChangeRef = useRef(onFulfillmentChange);
  onFulfillmentChangeRef.current = onFulfillmentChange;

  const emitAvailability = useCallback(
    (next: {
      canPickup: boolean;
      canDelivery: boolean;
      canExpress: boolean;
      method: FulfillmentMethod | null;
      deliveryFeeKs: number | null;
      expressFeeKs: number | null;
      shopPhone: string;
      closed?: boolean;
    }) => {
      const closed =
        next.closed ??
        (!next.canPickup && !next.canDelivery && !next.canExpress);
      let feeKs = 0;
      if (next.method === 'delivery') feeKs = next.deliveryFeeKs ?? 0;
      if (next.method === 'express') feeKs = next.expressFeeKs ?? 0;
      onAvailabilityChangeRef.current?.({
        closed,
        canPickup: next.canPickup,
        canDelivery: next.canDelivery,
        canExpress: next.canExpress,
        feeKs,
        shopPhone: next.shopPhone,
      });
    },
    [],
  );

  const setFulfillment = useCallback((next: FulfillmentMethod) => {
    buyerChoiceRef.current = next;
    methodRef.current = next;
    setMethod(next);
    onFulfillmentChangeRef.current(next);
  }, []);

  /** New shop → clear stale method chips so Delivery/Pickup do not flicker. */
  useEffect(() => {
    buyerChoiceRef.current = null;
    methodRef.current = null;
    setMethod(null);
    setOptionsReady(false);
    optionsReadyRef.current = false;
    setIsLoadingOptions(true);
    setCanPickup(false);
    setCanDelivery(false);
    setCanExpress(false);
    setShopDeliveryOn(false);
    setShopExpressOn(false);
    setDeliveryFeeKs(null);
    setExpressFeeKs(null);
    setOptionsError('');
    optionsErrorRef.current = '';
    /** Keep buyer township — only shop delivery options change. */
  }, [shopId]);

  const loadPickupLocation = useCallback(async () => {
    if (!shopId) {
      setPickupShopName('');
      setPickupShopLocation('');
      setPickupShopTownship('');
      setIsLoadingPickup(false);
      return;
    }
    setIsLoadingPickup(true);
    try {
      const shop = await fetchShopContact(shopId);
      setPickupShopName(shop.name);
      setPickupShopLocation(shop.location);
      setPickupShopTownship(shop.township);
      setPickupError('');
      if (shop.phone) setShopPhone(shop.phone);
    } catch (err) {
      const message = getUserFacingError(err, t('errors.loadPickupPoints'));
      setPickupShopName('');
      setPickupShopLocation('');
      setPickupShopTownship('');
      if (message) {
        setPickupError(message);
        onErrorRef.current(message);
      }
    } finally {
      setIsLoadingPickup(false);
    }
  }, [shopId, t]);

  const resolveMainContactId = useCallback(async () => {
    const list = getDeliveryAddresses(await fetchAddresses(token));
    const main = getMainAddress(list);
    const contactId = main?.id ?? list[0]?.id ?? null;
    selectedContactIdRef.current = contactId;
    return contactId;
  }, [token]);

  const loadContactAddresses = useCallback(async () => {
    try {
      await resolveMainContactId();
    } catch {
      selectedContactIdRef.current = null;
    }
  }, [resolveMainContactId]);

  const refreshTownshipFromAddress = useCallback(
    async (addressId: string | null) => {
      if (!addressId) {
        setTownshipId(null);
        return null;
      }
      try {
        const list = await fetchAddresses(token);
        const hit = list.find((a) => String(a.id) === String(addressId));
        const zip = hit?.zip ? String(hit.zip) : null;
        setTownshipId(zip);
        return zip;
      } catch {
        setTownshipId(null);
        return null;
      }
    },
    [token],
  );

  const handleAddressSelectionChange = useCallback(
    (addressId: string | null) => {
      setSelectedAddressId(addressId);
      onAddressSelectionChange?.(addressId);
      void refreshTownshipFromAddress(addressId);
    },
    [onAddressSelectionChange, refreshTownshipFromAddress],
  );

  useEffect(() => {
    void loadPickupLocation();
    void loadContactAddresses();
  }, [loadContactAddresses, loadPickupLocation]);

  /** Seed township before quoting — avoids pickup→delivery snap when address loads late. */
  useEffect(() => {
    let cancelled = false;
    async function seedTownship() {
      try {
        const list = getDeliveryAddresses(await fetchAddresses(token));
        const main = getMainAddress(list);
        const preferred = list.find((a) => a.isDefault) || main || list[0] || null;
        if (cancelled) return;
        if (preferred) {
          setSelectedAddressId(String(preferred.id));
          const zip = preferred.zip ? String(preferred.zip) : null;
          setTownshipId(zip);
          onAddressSelectionChange?.(String(preferred.id));
        }
      } catch {
        // Address load failures surface elsewhere.
      } finally {
        if (!cancelled) setTownshipSeeded(true);
      }
    }
    void seedTownship();
    return () => {
      cancelled = true;
    };
  }, [onAddressSelectionChange, token]);

  useEffect(() => {
    let cancelled = false;

    async function loadShopPhone() {
      if (!shopId) {
        setShopPhone('');
        return;
      }
      try {
        const contact = await fetchShopContact(shopId);
        if (!cancelled) setShopPhone(contact.phone);
      } catch {
        if (!cancelled) setShopPhone('');
      }
    }

    void loadShopPhone();
    return () => {
      cancelled = true;
    };
  }, [shopId]);

  useEffect(() => {
    let cancelled = false;

    async function loadOptions() {
      if (!shopId || !townshipSeeded) {
        return;
      }

      /** Marketplace never blanks chips while re-quoting — only first load shows spinner. */
      const initialLoad = !optionsReadyRef.current;
      if (initialLoad) setIsLoadingOptions(true);

      try {
        const allShopIds = [
          shopId,
          ...extraShopIds.filter((id) => id && id !== shopId),
        ];
        const settingsList = await Promise.all(
          allShopIds.map((id) => fetchShopDeliverySettings(id)),
        );
        if (cancelled) return;
        const deliveryEnabled = settingsList.every((s) => s.deliveryEnabled);
        const expressEnabled = settingsList.every((s) => s.expressEnabled);
        setShopDeliveryOn(deliveryEnabled);
        setShopExpressOn(expressEnabled);

        /** No chips until township is fixed — same-state / zone / express need it. */
        let nextCanPickup = false;
        let nextCanDelivery = false;
        let nextCanExpress = false;
        let nextDeliveryFee: number | null = null;
        let nextExpressFee: number | null = null;

        if (townshipId) {
          const quotes = await Promise.all(
            allShopIds.map((id) => fetchShopDeliveryQuote(id, townshipId)),
          );
          if (cancelled) return;
          nextCanPickup = quotes.every((q) => q.canPickup);
          nextCanDelivery = quotes.every((q) => q.canDelivery);
          nextCanExpress = quotes.every((q) => q.canExpress);
          nextDeliveryFee = quotes.every((q) => q.deliveryFeeKs != null)
            ? quotes.reduce((s, q) => s + (q.deliveryFeeKs || 0), 0)
            : null;
          nextExpressFee = quotes.every((q) => q.expressFeeKs != null)
            ? quotes.reduce((s, q) => s + (q.expressFeeKs || 0), 0)
            : null;
        }

        setCanPickup(nextCanPickup);
        setCanDelivery(nextCanDelivery);
        setCanExpress(nextCanExpress);
        setDeliveryFeeKs(nextDeliveryFee);
        setExpressFeeKs(nextExpressFee);
        setOptionsError('');
        optionsErrorRef.current = '';
        setOptionsReady(true);
        optionsReadyRef.current = true;

        const nextMethod = resolveMethod({
          canPickup: nextCanPickup,
          canDelivery: nextCanDelivery,
          canExpress: nextCanExpress,
          preferred: buyerChoiceRef.current,
          current: methodRef.current,
        });
        if (nextMethod !== methodRef.current) {
          methodRef.current = nextMethod;
          setMethod(nextMethod);
          if (nextMethod) onFulfillmentChangeRef.current(nextMethod);
        }

        const nextClosed =
          (!nextCanPickup && !deliveryEnabled && !expressEnabled) ||
          (Boolean(townshipId) && !nextCanPickup && !nextCanDelivery && !nextCanExpress);

        emitAvailability({
          canPickup: nextCanPickup,
          canDelivery: nextCanDelivery,
          canExpress: nextCanExpress,
          method: nextMethod,
          deliveryFeeKs: nextDeliveryFee,
          expressFeeKs: nextExpressFee,
          shopPhone: shopPhoneRef.current,
          closed: nextClosed,
        });
      } catch (err) {
        if (cancelled) return;
        const message =
          getUserFacingError(err, t('fulfillment.optionsFailed')) ||
          t('fulfillment.optionsFailed');
        onErrorRef.current(message);
        setCanPickup(false);
        setCanDelivery(false);
        setCanExpress(false);
        setDeliveryFeeKs(null);
        setExpressFeeKs(null);
        setOptionsError(message);
        optionsErrorRef.current = message;
        setOptionsReady(true);
        optionsReadyRef.current = true;
        methodRef.current = null;
        setMethod(null);
        emitAvailability({
          canPickup: false,
          canDelivery: false,
          canExpress: false,
          method: null,
          deliveryFeeKs: null,
          expressFeeKs: null,
          shopPhone: shopPhoneRef.current,
          closed: false,
        });
      } finally {
        if (!cancelled) setIsLoadingOptions(false);
      }
    }

    void loadOptions();
    return () => {
      cancelled = true;
    };
    // optionsReady intentionally omitted — read via ref so re-quotes do not blank UI
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emitAvailability, extraShopIds, optionsRetry, shopId, t, townshipId, townshipSeeded]);

  useImperativeHandle(
    ref,
    () => ({
      resolveSelection: async () => {
        if (optionsErrorRef.current) {
          throw new Error(optionsErrorRef.current);
        }
        if (!method || (!canPickup && !canDelivery && !canExpress)) {
          throw new Error(t('fulfillment.closedCheckout'));
        }

        if (method === 'pickup') {
          let addressId = (await addressRef.current?.resolveAddressId()) || null;
          if (!addressId) {
            addressId = selectedContactIdRef.current;
          }
          if (!addressId) {
            try {
              addressId = await resolveMainContactId();
            } catch {
              addressId = null;
            }
          }
          if (!addressId) {
            throw new Error(t('checkout.errorSelectContact'));
          }
          /** Platform pickup is always at the merchant shop (no separate points list). */
          return { fulfillmentMethod: 'pickup', pickupPointId: 'shop', addressId };
        }

        const addressId = await addressRef.current?.resolveAddressId();
        if (!addressId) {
          throw new Error(t('checkout.errorSelectAddress'));
        }
        if (method === 'express') {
          return { fulfillmentMethod: 'express', addressId };
        }
        return { fulfillmentMethod: 'delivery', addressId };
      },
    }),
    [canDelivery, canExpress, canPickup, method, resolveMainContactId, t],
  );

  const pickupAddressLine = [pickupShopLocation, pickupShopTownship]
    .filter(Boolean)
    .join(', ');

  const chipCount = Number(canPickup) + Number(canDelivery) + Number(canExpress);
  const shopFullyOff = !canPickup && !shopDeliveryOn && !shopExpressOn;
  const locationClosed = Boolean(townshipId) && chipCount === 0 && !optionsError;
  const closed =
    optionsReady && !isLoadingOptions && !optionsError && (shopFullyOff || locationClosed);
  /** Need an address to unlock Delivery/Express when township not known yet. */
  const needsAddressToUnlock =
    optionsReady &&
    !closed &&
    !optionsError &&
    !townshipId &&
    !canDelivery &&
    !canExpress &&
    (shopDeliveryOn || shopExpressOn);
  /** Show every available method, including Pickup-only, so the chip stays visible. */
  const showFulfillChips = optionsReady && !closed && !optionsError && chipCount >= 1;
  const activeFee =
    method === 'express' ? expressFeeKs : method === 'delivery' ? deliveryFeeKs : 0;
  /** Keep address pick on Delivery, Express, Pickup, and unsupported location. */
  const showAddressPanel =
    optionsReady &&
    (closed ||
      Boolean(optionsError) ||
      method === 'delivery' ||
      method === 'express' ||
      method === 'pickup' ||
      needsAddressToUnlock);
  const showPickupPanel = !closed && !optionsError && optionsReady && method === 'pickup';

  useEffect(() => {
    if (!optionsReady) return;
    const nextClosed =
      !optionsError &&
      ((!canPickup && !shopDeliveryOn && !shopExpressOn) ||
        (Boolean(townshipId) && !canPickup && !canDelivery && !canExpress));
    // Keep parent fee label / closed flag in sync when method changes.
    emitAvailability({
      canPickup,
      canDelivery,
      canExpress,
      method,
      deliveryFeeKs,
      expressFeeKs,
      shopPhone,
      closed: nextClosed,
    });
  }, [
    canDelivery,
    canExpress,
    canPickup,
    deliveryFeeKs,
    emitAvailability,
    expressFeeKs,
    method,
    optionsError,
    optionsReady,
    shopDeliveryOn,
    shopExpressOn,
    shopPhone,
    townshipId,
  ]);

  return (
    <View style={styles.wrap}>
      <Text style={[styles.sectionTitle, { color: colors.text, fontSize: fs(rs(16)), lineHeight: lh(16) }]}>
        {t('fulfillment.howToFulfill')}
      </Text>

      {isLoadingOptions ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.primary} />
          <Text style={{ color: colors.textMuted, marginLeft: 10, lineHeight: lh(14) }}>
            {t('fulfillment.loadingOptions')}
          </Text>
        </View>
      ) : null}

      {optionsError ? (
        <LiquidSurface
          style={[styles.card, { borderColor: cardBorder }]}
          backgroundColor={colors.card}
          glassStyle="regular"
          interactive
          cornerRadius={16}>
          <Text
            style={[
              styles.closedTitle,
              { color: colors.text, fontSize: fs(rs(15)), lineHeight: lh(15) },
            ]}>
            {t('fulfillment.optionsFailed')}
          </Text>
          <Text
            style={{
              color: colors.textMuted,
              fontSize: fs(rs(13)),
              lineHeight: lh(13),
              marginTop: 8,
            }}>
            {optionsError}
          </Text>
          <Pressable
            onPress={() => setOptionsRetry((n) => n + 1)}
            accessibilityRole="button"
            style={{ marginTop: 12 }}>
            <Text
              style={{
                color: colors.primary,
                fontSize: fs(rs(14)),
                lineHeight: lh(14),
                fontWeight: '700',
              }}>
              {t('fulfillment.retryOptions')}
            </Text>
          </Pressable>
        </LiquidSurface>
      ) : null}

      {closed ? (
        <LiquidSurface
          style={[styles.card, { borderColor: cardBorder }]}
          backgroundColor={colors.card}
          glassStyle="regular"
          interactive
          cornerRadius={16}>
          <Text
            style={[
              styles.closedTitle,
              { color: colors.text, fontSize: fs(rs(15)), lineHeight: lh(15) },
            ]}>
            {t('fulfillment.closedCheckout')}
          </Text>
          {shopPhone ? (
            <Pressable
              onPress={() => {
                void Linking.openURL(`tel:${shopPhone.replace(/[^\d+]/g, '')}`);
              }}
              accessibilityRole="link">
              <Text
                style={[
                  styles.closedPhone,
                  { color: colors.primary, fontSize: fs(rs(15)), lineHeight: lh(15) },
                ]}>
                {t('fulfillment.closedCheckoutCall', { phone: shopPhone })}
              </Text>
            </Pressable>
          ) : (
            <Text
              style={{ color: colors.textMuted, fontSize: fs(rs(13)), lineHeight: lh(13), marginTop: 8 }}>
              {t('fulfillment.closedCheckoutNoPhone')}
            </Text>
          )}
          <Text
            style={{
              color: colors.textMuted,
              fontSize: fs(rs(13)),
              lineHeight: lh(13),
              marginTop: 10,
            }}>
            {t('fulfillment.closedCheckoutChangeAddress')}
          </Text>
        </LiquidSurface>
      ) : null}

      {/* Marketplace-style chips — stable row, no remounting segment track */}
      {showFulfillChips ? (
        <View style={styles.chipRow}>
          {canDelivery ? (
            <MethodChip
              label={t('fulfillment.delivery')}
              selected={method === 'delivery'}
              onPress={() => setFulfillment('delivery')}
              colors={colors}
              fontSize={fs(rs(13))}
              lineHeight={lh(13)}
            />
          ) : null}
          {canExpress ? (
            <MethodChip
              label={t('fulfillment.express')}
              selected={method === 'express'}
              onPress={() => setFulfillment('express')}
              colors={colors}
              fontSize={fs(rs(13))}
              lineHeight={lh(13)}
            />
          ) : null}
          {canPickup ? (
            <MethodChip
              label={t('fulfillment.selfPickup')}
              selected={method === 'pickup'}
              onPress={() => setFulfillment('pickup')}
              colors={colors}
              fontSize={fs(rs(13))}
              lineHeight={lh(13)}
            />
          ) : null}
        </View>
      ) : null}

      {showPickupPanel ? (
        <View style={styles.pickupBlock}>
          <Text
            style={{
              color: colors.text,
              fontSize: fs(rs(15)),
              lineHeight: lh(15),
              fontWeight: '700',
            }}>
            {t('fulfillment.pickupAtShop')}
          </Text>
          <Text
            style={{
              color: colors.textMuted,
              fontSize: fs(rs(13)),
              lineHeight: lh(13),
              marginTop: 4,
            }}>
            {t('fulfillment.pickupPayCash')}
          </Text>
          {pickupError ? <HelperText type="info">{pickupError}</HelperText> : null}
          {pickupShopName || pickupAddressLine ? (
            <View style={{ marginTop: 10 }}>
              {pickupShopName ? (
                <Text
                  style={{
                    color: colors.text,
                    fontSize: fs(rs(14)),
                    lineHeight: lh(14),
                    fontWeight: '600',
                  }}>
                  {pickupShopName}
                </Text>
              ) : null}
              {pickupAddressLine ? (
                <Text
                  style={{
                    color: colors.textMuted,
                    fontSize: fs(rs(13)),
                    lineHeight: lh(13),
                    marginTop: 2,
                  }}>
                  {pickupAddressLine}
                </Text>
              ) : null}
              {shopPhone ? (
                <Pressable
                  onPress={() => {
                    void Linking.openURL(`tel:${shopPhone.replace(/[^\d+]/g, '')}`);
                  }}
                  accessibilityRole="link"
                  style={{ marginTop: 6 }}>
                  <Text
                    style={{
                      color: colors.primary,
                      fontSize: fs(rs(13)),
                      lineHeight: lh(13),
                      fontWeight: '600',
                    }}>
                    {t('fulfillment.closedCheckoutCall', { phone: shopPhone })}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : isLoadingPickup ? (
            <View style={[styles.loadingRow, { marginTop: 8 }]}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : (
            <Text
              style={{
                color: colors.textMuted,
                fontSize: fs(rs(12)),
                lineHeight: lh(12),
                marginTop: 8,
              }}>
              {t('fulfillment.noPickupHint')}
            </Text>
          )}
        </View>
      ) : null}

      {showAddressPanel ? (
        <LiquidSurface
          style={[styles.card, { borderColor: cardBorder }]}
          backgroundColor={colors.card}
          glassStyle="regular"
          interactive
          cornerRadius={16}>
          <View>
            <Text
              style={[
                styles.hintLabel,
                { color: colors.textMuted, fontSize: fs(rs(12)), lineHeight: lh(12) },
              ]}>
              {method === 'pickup'
                ? t('fulfillment.pickupArea')
                : method === 'express'
                  ? t('fulfillment.expressAddress')
                  : t('fulfillment.deliveryAddress')}
            </Text>
            {method && (method === 'delivery' || method === 'express') && activeFee != null ? (
              <Text
                style={{
                  color: colors.textMuted,
                  fontSize: fs(rs(13)),
                  lineHeight: lh(13),
                  marginBottom: 10,
                }}>
                {t('fulfillment.feeLabel')}:{' '}
                {activeFee > 0 ? formatPrice(activeFee) : t('cart.deliveryFree')}
              </Text>
            ) : null}
            <AddressCheckoutSection
              ref={addressRef}
              token={token}
              onError={onError}
              onSelectionChange={handleAddressSelectionChange}
              embedded
            />
          </View>
        </LiquidSurface>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 0,
  },
  sectionTitle: {
    fontWeight: '600',
    marginBottom: 12,
    paddingVertical: 2,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  chip: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 96,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  chipLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  pickupBlock: {
    marginBottom: 16,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  hintLabel: {
    fontWeight: '700',
    letterSpacing: 0.2,
    marginBottom: 12,
    paddingVertical: 2,
  },
  closedTitle: {
    fontWeight: '700',
  },
  closedPhone: {
    fontWeight: '600',
    marginTop: 10,
    textDecorationLine: 'underline',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    marginBottom: 8,
  },
  emptyBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
  },
  emptyTitle: {
    fontWeight: '700',
    marginBottom: 6,
  },
  selectedCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  selectedBadge: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  pointCard: {
    borderWidth: 1,
    borderRadius: 12,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  pointContent: {
    flex: 1,
    minWidth: 0,
    marginLeft: 10,
    paddingTop: 2,
  },
  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
    flexShrink: 0,
  },
  radioInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
});
