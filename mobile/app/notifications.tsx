import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import {
  ArrowLeft,
  Bell,
  CheckCheck,
  CheckCircle2,
  Coins,
  Trash2,
  Wallet,
} from 'lucide-react-native';

import {
  Button,
  EmptyState,
  ErrorState,
  Screen,
  SegmentedTabs,
  SkeletonList,
  type SegmentedTabOption,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import {
  deleteNotification,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
  type NotificationType,
} from '@/services/homeApi';
import { queryKeys } from '@/services/queries';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  shadows,
  spacing,
  touchTarget,
  typography,
} from '@/theme/tokens';
import { notifyError, notifySuccess, tapLight } from '@/utils/haptics';

type FilterMode = 'all' | 'unread';

const PAGE_SIZE = 20;

function formatRelativeTime(isoDate?: string): string {
  if (!isoDate) {
    return '';
  }
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const diffMs = Date.now() - date.getTime();
  if (diffMs < 0) {
    return 'Just now';
  }
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) {
    return 'Just now';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return `${diffHr}h ago`;
  }
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) {
    return `${diffDay}d ago`;
  }

  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

function getNotificationIcon(type: NotificationType): {
  icon: React.ReactNode;
  bg: string;
  border: string;
} {
  switch (type) {
    case 'activation':
      return {
        icon: <CheckCircle2 size={20} color={colors.success.solid} strokeWidth={2} />,
        bg: colors.success.bg,
        border: colors.success.border,
      };
    case 'commission':
      return {
        icon: <Coins size={20} color={colors.brand.solid} strokeWidth={2} />,
        bg: colors.brand.softBg,
        border: colors.brand.softBorder,
      };
    case 'payment':
      return {
        icon: <Wallet size={20} color={colors.info.solid} strokeWidth={2} />,
        bg: colors.info.bg,
        border: colors.info.border,
      };
    case 'system':
    default:
      return {
        icon: <Bell size={20} color={colors.slate[600]} strokeWidth={2} />,
        bg: colors.slate[100],
        border: colors.slate[200],
      };
  }
}

export default function NotificationsScreen(): React.ReactElement {
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);

  const [filter, setFilter] = useState<FilterMode>('all');
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const syncHeaderUnread = useCallback(
    (nextCount: number) => {
      const safeCount = Math.max(0, nextCount);
      setUnreadCount(safeCount);
      queryClient.setQueryData(queryKeys.notifications.unreadCount, safeCount);
    },
    [queryClient],
  );

  const fetchPage = useCallback(
    async (options: { skip: number; replace: boolean; isRefresh?: boolean }) => {
      if (!isAuthenticated) {
        setIsLoading(false);
        return;
      }

      if (options.isRefresh) {
        setIsRefreshing(true);
      } else if (options.replace) {
        setIsLoading(true);
      } else {
        setIsLoadingMore(true);
      }

      setErrorMessage(null);

      try {
        const result = await getNotifications(PAGE_SIZE, options.skip);
        setItems((prev) => {
          if (options.replace) {
            return result.notifications;
          }
          const existingIds = new Set(prev.map((n) => n._id));
          const merged = result.notifications.filter((n) => !existingIds.has(n._id));
          return [...prev, ...merged];
        });
        setHasMore(result.hasMore);
        syncHeaderUnread(result.unreadCount);
      } catch (err) {
        const apiError = extractApiError(err, 'Unable to load notifications.');
        setErrorMessage(apiError.message);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
        setIsLoadingMore(false);
      }
    },
    [isAuthenticated, syncHeaderUnread],
  );

  useEffect(() => {
    if (!isAuthenticated) {
      return undefined;
    }

    let cancelled = false;
    getNotifications(PAGE_SIZE, 0)
      .then((result) => {
        if (cancelled) {
          return;
        }
        setItems(result.notifications);
        setHasMore(result.hasMore);
        setErrorMessage(null);
        syncHeaderUnread(result.unreadCount);
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        const apiError = extractApiError(err, 'Unable to load notifications.');
        setErrorMessage(apiError.message);
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, syncHeaderUnread]);

  const markReadMutation = useMutation({
    mutationFn: markNotificationRead,
    onMutate: async (id: string) => {
      let decremented = false;
      setItems((prev) =>
        prev.map((entry) => {
          if (entry._id === id && !entry.isRead) {
            decremented = true;
            return { ...entry, isRead: true, readAt: new Date().toISOString() };
          }
          return entry;
        }),
      );
      if (decremented) {
        syncHeaderUnread(unreadCount - 1);
      }
      return { decremented };
    },
    onError: (err, id, context) => {
      if (context?.decremented) {
        setItems((prev) =>
          prev.map((entry) =>
            entry._id === id ? { ...entry, isRead: false, readAt: null } : entry,
          ),
        );
        syncHeaderUnread(unreadCount);
      }
      void notifyError();
      const apiError = extractApiError(err, 'Could not mark notification as read.');
      Alert.alert('Action failed', apiError.message);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.unreadCount,
      });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => {
      void notifySuccess();
      setItems((prev) =>
        prev.map((entry) =>
          entry.isRead ? entry : { ...entry, isRead: true, readAt: new Date().toISOString() },
        ),
      );
      syncHeaderUnread(0);
    },
    onError: (err) => {
      void notifyError();
      const apiError = extractApiError(err, 'Could not mark all notifications as read.');
      Alert.alert('Action failed', apiError.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteNotification,
    onMutate: (id: string) => {
      setDeletingId(id);
    },
    onSuccess: (_data, id) => {
      void notifySuccess();
      setItems((prev) => {
        const target = prev.find((n) => n._id === id);
        if (target && !target.isRead) {
          syncHeaderUnread(unreadCount - 1);
        }
        return prev.filter((n) => n._id !== id);
      });
    },
    onError: (err) => {
      void notifyError();
      const apiError = extractApiError(err, 'Could not delete notification.');
      Alert.alert('Delete failed', apiError.message);
    },
    onSettled: () => {
      setDeletingId(null);
    },
  });

  const handleBack = (): void => {
    void tapLight();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const handleRowPress = (item: NotificationItem): void => {
    void tapLight();
    if (!item.isRead && !markReadMutation.isPending) {
      markReadMutation.mutate(item._id);
    }
  };

  const handleDeletePress = (item: NotificationItem): void => {
    void tapLight();
    if (Platform.OS === 'web') {
      const confirmed =
        typeof window !== 'undefined' && typeof window.confirm === 'function'
          ? window.confirm('This notification will be permanently removed.')
          : true;
      if (confirmed) {
        deleteMutation.mutate(item._id);
      }
      return;
    }

    Alert.alert(
      'Delete notification?',
      'This notification will be permanently removed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteMutation.mutate(item._id),
        },
      ],
    );
  };

  const handleMarkAllRead = (): void => {
    if (unreadCount <= 0 || markAllMutation.isPending) {
      return;
    }
    void tapLight();
    markAllMutation.mutate();
  };

  const handleRefresh = (): void => {
    void fetchPage({ skip: 0, replace: true, isRefresh: true });
  };

  const handleLoadMore = (): void => {
    if (isLoadingMore || !hasMore) {
      return;
    }
    void tapLight();
    void fetchPage({ skip: items.length, replace: false });
  };

  const filteredItems = useMemo(() => {
    if (filter === 'unread') {
      return items.filter((entry) => !entry.isRead);
    }
    return items;
  }, [filter, items]);

  const tabOptions: readonly SegmentedTabOption<FilterMode>[] = useMemo(
    () => [
      { value: 'all', label: 'All' },
      {
        value: 'unread',
        label: 'Unread',
        badge: unreadCount > 0 ? unreadCount : undefined,
      },
    ],
    [unreadCount],
  );

  const renderItem = ({ item }: { item: NotificationItem }): React.ReactElement => {
    const iconMeta = getNotificationIcon(item.type);
    const isDeleting = deletingId === item._id;

    return (
      <View style={[styles.row, !item.isRead && styles.rowUnread]}>
        {!item.isRead ? <View style={styles.unreadAccentBar} /> : null}

        <Pressable
          onPress={() => handleRowPress(item)}
          accessibilityRole="button"
          accessibilityLabel={`${item.isRead ? '' : 'Unread. '}${item.title}. ${item.message}`}
          style={({ pressed }) => [
            styles.rowMainPressable,
            pressed && styles.rowPressed,
          ]}
        >
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: iconMeta.bg, borderColor: iconMeta.border },
            ]}
          >
            {iconMeta.icon}
          </View>

          <View style={styles.rowBody}>
            <View style={styles.rowTopLine}>
              <Text
                numberOfLines={2}
                style={[
                  styles.rowTitle,
                  !item.isRead && styles.rowTitleUnread,
                ]}
              >
                {item.title}
              </Text>
              {!item.isRead ? (
                <View style={styles.unreadDot} accessibilityLabel="Unread" />
              ) : null}
            </View>

            <Text style={styles.rowMessage}>{item.message}</Text>

            <View style={styles.rowMetaLine}>
              <Text style={styles.rowTime}>
                {formatRelativeTime(item.createdAt)}
              </Text>
              <Text style={styles.rowTypeBadge}>
                {item.type.charAt(0).toUpperCase() + item.type.slice(1)}
              </Text>
            </View>
          </View>
        </Pressable>

        <Pressable
          onPress={() => handleDeletePress(item)}
          disabled={isDeleting}
          accessibilityRole="button"
          accessibilityLabel={`Delete notification ${item.title}`}
          hitSlop={4}
          style={({ pressed }) => [
            styles.deleteButton,
            pressed && styles.deleteButtonPressed,
          ]}
        >
          {isDeleting ? (
            <ActivityIndicator size="small" color={colors.slate[500]} />
          ) : (
            <Trash2 size={18} color={colors.slate[500]} strokeWidth={1.9} />
          )}
        </Pressable>
      </View>
    );
  };

  return (
    <Screen edges={['top', 'bottom']} offline={isOffline}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.header}>
        <Pressable
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.iconPressed,
          ]}
        >
          <ArrowLeft size={22} color={colors.slate[800]} strokeWidth={2.2} />
        </Pressable>

        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Notifications
          </Text>
          {isAuthenticated && unreadCount > 0 ? (
            <View style={styles.headerBadge}>
              <Text style={styles.headerBadgeText}>
                {unreadCount > 99 ? '99+' : unreadCount}
              </Text>
            </View>
          ) : null}
        </View>

        {isAuthenticated && unreadCount > 0 ? (
          <Pressable
            onPress={handleMarkAllRead}
            disabled={markAllMutation.isPending}
            accessibilityRole="button"
            accessibilityLabel="Mark all notifications as read"
            style={({ pressed }) => [
              styles.markAllButton,
              pressed && styles.iconPressed,
              markAllMutation.isPending && styles.disabledOpacity,
            ]}
          >
            {markAllMutation.isPending ? (
              <ActivityIndicator size="small" color={colors.brand.solid} />
            ) : (
              <>
                <CheckCheck
                  size={16}
                  color={colors.brand.solid}
                  strokeWidth={2.2}
                />
                <Text style={styles.markAllText}>Mark all</Text>
              </>
            )}
          </Pressable>
        ) : (
          <View style={styles.headerRightSpacer} />
        )}
      </View>

      {!isAuthenticated ? (
        <EmptyState
          icon={<Bell size={28} color={colors.brand.solid} strokeWidth={1.8} />}
          title="Sign in to view notifications"
          description="Keep track of account updates, order status, and wallet activity after signing in."
          actionLabel="Sign In"
          onAction={() => router.push('/(auth)/login')}
        />
      ) : (
        <>
          <View style={styles.filterWrap}>
            <SegmentedTabs
              options={tabOptions}
              value={filter}
              onChange={(next) => {
                void tapLight();
                setFilter(next);
              }}
              size="sm"
            />
          </View>

          {isLoading ? (
            <View style={styles.loadingWrap}>
              <SkeletonList count={5} lines={2} showAvatar showHeaderBadge={false} />
            </View>
          ) : errorMessage && items.length === 0 ? (
            <ErrorState
              title="Couldn't load notifications"
              message={errorMessage}
              onRetry={() => void fetchPage({ skip: 0, replace: true })}
            />
          ) : (
            <FlatList
              data={filteredItems}
              keyExtractor={(item) => item._id}
              renderItem={renderItem}
              contentContainerStyle={[
                styles.listContent,
                filteredItems.length === 0 && styles.emptyListContent,
              ]}
              refreshControl={
                <RefreshControl
                  refreshing={isRefreshing}
                  onRefresh={handleRefresh}
                  colors={[colors.brand.solid]}
                  tintColor={colors.brand.solid}
                />
              }
              ListEmptyComponent={
                <EmptyState
                  icon={
                    <Bell size={28} color={colors.slate[500]} strokeWidth={1.8} />
                  }
                  title={
                    filter === 'unread'
                      ? "You're all caught up"
                      : 'No notifications yet'
                  }
                  description={
                    filter === 'unread'
                      ? 'You have no unread notifications right now.'
                      : 'Updates about your account, orders, and wallet will appear here.'
                  }
                  actionLabel={filter === 'unread' ? 'View All' : undefined}
                  onAction={
                    filter === 'unread' ? () => setFilter('all') : undefined
                  }
                />
              }
              ListFooterComponent={
                hasMore && filter === 'all' ? (
                  <View style={styles.footerWrap}>
                    <Button
                      title="Load more"
                      variant="outline"
                      size="sm"
                      loading={isLoadingMore}
                      onPress={handleLoadMore}
                    />
                  </View>
                ) : errorMessage && items.length > 0 ? (
                  <View style={styles.footerWrap}>
                    <Text style={styles.inlineErrorText}>{errorMessage}</Text>
                    <Button
                      title="Retry"
                      variant="ghost"
                      size="sm"
                      onPress={() => void fetchPage({ skip: items.length, replace: false })}
                    />
                  </View>
                ) : undefined
              }
            />
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.slate[200],
    paddingHorizontal: spacing.sm,
    minHeight: 56,
    gap: spacing.xs,
  },
  backButton: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPressed: {
    backgroundColor: colors.slate[100],
  },
  headerTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.text.primary,
  },
  headerBadge: {
    backgroundColor: colors.brand.softBg,
    borderColor: colors.brand.softBorder,
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  headerBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.brand.softText,
    fontVariant: ['tabular-nums'],
  },
  markAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: touchTarget,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radius.md,
  },
  markAllText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.brand.solid,
  },
  headerRightSpacer: {
    width: touchTarget,
  },
  disabledOpacity: {
    opacity: 0.6,
  },
  filterWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    backgroundColor: colors.slate[50],
  },
  loadingWrap: {
    padding: spacing.lg,
  },
  listContent: {
    padding: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.sm + 2,
    paddingBottom: spacing.xxxl,
  },
  emptyListContent: {
    flexGrow: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md + 2,
    gap: spacing.md,
    position: 'relative',
    overflow: 'hidden',
    ...shadows.subtle,
  },
  rowMainPressable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  rowUnread: {
    backgroundColor: '#FFFCFA',
    borderColor: colors.brand.softBorder,
  },
  rowPressed: {
    backgroundColor: colors.slate[50],
  },
  unreadAccentBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3.5,
    backgroundColor: colors.brand.accent,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  rowBody: {
    flex: 1,
    gap: spacing.xs,
  },
  rowTopLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  rowTitle: {
    ...typography.bodyMedium,
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text.primary,
  },
  rowTitleUnread: {
    fontFamily: fonts.semiBold,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.brand.accent,
    marginTop: 6,
  },
  rowMessage: {
    ...typography.caption,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text.secondary,
  },
  rowMetaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xxs,
  },
  rowTime: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text.muted,
  },
  rowTypeBadge: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.slate[600],
    backgroundColor: colors.slate[100],
    borderRadius: radius.xs,
    paddingHorizontal: spacing.xs + 2,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  deleteButton: {
    width: touchTarget,
    height: touchTarget,
    marginRight: -spacing.sm,
    marginTop: -spacing.xs,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteButtonPressed: {
    backgroundColor: colors.danger.bg,
  },
  footerWrap: {
    paddingTop: spacing.md,
    alignItems: 'center',
    gap: spacing.sm,
  },
  inlineErrorText: {
    ...typography.caption,
    color: colors.danger.text,
    textAlign: 'center',
  },
});
