import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DetailHeaderBar } from '@/components/detail-header-bar';
import { useChat } from '@/contexts/chat-context';
import { useLanguage } from '@/contexts/language-context';
import { useAppColors, useThemeMode } from '@/contexts/theme-context';
import { useResponsive } from '@/hooks/use-responsive';
import { inputCaretProps } from '@/constants/text-input';
import type { ChatThread } from '@/services/chat-api';
import { isLiquidUiEnabled } from '@/utils/liquid-ui';

type FilterId = 'all' | 'unread';

const AVATAR_TONES = [
  { bg: '#ccfbf1', fg: '#0d9488' },
  { bg: '#ede9fe', fg: '#7c3aed' },
  { bg: '#ffe4e6', fg: '#e11d48' },
  { bg: '#ffedd5', fg: '#ea580c' },
  { bg: '#e0f2fe', fg: '#0284c7' },
];

function formatThreadTime(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  if (
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate()
  ) {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function avatarTone(key: string) {
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) hash = (hash + key.charCodeAt(i) * (i + 1)) % 997;
  return AVATAR_TONES[hash % AVATAR_TONES.length]!;
}

export default function MessagesScreen() {
  const router = useRouter();
  const colors = useAppColors();
  const { isDark } = useThemeMode();
  const { t, fs, lh, language } = useLanguage();
  const { contentMaxWidth, width } = useResponsive();
  const { threads, isLoading, refresh } = useChat();
  const liquid = isLiquidUiEnabled();
  const isMyanmar = language === 'my';
  /** Nearly full width (~90%) with a small side gap. */
  const listWidth = Math.min(contentMaxWidth, Math.round(width * 0.9));

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterId>('all');

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return threads.filter((th) => {
      const unread = Number(th.unread) || 0;
      if (filter === 'unread' && unread <= 0) return false;
      if (!q) return true;
      const title = (th.shopName || '').toLowerCase();
      const preview = (th.lastMessage || '').toLowerCase();
      return title.includes(q) || preview.includes(q);
    });
  }, [threads, query, filter]);

  const openThread = (thread: ChatThread) => {
    if (!thread.shopId) return;
    router.push(`/chat/${encodeURIComponent(thread.shopId)}` as Href);
  };

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: colors.background }]}
      edges={liquid ? ['bottom'] : ['top', 'bottom']}>
      <DetailHeaderBar title={t('messages.title')} />

      {isLoading && threads.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            paddingTop: 12,
            paddingBottom: 28,
            width: listWidth,
            alignSelf: 'center',
            flexGrow: 1,
          }}
          ListHeaderComponent={
            <View>
              <View
                style={[
                  styles.searchBox,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.card,
                    minHeight: isMyanmar ? 52 : 44,
                  },
                ]}>
                <MaterialIcons name="search" size={18} color={colors.textMuted} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder={t('messages.searchPlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.searchInput, { color: colors.text, fontSize: fs(14) }]}
                  {...inputCaretProps(isDark)}
                />
                {query.trim() ? (
                  <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityRole="button">
                    <MaterialIcons name="close" size={16} color={colors.textMuted} />
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.filters}>
                {(
                  [
                    { id: 'all' as const, label: t('messages.filterAll') },
                    { id: 'unread' as const, label: t('messages.filterUnread') },
                  ] as const
                ).map((f) => {
                  const active = filter === f.id;
                  return (
                    <Pressable
                      key={f.id}
                      onPress={() => setFilter(f.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? colors.primary : colors.card,
                          borderColor: active ? colors.primary : colors.border,
                          paddingVertical: isMyanmar ? 10 : 6,
                        },
                      ]}>
                      <Text
                        style={{
                          color: active ? colors.onPrimary : colors.text,
                          fontWeight: '700',
                          fontSize: fs(12),
                        }}>
                        {f.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          }
          ListEmptyComponent={
            <View
              style={[styles.emptyCard, { borderColor: colors.border, backgroundColor: colors.card }]}>
              <Text
                style={{
                  color: colors.text,
                  fontWeight: '600',
                  fontSize: fs(15),
                  textAlign: 'center',
                  lineHeight: lh(15),
                }}>
                {query.trim() || filter === 'unread'
                  ? t('messages.noSearchResults')
                  : t('messages.empty')}
              </Text>
              {!query.trim() && filter === 'all' ? (
                <Text
                  style={{
                    marginTop: 8,
                    color: colors.textMuted,
                    fontSize: fs(13),
                    textAlign: 'center',
                    lineHeight: lh(13),
                  }}>
                  {t('messages.emptyBody')}
                </Text>
              ) : null}
            </View>
          }
          renderItem={({ item, index }) => {
            const unread = Number(item.unread) || 0;
            const title = item.shopName?.trim() || t('messages.shopFallback');
            const tone = avatarTone(item.shopId || item.id);
            const showDivider = index < rows.length - 1;
            const isFirst = index === 0;
            const isLast = index === rows.length - 1;
            return (
              <View
                style={[
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.card,
                    borderLeftWidth: StyleSheet.hairlineWidth,
                    borderRightWidth: StyleSheet.hairlineWidth,
                  },
                  isFirst
                    ? {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopLeftRadius: 16,
                        borderTopRightRadius: 16,
                        overflow: 'hidden',
                      }
                    : null,
                  isLast
                    ? {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomLeftRadius: 16,
                        borderBottomRightRadius: 16,
                        overflow: 'hidden',
                      }
                    : null,
                ]}>
                <Pressable
                  onPress={() => openThread(item)}
                  style={[
                    styles.row,
                    showDivider
                      ? {
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderBottomColor: colors.border,
                        }
                      : null,
                    unread > 0
                      ? {
                          backgroundColor: isDark
                            ? 'rgba(13,148,136,0.12)'
                            : 'rgba(13,148,136,0.06)',
                        }
                      : null,
                    isMyanmar ? { paddingVertical: 16 } : null,
                  ]}>
                  <View style={[styles.avatar, { backgroundColor: tone.bg }]}>
                    {item.shopLogoUrl ? (
                      <Image
                        source={{ uri: item.shopLogoUrl }}
                        style={styles.avatarImage}
                        contentFit="cover"
                      />
                    ) : (
                      <MaterialIcons name="storefront" size={20} color={tone.fg} />
                    )}
                  </View>
                  <View style={styles.rowBody}>
                    <View style={styles.rowTop}>
                      <Text
                        style={{
                          flex: 1,
                          color: colors.text,
                          fontWeight: unread > 0 ? '800' : '700',
                          fontSize: fs(14),
                          lineHeight: lh(14),
                        }}
                        numberOfLines={1}>
                        {title}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontSize: fs(11) }}>
                        {formatThreadTime(item.lastAt)}
                      </Text>
                    </View>
                    <Text
                      style={{
                        marginTop: 4,
                        color: unread > 0 ? colors.text : colors.textMuted,
                        fontWeight: unread > 0 ? '600' : '400',
                        fontSize: fs(13),
                        lineHeight: lh(13),
                      }}
                      numberOfLines={2}>
                      {item.lastMessage?.trim() || t('messages.noMessagesYet')}
                    </Text>
                  </View>
                  {unread > 0 ? (
                    <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                      <Text style={{ color: colors.onPrimary, fontSize: 11, fontWeight: '700' }}>
                        {unread > 9 ? '9+' : unread}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 8,
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  emptyCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 48,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: { width: '100%', height: '100%' },
  rowBody: { flex: 1, minWidth: 0 },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
});
