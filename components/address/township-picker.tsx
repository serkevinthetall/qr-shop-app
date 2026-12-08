import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ActivityIndicator, HelperText } from 'react-native-paper';

import type { Township } from '@/constants/townships';
import { inputCaretProps } from '@/constants/text-input';
import { useLanguage } from '@/contexts/language-context';
import { useAppColors, useThemeMode } from '@/contexts/theme-context';
import { useResponsive } from '@/hooks/use-responsive';
import {
  fetchPublishedTownships,
  type PublishedTownship,
} from '@/services/address-api';

type TownshipPickerProps = {
  label?: string;
  value: string;
  selectedTownship: Township | null;
  onChangeText: (value: string) => void;
  onSelect: (township: Township) => void;
  error?: string;
  /** Auth token when available — public townships still load without it. */
  token?: string | null;
};

function stateLabel(state: string) {
  return state.replace(/\s*\(MM\)\s*$/i, '').trim();
}

function toTownship(row: PublishedTownship, language: string): Township {
  const name =
    language === 'my'
      ? String(row.nameMm || row.nameEn || row.name || '')
      : String(row.nameEn || row.nameMm || row.name || '');
  return {
    id: row.id,
    name,
    state: row.state,
    zip: row.postalCode || '',
    country: 'Myanmar',
  };
}

/**
 * Universal State → Township picker (same pattern as QR Shop Marketplace).
 * Choose state/region first, then search or pick a township in that state.
 */
export function TownshipPicker({
  selectedTownship,
  onChangeText,
  onSelect,
  error,
  token,
}: TownshipPickerProps) {
  const colors = useAppColors();
  const { isDark } = useThemeMode();
  const { rs } = useResponsive();
  const { t, fs, lh, language } = useLanguage();

  const [rows, setRows] = useState<PublishedTownship[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [stateKey, setStateKey] = useState(selectedTownship?.state ?? '');
  const [stateOpen, setStateOpen] = useState(false);
  const [townshipOpen, setTownshipOpen] = useState(false);
  const [townshipQuery, setTownshipQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    void fetchPublishedTownships(token)
      .then((list) => {
        if (cancelled) return;
        setRows(list);
        setLoadError('');
      })
      .catch(() => {
        if (cancelled) return;
        setRows([]);
        setLoadError(t('township.noTownships'));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [t, token]);

  useEffect(() => {
    if (selectedTownship?.state && selectedTownship.state !== stateKey) {
      setStateKey(selectedTownship.state);
      setStateOpen(false);
    }
  }, [selectedTownship?.state, stateKey]);

  const options = useMemo(
    () => rows.map((row) => toTownship(row, language)),
    [language, rows],
  );

  const allStates = useMemo(() => {
    const map = new Map<string, true>();
    for (const item of options) {
      if (item.state) map.set(item.state, true);
    }
    return Array.from(map.keys()).sort((a, b) =>
      stateLabel(a).localeCompare(stateLabel(b)),
    );
  }, [options]);

  const inState = useMemo(() => {
    if (!stateKey) return [];
    return options
      .filter((item) => item.state === stateKey)
      .sort((a, b) => a.name.localeCompare(b.name, language === 'my' ? 'my' : 'en'));
  }, [options, stateKey, language]);

  const townshipSuggestions = useMemo(() => {
    if (!stateKey) return [];
    const q = townshipQuery.trim().toLowerCase();
    if (!q) return inState.slice(0, 60);
    return inState
      .filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.zip.toLowerCase().includes(q) ||
          stateLabel(item.state).toLowerCase().includes(q),
      )
      .slice(0, 60);
  }, [inState, stateKey, townshipQuery]);

  const handlePickState = (next: string) => {
    const changed = next !== stateKey;
    setStateKey(next);
    setStateOpen(false);
    setTownshipOpen(false);
    setTownshipQuery('');
    if (changed) {
      // Parent clears selectedTownship when townshipQuery is wiped.
      onChangeText('');
    }
  };

  const handlePickTownship = (township: Township) => {
    /**
     * Only onSelect — parent onChangeText clears selectedTownship.
     * Calling both wiped the pick (could not choose township in edit address).
     */
    onSelect(township);
    setTownshipQuery('');
    setTownshipOpen(false);
  };

  const fieldBorder = error ? colors.danger : colors.border;
  const stateBorder =
    error ? colors.danger : stateOpen ? colors.primary : colors.border;
  const townshipBorder = error
    ? colors.danger
    : townshipOpen
      ? colors.primary
      : colors.border;

  const hintText = error || t('township.hint');
  const hintColor = error ? colors.danger : colors.textMuted;
  const selectedValid = Boolean(selectedTownship?.id && selectedTownship.name);

  if (isLoading && rows.length === 0) {
    return (
      <View style={styles.wrapper}>
        <ActivityIndicator color={colors.primary} style={{ marginVertical: 12 }} />
      </View>
    );
  }

  if (!isLoading && rows.length === 0) {
    return (
      <View style={styles.wrapper}>
        <Text style={[styles.hint, { color: colors.danger, fontSize: fs(rs(12)), lineHeight: lh(12) }]}>
          {loadError || t('township.noTownships')}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.wrapper}>
      <Text
        style={[
          styles.hint,
          {
            color: hintColor,
            fontSize: fs(rs(12)),
            lineHeight: lh(12),
            fontWeight: error ? '600' : '400',
          },
        ]}>
        {hintText}
      </Text>

      <Text
        style={[
          styles.fieldLabel,
          { color: colors.textMuted, fontSize: fs(rs(13)), lineHeight: lh(13) },
        ]}>
        {t('township.stateRegion')}
      </Text>
      <View style={styles.block}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('township.selectState')}
          accessibilityState={{ expanded: stateOpen }}
          onPress={() => {
            setStateOpen((o) => !o);
            setTownshipOpen(false);
          }}
          style={[
            styles.selectField,
            {
              borderColor: stateBorder,
              backgroundColor: colors.card,
            },
          ]}>
          <Text
            style={[
              styles.selectValue,
              {
                color: stateKey ? colors.text : colors.textMuted,
                fontSize: fs(rs(15)),
                lineHeight: lh(15),
              },
            ]}
            numberOfLines={1}>
            {stateKey ? stateLabel(stateKey) : t('township.selectState')}
          </Text>
          <MaterialIcons
            name={stateOpen ? 'keyboard-arrow-up' : 'keyboard-arrow-down'}
            size={rs(22)}
            color={colors.textMuted}
          />
        </Pressable>

        {stateOpen ? (
          <View style={[styles.dropdown, { borderColor: colors.border, backgroundColor: colors.card }]}>
            <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={styles.dropdownScroll}>
              {allStates.map((s) => {
                const on = stateKey === s;
                return (
                  <Pressable
                    key={s}
                    onPress={() => handlePickState(s)}
                    style={[
                      styles.optionRow,
                      {
                        borderBottomColor: colors.border,
                        backgroundColor: colors.card,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.optionName,
                        {
                          color: on ? colors.primary : colors.text,
                          fontWeight: on ? '700' : '500',
                          fontSize: fs(rs(14)),
                          lineHeight: lh(14),
                        },
                      ]}
                      numberOfLines={1}>
                      {stateLabel(s)}
                    </Text>
                    {on ? (
                      <MaterialIcons name="check" size={rs(18)} color={colors.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
              {allStates.length === 0 ? (
                <Text
                  style={[
                    styles.emptyText,
                    { color: colors.textMuted, fontSize: fs(rs(12)), lineHeight: lh(12) },
                  ]}>
                  {t('township.noStates')}
                </Text>
              ) : null}
            </ScrollView>
          </View>
        ) : null}
      </View>

      {stateKey ? (
        <>
          <Text
            style={[
              styles.fieldLabel,
              { color: colors.textMuted, fontSize: fs(rs(13)), lineHeight: lh(13) },
            ]}>
            {t('township.label')}
          </Text>
          {selectedValid && !townshipOpen ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('township.label')}
              onPress={() => {
                setTownshipOpen(true);
                setTownshipQuery('');
                setStateOpen(false);
              }}
              style={[
                styles.selectedTownship,
                {
                  borderColor: fieldBorder,
                  backgroundColor: colors.card,
                },
              ]}>
              <View style={styles.selectedTownshipText}>
                <Text
                  style={[
                    styles.optionName,
                    {
                      color: colors.text,
                      fontWeight: '600',
                      fontSize: fs(rs(15)),
                      lineHeight: lh(15),
                    },
                  ]}
                  numberOfLines={2}>
                  {selectedTownship!.name}
                </Text>
                <Text
                  style={[
                    styles.optionMeta,
                    { color: colors.textMuted, fontSize: fs(rs(12)), lineHeight: lh(12) },
                  ]}
                  numberOfLines={1}>
                  {stateLabel(selectedTownship!.state)}
                  {selectedTownship!.zip ? ` · ${selectedTownship!.zip}` : ''}
                </Text>
              </View>
              <MaterialIcons name="keyboard-arrow-down" size={rs(22)} color={colors.textMuted} />
            </Pressable>
          ) : (
            <View style={styles.block}>
              <View
                style={[
                  styles.searchField,
                  {
                    borderColor: townshipBorder,
                    backgroundColor: colors.card,
                  },
                ]}>
                <TextInput
                  value={townshipQuery}
                  onChangeText={(q) => {
                    setTownshipQuery(q);
                    setTownshipOpen(true);
                    setStateOpen(false);
                  }}
                  onFocus={() => {
                    setTownshipOpen(true);
                    setStateOpen(false);
                  }}
                  placeholder={t('township.searchOrSelect')}
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="words"
                  style={[
                    styles.searchInput,
                    {
                      color: colors.text,
                      fontSize: fs(rs(15)),
                    },
                  ]}
                  {...inputCaretProps(isDark)}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('township.label')}
                  hitSlop={8}
                  onPress={() => {
                    setTownshipOpen((o) => !o);
                    setStateOpen(false);
                  }}
                  style={styles.chevronBtn}>
                  <MaterialIcons
                    name={townshipOpen ? 'keyboard-arrow-up' : 'keyboard-arrow-down'}
                    size={rs(22)}
                    color={colors.textMuted}
                  />
                </Pressable>
              </View>

              {townshipOpen ? (
                <View
                  style={[styles.dropdown, { borderColor: colors.border, backgroundColor: colors.card }]}>
                  <View
                    style={[
                      styles.dropdownHeader,
                      { borderBottomColor: colors.border, backgroundColor: colors.surface },
                    ]}>
                    <Text
                      style={[
                        styles.dropdownHeaderText,
                        { color: colors.textMuted, fontSize: fs(rs(11)), lineHeight: lh(11) },
                      ]}
                      numberOfLines={1}>
                      {townshipQuery.trim()
                        ? t('township.matchesIn', { state: stateLabel(stateKey) })
                        : t('township.townshipsIn', { state: stateLabel(stateKey) })}
                    </Text>
                  </View>
                  <ScrollView
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                    style={styles.dropdownScrollTall}>
                    {townshipSuggestions.map((item) => {
                      const on = selectedTownship?.id === item.id;
                      return (
                        <Pressable
                          key={`${item.id}-${item.zip}`}
                          onPress={() => handlePickTownship(item)}
                          style={[
                            styles.optionRow,
                            {
                              borderBottomColor: colors.border,
                              backgroundColor: colors.card,
                            },
                          ]}>
                          <View style={styles.selectedTownshipText}>
                            <Text
                              style={[
                                styles.optionName,
                                {
                                  color: on ? colors.primary : colors.text,
                                  fontWeight: on ? '700' : '500',
                                  fontSize: fs(rs(14)),
                                  lineHeight: lh(14),
                                },
                              ]}
                              numberOfLines={2}>
                              {item.name}
                            </Text>
                            <Text
                              style={[
                                styles.optionMeta,
                                {
                                  color: colors.textMuted,
                                  fontSize: fs(rs(12)),
                                  lineHeight: lh(12),
                                },
                              ]}
                              numberOfLines={1}>
                              {stateLabel(item.state)}
                              {item.zip ? ` · ${item.zip}` : ''}
                            </Text>
                          </View>
                          {on ? (
                            <MaterialIcons name="check" size={rs(18)} color={colors.primary} />
                          ) : null}
                        </Pressable>
                      );
                    })}
                    {townshipSuggestions.length === 0 ? (
                      <Text
                        style={[
                          styles.emptyText,
                          { color: colors.textMuted, fontSize: fs(rs(12)), lineHeight: lh(12) },
                        ]}>
                        {t('township.noMatch')}
                      </Text>
                    ) : null}
                  </ScrollView>
                </View>
              ) : null}
            </View>
          )}
        </>
      ) : null}

      {error ? <HelperText type="error">{error}</HelperText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 4,
  },
  hint: {
    marginBottom: 14,
  },
  fieldLabel: {
    marginBottom: 6,
    fontWeight: '600',
  },
  block: {
    marginBottom: 14,
  },
  selectField: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  selectValue: {
    flex: 1,
    fontWeight: '500',
  },
  chevronBtn: {
    height: 36,
    width: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdown: {
    marginTop: 8,
    maxHeight: 200,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    overflow: 'hidden',
  },
  dropdownScroll: {
    maxHeight: 192,
  },
  dropdownScrollTall: {
    maxHeight: 208,
  },
  dropdownHeader: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dropdownHeaderText: {
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  optionName: {
    fontWeight: '500',
  },
  optionMeta: {
    marginTop: 2,
  },
  emptyText: {
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  selectedTownship: {
    marginBottom: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  selectedTownshipText: {
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
  },
  searchField: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingLeft: 14,
    paddingRight: 4,
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
  },
});
