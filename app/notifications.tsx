import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter, type Href } from 'expo-router';
import { useEffect } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DetailHeaderBar } from '@/components/detail-header-bar';
import { useLanguage } from '@/contexts/language-context';
import { useNotifications } from '@/contexts/notification-context';
import { useAppColors, useThemeMode } from '@/contexts/theme-context';
import {
  localizedNotificationText,
  notificationDateToMs,
  type AppNotification,
} from '@/services/notification-api';
import { formatPrice } from '@/types/product';
import { isLiquidUiEnabled, liquidGlassBorder } from '@/utils/liquid-ui';

function useRelativeTime() {
  const { t } = useLanguage();

  return (date: string) => {
    const ms = notificationDateToMs(date);

    if (!ms) {
      return '';
    }

    const diff = Date.now() - ms;
    const minutes = Math.floor(diff / 60000);

    if (minutes < 1) {
      return t('notifications.justNow');
    }

    if (minutes < 60) {
      return t('notifications.minutesAgo', { count: minutes });
    }

    const hours = Math.floor(minutes / 60);

    if (hours < 24) {
      return t('notifications.hoursAgo', { count: hours });
    }

    const days = Math.floor(hours / 24);
    return t('notifications.daysAgo', { count: days });
  };
}

export default function NotificationsScreen() {
  const router = useRouter();
  const colors = useAppColors();
  const { isDark } = useThemeMode();
  const { t, fs, lh, language } = useLanguage();
  const { notifications, isLoading, error, refresh, markAllSeen } = useNotifications();
  const getRelativeTime = useRelativeTime();
  const liquid = isLiquidUiEnabled();
  const cardBorder = liquid ? liquidGlassBorder(isDark) : colors.border;

  // Opening the screen clears the unread badge.
  useEffect(() => {
    markAllSeen();
  }, [markAllSeen]);

  const renderItem = ({ item }: { item: AppNotification }) => {
    const isProduct = item.type === 'product';
    const isMessage = item.type === 'message';
    const isOrder = item.type === 'order';
    const isAnnouncement = item.type === 'announcement';
    const localized = localizedNotificationText(item, language);
    const title = isProduct
      ? t('notifications.productOccurredTitle', {
          ribbon: item.ribbon_name?.trim() || t('notifications.newProductTitle'),
        })
      : isMessage
        ? localized.title || t('notifications.newMessageTitle')
        : isOrder
          ? localized.title || t('notifications.orderUpdateTitle')
          : isAnnouncement
            ? localized.title || t('notifications.announcementTitle')
            : t('notifications.newCouponTitle');
    const body = isProduct
      ? `${item.product_name} — ${t('notifications.newProductBody')}`
      : isMessage
        ? localized.body || t('notifications.newMessageBody')
        : isOrder
          ? localized.body || t('notifications.orderUpdateBody')
          : isAnnouncement
            ? localized.body || t('notifications.announcementBody')
            : t('notifications.newCouponBody', { code: item.coupon_code || '' });

    const canOpen =
      (isProduct && Boolean(item.product_id)) ||
      (isMessage && Boolean(item.shop_id)) ||
      (isOrder && Boolean(item.order_id)) ||
      isAnnouncement;

    const onPress = () => {
      if (isAnnouncement) {
        /** Already on the inbox — keep focus here. */
        return;
      }
      if (isProduct && item.product_id) {
        router.push(`/product/${item.product_id}` as Href);
        return;
      }
      if (isMessage && item.shop_id) {
        router.push(`/chat/${encodeURIComponent(item.shop_id)}` as Href);
        return;
      }
      if (isMessage) {
        router.push('/messages' as Href);
        return;
      }
      if (isOrder && item.order_id) {
        const shopId = String(item.shop_id || '').trim();
        if (shopId) {
          router.push({
            pathname: '/order/[id]',
            params: { id: String(item.order_id), shopId },
          } as Href);
        } else {
          router.push(`/order/${encodeURIComponent(item.order_id)}` as Href);
        }
      }
    };

    const iconName = isProduct
      ? 'local-mall'
      : isMessage
        ? 'chat'
        : isOrder
          ? 'local-shipping'
          : isAnnouncement
            ? 'campaign'
            : 'confirmation-number';

    return (
      <Pressable
        onPress={onPress}
        style={[styles.item, { backgroundColor: colors.card, borderColor: cardBorder }]}>
        <View style={[styles.iconWrap, { backgroundColor: colors.primaryMuted }]}>
          <MaterialIcons name={iconName} size={22} color={colors.primary} />
        </View>
        <View style={styles.itemBody}>
          <Text style={[styles.itemTitle, { color: colors.text, fontSize: fs(15), lineHeight: lh(15) }]}>
            {title}
          </Text>
          <Text style={[styles.itemText, { color: colors.textMuted, fontSize: fs(13) }]}>{body}</Text>
          {item.type === 'coupon' ? (
            <Text style={[styles.itemMeta, { color: colors.primary, fontSize: fs(12), lineHeight: lh(12) }]}>
              {t('notifications.couponAmount', {
                amount: formatPrice(Number(item.amount) || 0),
              })}
            </Text>
          ) : null}
          <Text style={[styles.itemTime, { color: colors.textMuted, fontSize: fs(11), lineHeight: lh(11) }]}>
            {getRelativeTime(item.date || item.create_date || '')}
          </Text>
        </View>
        {canOpen || isMessage ? (
          <MaterialIcons name="chevron-right" size={16} color={colors.textMuted} />
        ) : null}
      </Pressable>
    );
  };

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: colors.background }]}
      edges={liquid ? [] : ['top']}>
      <DetailHeaderBar title={t('notifications.title')} paddingHorizontal={16} />

      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        onRefresh={refresh}
        refreshing={isLoading}
        ListEmptyComponent={
          !isLoading ? (
            <Text style={[styles.empty, { color: colors.textMuted, fontSize: fs(14), lineHeight: lh(14) }]}>
              {error || t('notifications.empty')}
            </Text>
          ) : null
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
    flexGrow: 1,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderRadius: 14,
    marginBottom: 12,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBody: {
    flex: 1,
  },
  itemTitle: {
    fontWeight: '700',
  },
  itemText: {
    marginTop: 3,
  },
  itemMeta: {
    marginTop: 4,
    fontWeight: '600',
  },
  itemTime: {
    marginTop: 6,
  },
  empty: {
    textAlign: 'center',
    marginTop: 48,
  },
});
