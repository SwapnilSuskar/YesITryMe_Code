import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Stack } from 'expo-router';
import {
  Calendar,
  Check,
  Copy,
  Info,
  PackageCheck,
} from 'lucide-react-native';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  SegmentedTabs,
} from '@/components/ui';
import {
  getStandardPackagePurchases,
  getSuperPackagePurchases,
  unifyExistingPurchases,
  type UnifiedPurchase,
} from '@/services/accountApi';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  spacing,
  statusTone,
  typography,
} from '@/theme/tokens';
import { notifySuccess } from '@/utils/haptics';

type FilterTab = 'all' | 'standard' | 'super';

function formatDate(value?: string): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatStatusLabel(status?: string): string {
  if (!status) return 'Unknown';
  return status
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export default function ExistingPurchasesScreen(): React.ReactElement {
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);

  const [tab, setTab] = useState<FilterTab>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const standardQuery = useQuery({
    queryKey: queryKeys.team.packagePurchases,
    queryFn: () => getStandardPackagePurchases(1, 20),
    enabled: Boolean(isAuthenticated && user),
    staleTime: 60_000,
  });

  const superQuery = useQuery({
    queryKey: queryKeys.team.superPackagePurchases,
    queryFn: getSuperPackagePurchases,
    enabled: Boolean(isAuthenticated && user),
    staleTime: 60_000,
  });

  const isLoading = standardQuery.isLoading || superQuery.isLoading;
  const bothFailed = standardQuery.isError && superQuery.isError;
  const isRefetching = standardQuery.isRefetching || superQuery.isRefetching;

  const standardCount = standardQuery.data?.length ?? 0;
  const superCount = superQuery.data?.length ?? 0;

  const allPurchases: UnifiedPurchase[] = useMemo(
    () =>
      unifyExistingPurchases(
        standardQuery.data ?? [],
        superQuery.data ?? [],
      ),
    [standardQuery.data, superQuery.data],
  );

  const filteredPurchases = useMemo(() => {
    if (tab === 'standard') {
      return allPurchases.filter((item) => item.kind === 'standard');
    }
    if (tab === 'super') {
      return allPurchases.filter((item) => item.kind === 'super');
    }
    return allPurchases;
  }, [allPurchases, tab]);

  const handleRefresh = (): void => {
    if (!isAuthenticated || !user) return;
    void Promise.all([standardQuery.refetch(), superQuery.refetch()]);
  };

  const handleCopyId = async (purchaseId: string): Promise<void> => {
    try {
      await Clipboard.setStringAsync(purchaseId);
      void notifySuccess();
      setCopiedId(purchaseId);
      setTimeout(() => {
        setCopiedId((current) => (current === purchaseId ? null : current));
      }, 1800);
    } catch {
      // Ignore clipboard access denial on restricted web contexts
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Existing Purchases',
          headerStyle: { backgroundColor: colors.white },
          headerTitleStyle: {
            fontFamily: fonts.semiBold,
            fontSize: 18,
            color: colors.text.primary,
          },
          headerShadowVisible: false,
          headerTintColor: colors.slate[900],
        }}
      />

      <Screen
        scroll
        edges={['bottom']}
        offline={isOffline}
        refreshing={isRefetching}
        onRefresh={handleRefresh}
        contentContainerStyle={styles.container}
      >
        {!isAuthenticated || !user ? (
          <AuthGateCard
            title="Sign in to view existing purchases"
            description="View a read-only history of your previously purchased packages once signed in."
          />
        ) : (
          <>
            <Card variant="inset" style={styles.infoNote}>
              <Info size={17} color={colors.slate[600]} strokeWidth={2} />
              <Text style={styles.infoNoteText}>
                Read-only record of existing standard and super package
                purchases linked to your account.
              </Text>
            </Card>

            <SegmentedTabs<FilterTab>
              value={tab}
              onChange={setTab}
              options={[
                { value: 'all', label: 'All', badge: standardCount + superCount },
                { value: 'standard', label: 'Standard', badge: standardCount },
                { value: 'super', label: 'Super', badge: superCount },
              ]}
            />

            {standardQuery.isError && !bothFailed ? (
              <Text style={styles.partialWarning}>
                Could not load standard package records right now. Pull to
                refresh.
              </Text>
            ) : null}
            {superQuery.isError && !bothFailed ? (
              <Text style={styles.partialWarning}>
                Could not load super package records right now. Pull to refresh.
              </Text>
            ) : null}

            {isLoading ? (
              <LoadingState message="Loading existing purchases..." />
            ) : bothFailed ? (
              <ErrorState
                title="Couldn't load purchases"
                message={extractApiError(standardQuery.error).message}
                onRetry={handleRefresh}
              />
            ) : filteredPurchases.length === 0 ? (
              <EmptyState
                icon={
                  <PackageCheck
                    size={28}
                    color={colors.slate[500]}
                    strokeWidth={1.8}
                  />
                }
                title="No existing purchases found."
                description={
                  tab === 'all'
                    ? 'Any standard or super package records linked to your account will appear here.'
                    : tab === 'standard'
                      ? 'No standard package records are linked to your account.'
                      : 'No super package records are linked to your account.'
                }
              />
            ) : (
              <View style={styles.list}>
                {filteredPurchases.map((item) => {
                  const isCopied = copiedId === item.purchaseId;
                  return (
                    <Card key={item.id} style={styles.purchaseCard}>
                      <View style={styles.cardTopRow}>
                        <View style={styles.nameWrap}>
                          <Text style={styles.packageName}>{item.name}</Text>
                          <View style={styles.badgesRow}>
                            <Badge
                              label={
                                item.kind === 'super' ? 'Super' : 'Standard'
                              }
                              tone={item.kind === 'super' ? 'accent' : 'info'}
                            />
                            <Badge
                              label={formatStatusLabel(item.status)}
                              tone={statusTone(item.status)}
                            />
                            {item.paymentStatus ? (
                              <Badge
                                label={formatStatusLabel(item.paymentStatus)}
                                tone={statusTone(item.paymentStatus)}
                              />
                            ) : null}
                          </View>
                        </View>
                      </View>

                      <View style={styles.cardDivider} />

                      <View style={styles.metaRow}>
                        <View style={styles.metaItem}>
                          <Calendar
                            size={14}
                            color={colors.slate[500]}
                            strokeWidth={2}
                          />
                          <Text style={styles.metaLabel}>Purchased:</Text>
                          <Text style={styles.metaValue}>
                            {formatDate(item.purchaseDate)}
                          </Text>
                        </View>

                        {item.expiresAt ? (
                          <View style={styles.metaItem}>
                            <Text style={styles.metaLabel}>Expires:</Text>
                            <Text style={styles.metaValue}>
                              {formatDate(item.expiresAt)}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <Pressable
                        onPress={() => {
                          void handleCopyId(item.purchaseId);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Copy purchase ID ${item.purchaseId}`}
                        style={({ pressed }) => [
                          styles.idRow,
                          pressed && styles.idRowPressed,
                        ]}
                      >
                        <Text style={styles.idLabel}>Purchase ID</Text>
                        <View style={styles.idValueWrap}>
                          <Text style={styles.idValue} numberOfLines={1}>
                            {item.purchaseId}
                          </Text>
                          {isCopied ? (
                            <Check
                              size={14}
                              color={colors.success.solid}
                              strokeWidth={2.4}
                            />
                          ) : (
                            <Copy
                              size={14}
                              color={colors.slate[500]}
                              strokeWidth={2}
                            />
                          )}
                        </View>
                      </Pressable>
                    </Card>
                  );
                })}
              </View>
            )}
          </>
        )}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xxxl,
    flexGrow: 1,
  },
  infoNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
  },
  infoNoteText: {
    ...typography.caption,
    color: colors.text.secondary,
    flex: 1,
    lineHeight: 18,
  },
  partialWarning: {
    ...typography.caption,
    color: colors.warning.text,
    backgroundColor: colors.warning.bg,
    borderWidth: 1,
    borderColor: colors.warning.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  list: {
    gap: spacing.md,
  },
  purchaseCard: {
    gap: spacing.md,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  nameWrap: {
    flex: 1,
    gap: spacing.sm,
  },
  packageName: {
    ...typography.subheading,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  cardDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.slate[200],
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.lg,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaLabel: {
    ...typography.caption,
    color: colors.text.muted,
  },
  metaValue: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  idRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    backgroundColor: colors.slate[50],
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.slate[200],
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  idRowPressed: {
    backgroundColor: colors.slate[100],
  },
  idLabel: {
    ...typography.caption,
    color: colors.text.muted,
  },
  idValueWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 1,
  },
  idValue: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.slate[700],
    fontVariant: ['tabular-nums'],
  },
});
