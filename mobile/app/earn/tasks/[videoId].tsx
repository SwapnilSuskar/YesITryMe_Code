import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Linking,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {
  CheckCircle2,
  Clock,
  Coins,
  ExternalLink,
  Eye,
  Heart,
  Info,
  MessageSquare,
  Pause,
  Play,
  Send,
  Share2,
  Video,
} from 'lucide-react-native';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Screen,
  SectionHeader,
  SkeletonCard,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import {
  COMMENT_MAX_LENGTH,
  SHARED_VIDEO_BASE_URL,
  VIDEO_COIN_REWARDS,
  VIDEO_VIEW_MIN_SECONDS,
  claimVideoAction,
  createVideoShareToken,
  formatDuration,
  formatMemberDate,
  formatTimer,
  getInitials,
  getMyVideoEngagements,
  getVideoComments,
  getVideoStats,
  getVideoTaskById,
  type VideoEngagementAction,
} from '@/services/earnApi';
import { queryKeys } from '@/services/queries';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  shadows,
  spacing,
  typography,
} from '@/theme/tokens';
import { notifyError, notifySuccess, tapLight } from '@/utils/haptics';

interface FeedbackBanner {
  tone: 'success' | 'error' | 'info';
  text: string;
}

export default function VideoTaskDetailScreen(): React.ReactElement {
  const params = useLocalSearchParams<{ videoId?: string | string[] }>();
  const videoId = Array.isArray(params.videoId)
    ? params.videoId[0] ?? ''
    : params.videoId ?? '';

  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const queryClient = useQueryClient();

  const [watchSeconds, setWatchSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [localClaimed, setLocalClaimed] = useState<Set<VideoEngagementAction>>(
    () => new Set(),
  );

  // Ref guard prevents accidental double-submission before React re-renders
  const inFlightRef = useRef<Set<VideoEngagementAction>>(new Set());
  const timerAnchorRef = useRef<number | null>(null);
  const baseSecondsRef = useRef(0);

  const videoQuery = useQuery({
    queryKey: queryKeys.tasks.byId(videoId),
    queryFn: () => getVideoTaskById(videoId),
    enabled: isAuthenticated && Boolean(videoId),
    staleTime: 60_000,
  });

  const engagementsQuery = useQuery({
    queryKey: queryKeys.tasks.myEngagements(videoId),
    queryFn: () => getMyVideoEngagements(videoId),
    enabled: isAuthenticated && Boolean(videoId),
    staleTime: 15_000,
  });

  const statsQuery = useQuery({
    queryKey: queryKeys.tasks.stats(videoId),
    queryFn: () => getVideoStats(videoId),
    enabled: isAuthenticated && Boolean(videoId),
    staleTime: 15_000,
  });

  const commentsQuery = useQuery({
    queryKey: queryKeys.tasks.comments(videoId),
    queryFn: () => getVideoComments(videoId),
    enabled: isAuthenticated && Boolean(videoId),
    staleTime: 15_000,
  });

  // Track elapsed watch time smoothly using wall-clock anchor so time spent
  // in WebBrowser / external player counts accurately on return.
  useEffect(() => {
    if (!timerRunning) {
      timerAnchorRef.current = null;
      return;
    }

    timerAnchorRef.current = Date.now();
    baseSecondsRef.current = watchSeconds;

    const syncElapsed = (): void => {
      if (timerAnchorRef.current === null) return;
      const elapsed = Math.floor((Date.now() - timerAnchorRef.current) / 1000);
      const next = baseSecondsRef.current + Math.max(0, elapsed);
      setWatchSeconds(next);
    };

    const interval = setInterval(syncElapsed, 500);
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncElapsed();
      }
    });

    return () => {
      clearInterval(interval);
      appStateSub.remove();
    };
    // Only restart anchor when timerRunning toggles
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerRunning]);

  const claimedSet = useMemo(() => {
    const combined = new Set<VideoEngagementAction>(localClaimed);
    for (const action of engagementsQuery.data?.actions ?? []) {
      combined.add(action);
    }
    return combined;
  }, [engagementsQuery.data?.actions, localClaimed]);

  const refreshTaskData = async (): Promise<void> => {
    await Promise.allSettled([
      queryClient.invalidateQueries({
        queryKey: queryKeys.tasks.myEngagements(videoId),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.tasks.stats(videoId),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.tasks.comments(videoId),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.coins.balance,
      }),
    ]);
  };

  const claimMutation = useMutation({
    mutationFn: ({
      action,
      seconds,
      text,
    }: {
      action: VideoEngagementAction;
      seconds?: number;
      text?: string;
    }) =>
      claimVideoAction(videoId, {
        action,
        watchTimeSeconds: action === 'view' ? seconds : undefined,
        commentText: action === 'comment' ? text : undefined,
      }),
    retry: 0,
    onSuccess: async (data, variables) => {
      await notifySuccess();
      setLocalClaimed((prev) => {
        const next = new Set(prev);
        next.add(variables.action);
        return next;
      });
      if (variables.action === 'view') {
        setTimerRunning(false);
      }
      if (variables.action === 'comment') {
        setCommentText('');
        setCommentError(null);
      }
      setFeedback({
        tone: 'success',
        text: `Earned +${data.coinsEarned} coins! New coin balance: ${data.newBalance}.`,
      });
      await refreshTaskData();
    },
    onError: async (err, variables) => {
      await notifyError();
      const parsed = extractApiError(err);
      if (parsed.message.toLowerCase().includes('already claimed')) {
        setLocalClaimed((prev) => {
          const next = new Set(prev);
          next.add(variables.action);
          return next;
        });
      }
      setFeedback({ tone: 'error', text: parsed.message });
    },
    onSettled: (_data, _error, variables) => {
      inFlightRef.current.delete(variables.action);
    },
  });

  const shareMutation = useMutation({
    mutationFn: () => createVideoShareToken(videoId),
    retry: 0,
    onSuccess: async (data) => {
      await notifySuccess();
      setLocalClaimed((prev) => {
        const next = new Set(prev);
        next.add('share');
        return next;
      });
      setShareNote(null);

      const title = videoQuery.data?.title ?? 'Check out this video';
      const shareUrl = data.token
        ? `${SHARED_VIDEO_BASE_URL}${encodeURIComponent(data.token)}`
        : videoQuery.data?.videoUrl ?? '';

      if (data.shareCoinsEarned > 0) {
        setFeedback({
          tone: 'success',
          text: `Share link ready! Earned +${data.shareCoinsEarned} coins.`,
        });
      } else {
        setFeedback({
          tone: 'info',
          text: 'Share link ready. Opening share options…',
        });
      }

      if (shareUrl) {
        try {
          await Share.share({
            title,
            message: `${title}\n${shareUrl}`,
          });
        } catch {
          // User dismissed share sheet or unavailable
        }
      }

      await refreshTaskData();
    },
    onError: async (err) => {
      await notifyError();
      const parsed = extractApiError(err);
      if (parsed.status === 403) {
        setShareNote(
          parsed.message ||
            'Sharing is available for active or KYC-verified members and authorized accounts.',
        );
        setFeedback(null);
      } else {
        setFeedback({ tone: 'error', text: parsed.message });
      }
    },
    onSettled: () => {
      inFlightRef.current.delete('share');
    },
  });

  const handleOpenVideo = async (): Promise<void> => {
    const url = videoQuery.data?.videoUrl;
    if (!url) return;
    await tapLight();

    if (!claimedSet.has('view')) {
      setTimerRunning(true);
    }

    try {
      await WebBrowser.openBrowserAsync(url, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
      });
    } catch {
      try {
        await Linking.openURL(url);
      } catch {
        setFeedback({
          tone: 'error',
          text: 'Unable to open this video link on your device.',
        });
      }
    }
  };

  const handleToggleTimer = (): void => {
    if (claimedSet.has('view')) return;
    setTimerRunning((prev) => !prev);
  };

  const handleClaimAction = (action: 'view' | 'like'): void => {
    if (claimedSet.has(action) || inFlightRef.current.has(action)) return;
    if (action === 'view' && watchSeconds < VIDEO_VIEW_MIN_SECONDS) {
      return;
    }
    inFlightRef.current.add(action);
    setFeedback(null);
    claimMutation.mutate({
      action,
      seconds: action === 'view' ? watchSeconds : undefined,
    });
  };

  const handleSubmitComment = (): void => {
    if (claimedSet.has('comment') || inFlightRef.current.has('comment')) return;
    const trimmed = commentText.trim();
    if (trimmed.length < 1) {
      setCommentError('Please write a comment before submitting.');
      return;
    }
    if (trimmed.length > COMMENT_MAX_LENGTH) {
      setCommentError(`Comment must be ${COMMENT_MAX_LENGTH} characters or less.`);
      return;
    }
    setCommentError(null);
    setFeedback(null);
    inFlightRef.current.add('comment');
    claimMutation.mutate({ action: 'comment', text: trimmed });
  };

  const handleShareAction = (): void => {
    if (claimedSet.has('share') || inFlightRef.current.has('share')) return;
    setFeedback(null);
    setShareNote(null);
    inFlightRef.current.add('share');
    shareMutation.mutate();
  };

  const handleRefreshAll = (): void => {
    void Promise.allSettled([
      videoQuery.refetch(),
      engagementsQuery.refetch(),
      statsQuery.refetch(),
      commentsQuery.refetch(),
    ]);
  };

  const stackOptions = {
    title: videoQuery.data?.title
      ? videoQuery.data.title.slice(0, 26)
      : 'Video Task',
    headerBackTitle: 'Tasks',
    headerShadowVisible: false,
    headerStyle: { backgroundColor: colors.slate[50] },
    headerTintColor: colors.text.primary,
    headerTitleStyle: {
      fontFamily: fonts.semiBold,
      fontSize: 17,
      color: colors.text.primary,
    },
  };

  if (!isAuthenticated) {
    return (
      <Screen
        scroll
        edges={['bottom']}
        offline={isOffline}
        contentContainerStyle={styles.gateContainer}
      >
        <Stack.Screen options={stackOptions} />
        <AuthGateCard
          title="Sign in to view this task"
          description="Sign in to watch this video and claim engagement coins."
          icon={<Video size={24} color={colors.brand.solid} strokeWidth={2} />}
        />
      </Screen>
    );
  }

  const video = videoQuery.data;
  const stats = statsQuery.data?.byAction ?? {
    view: 0,
    like: 0,
    comment: 0,
    share: 0,
  };
  const comments = commentsQuery.data ?? [];

  const viewClaimed = claimedSet.has('view');
  const likeClaimed = claimedSet.has('like');
  const commentClaimed = claimedSet.has('comment');
  const shareClaimed = claimedSet.has('share');

  const viewUnlocked = watchSeconds >= VIDEO_VIEW_MIN_SECONDS;
  const remainingSeconds = Math.max(0, VIDEO_VIEW_MIN_SECONDS - watchSeconds);
  const timerProgress = Math.min(
    1,
    Math.max(0, watchSeconds / VIDEO_VIEW_MIN_SECONDS),
  );

  const pendingAction = claimMutation.isPending
    ? claimMutation.variables?.action
    : shareMutation.isPending
      ? 'share'
      : null;

  const isRefreshing =
    videoQuery.isRefetching ||
    engagementsQuery.isRefetching ||
    statsQuery.isRefetching ||
    commentsQuery.isRefetching;

  const durationLabel = formatDuration(video?.durationSeconds);

  return (
    <Screen
      scroll
      keyboardAvoiding
      edges={['bottom']}
      offline={isOffline}
      refreshing={isRefreshing}
      onRefresh={handleRefreshAll}
      contentContainerStyle={styles.container}
    >
      <Stack.Screen options={stackOptions} />

      {videoQuery.isLoading ? (
        <View style={styles.loadingWrap}>
          <SkeletonCard showAvatar={false} lines={4} />
          <SkeletonCard showAvatar={false} lines={3} />
        </View>
      ) : videoQuery.isError || !video ? (
        <ErrorState
          title="Could not load video task"
          message={
            videoQuery.isError
              ? extractApiError(videoQuery.error).message
              : 'This video task may no longer be active.'
          }
          onRetry={() => {
            void videoQuery.refetch();
          }}
        />
      ) : (
        <>
          <Card padded={false} style={styles.playerCard}>
            <Pressable
              onPress={() => {
                void handleOpenVideo();
              }}
              accessibilityRole="button"
              accessibilityLabel="Watch video"
              style={({ pressed }) => [
                styles.playerStage,
                pressed && styles.playerStagePressed,
              ]}
            >
              <View style={styles.playButtonBig}>
                <Play
                  size={28}
                  color={colors.white}
                  fill={colors.white}
                  strokeWidth={2}
                />
              </View>
              <Text style={styles.playerHint}>Tap to watch video</Text>

              {durationLabel ? (
                <View style={styles.durationBadge}>
                  <Clock size={12} color={colors.white} strokeWidth={2.2} />
                  <Text style={styles.durationText}>{durationLabel}</Text>
                </View>
              ) : null}
            </Pressable>

            <View style={styles.playerMeta}>
              <Text style={styles.videoTitle}>{video.title}</Text>
              {video.description?.trim() ? (
                <Text style={styles.videoDescription}>
                  {video.description.trim()}
                </Text>
              ) : null}

              <View style={styles.watchControlsRow}>
                <Button
                  title="Watch Video"
                  variant="primary"
                  style={styles.watchPrimaryBtn}
                  leftIcon={
                    <ExternalLink
                      size={17}
                      color={colors.white}
                      strokeWidth={2.2}
                    />
                  }
                  onPress={() => {
                    void handleOpenVideo();
                  }}
                />
                {!viewClaimed ? (
                  <Button
                    title={timerRunning ? 'Pause' : watchSeconds > 0 ? 'Resume' : 'Start Timer'}
                    variant="secondary"
                    leftIcon={
                      timerRunning ? (
                        <Pause size={16} color={colors.slate[700]} strokeWidth={2.2} />
                      ) : (
                        <Play size={16} color={colors.slate[700]} strokeWidth={2.2} />
                      )
                    }
                    onPress={handleToggleTimer}
                  />
                ) : null}
              </View>

              {!viewClaimed ? (
                <View style={styles.timerBox}>
                  <View style={styles.timerHeaderRow}>
                    <Text style={styles.timerLabel}>
                      {viewUnlocked
                        ? '30s watch requirement met!'
                        : timerRunning
                          ? 'Watch timer running…'
                          : 'Watch at least 30s to claim View coins'}
                    </Text>
                    <Text style={styles.timerValue}>
                      {formatTimer(Math.min(watchSeconds, VIDEO_VIEW_MIN_SECONDS))} /{' '}
                      {formatTimer(VIDEO_VIEW_MIN_SECONDS)}
                    </Text>
                  </View>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        viewUnlocked && styles.progressFillDone,
                        { width: `${Math.round(timerProgress * 100)}%` },
                      ]}
                    />
                  </View>
                </View>
              ) : null}
            </View>
          </Card>

          <View style={styles.statsRow}>
            <Card style={styles.statTile}>
              <Eye size={16} color={colors.info.solid} strokeWidth={2} />
              <Text style={styles.statValue}>{stats.view}</Text>
              <Text style={styles.statLabel}>Views</Text>
            </Card>
            <Card style={styles.statTile}>
              <Heart size={16} color={colors.danger.solid} strokeWidth={2} />
              <Text style={styles.statValue}>{stats.like}</Text>
              <Text style={styles.statLabel}>Likes</Text>
            </Card>
            <Card style={styles.statTile}>
              <MessageSquare
                size={16}
                color={colors.brand.solid}
                strokeWidth={2}
              />
              <Text style={styles.statValue}>{stats.comment}</Text>
              <Text style={styles.statLabel}>Comments</Text>
            </Card>
            <Card style={styles.statTile}>
              <Share2 size={16} color={colors.success.solid} strokeWidth={2} />
              <Text style={styles.statValue}>{stats.share}</Text>
              <Text style={styles.statLabel}>Shares</Text>
            </Card>
          </View>

          {feedback ? (
            <Card
              style={[
                styles.feedbackCard,
                feedback.tone === 'success'
                  ? styles.feedbackSuccess
                  : feedback.tone === 'error'
                    ? styles.feedbackError
                    : styles.feedbackInfo,
              ]}
            >
              <Coins
                size={18}
                color={
                  feedback.tone === 'success'
                    ? colors.success.solid
                    : feedback.tone === 'error'
                      ? colors.danger.solid
                      : colors.info.solid
                }
                strokeWidth={2.2}
              />
              <Text
                style={[
                  styles.feedbackText,
                  feedback.tone === 'success'
                    ? { color: colors.success.text }
                    : feedback.tone === 'error'
                      ? { color: colors.danger.text }
                      : { color: colors.info.text },
                ]}
              >
                {feedback.text}
              </Text>
            </Card>
          ) : null}

          <View style={styles.section}>
            <SectionHeader
              eyebrow="Task Actions"
              title="Claim your coins"
            />

            <Card style={styles.actionsCard}>
              <View style={styles.actionRow}>
                <View style={styles.actionIconWrap}>
                  <Eye size={18} color={colors.brand.solid} strokeWidth={2} />
                </View>
                <View style={styles.actionInfo}>
                  <Text style={styles.actionTitle}>
                    View Video (+{VIDEO_COIN_REWARDS.view} coins)
                  </Text>
                  <Text style={styles.actionDesc}>
                    {viewClaimed
                      ? 'Reward claimed for this video.'
                      : viewUnlocked
                        ? 'Ready to claim now.'
                        : `${remainingSeconds}s remaining on watch timer.`}
                  </Text>
                </View>
                {viewClaimed ? (
                  <Badge label="Claimed" tone="success" />
                ) : (
                  <Button
                    title={`+${VIDEO_COIN_REWARDS.view}`}
                    size="sm"
                    variant="primary"
                    loading={pendingAction === 'view'}
                    disabled={!viewUnlocked || pendingAction === 'view'}
                    onPress={() => handleClaimAction('view')}
                  />
                )}
              </View>

              <View style={styles.divider} />

              <View style={styles.actionRow}>
                <View style={styles.actionIconWrap}>
                  <Heart size={18} color={colors.danger.solid} strokeWidth={2} />
                </View>
                <View style={styles.actionInfo}>
                  <Text style={styles.actionTitle}>
                    Like (+{VIDEO_COIN_REWARDS.like} coins)
                  </Text>
                  <Text style={styles.actionDesc}>
                    {likeClaimed
                      ? 'Reward claimed for this video.'
                      : 'Show appreciation for this video.'}
                  </Text>
                </View>
                {likeClaimed ? (
                  <Badge label="Claimed" tone="success" />
                ) : (
                  <Button
                    title={`+${VIDEO_COIN_REWARDS.like}`}
                    size="sm"
                    variant="outline"
                    loading={pendingAction === 'like'}
                    disabled={pendingAction === 'like'}
                    onPress={() => handleClaimAction('like')}
                  />
                )}
              </View>

              <View style={styles.divider} />

              <View style={styles.shareBlock}>
                <View style={styles.actionRow}>
                  <View style={styles.actionIconWrap}>
                    <Share2
                      size={18}
                      color={colors.success.solid}
                      strokeWidth={2}
                    />
                  </View>
                  <View style={styles.actionInfo}>
                    <Text style={styles.actionTitle}>
                      Share (+{VIDEO_COIN_REWARDS.share} coins)
                    </Text>
                    <Text style={styles.actionDesc}>
                      {shareClaimed
                        ? 'Share link generated & reward claimed.'
                        : 'Generate a view-only link to share.'}
                    </Text>
                  </View>
                  {shareClaimed ? (
                    <Badge label="Claimed" tone="success" />
                  ) : (
                    <Button
                      title={`+${VIDEO_COIN_REWARDS.share}`}
                      size="sm"
                      variant="outline"
                      loading={pendingAction === 'share'}
                      disabled={pendingAction === 'share'}
                      onPress={handleShareAction}
                    />
                  )}
                </View>

                {shareNote ? (
                  <View style={styles.shareNotice}>
                    <Info size={15} color={colors.warning.text} strokeWidth={2} />
                    <Text style={styles.shareNoticeText}>{shareNote}</Text>
                  </View>
                ) : null}
              </View>
            </Card>

            <Card style={styles.commentCard}>
              <View style={styles.commentHeader}>
                <View style={styles.actionIconWrap}>
                  <MessageSquare
                    size={18}
                    color={colors.brand.solid}
                    strokeWidth={2}
                  />
                </View>
                <View style={styles.actionInfo}>
                  <Text style={styles.actionTitle}>
                    Comment (+{VIDEO_COIN_REWARDS.comment} coins)
                  </Text>
                  <Text style={styles.actionDesc}>
                    {commentClaimed
                      ? 'You have already claimed comment coins for this video.'
                      : 'Share a short thoughtful comment (1–500 characters).'}
                  </Text>
                </View>
                {commentClaimed ? <Badge label="Claimed" tone="success" /> : null}
              </View>

              {!commentClaimed ? (
                <View style={styles.commentForm}>
                  <Input
                    value={commentText}
                    onChangeText={(text) => {
                      setCommentText(text);
                      if (commentError) setCommentError(null);
                    }}
                    placeholder="Write your comment about this video…"
                    multiline
                    numberOfLines={3}
                    maxLength={COMMENT_MAX_LENGTH}
                    error={commentError ?? undefined}
                    helperText={`${commentText.length} / ${COMMENT_MAX_LENGTH}`}
                    style={styles.commentInput}
                  />
                  <Button
                    title={`Post Comment (+${VIDEO_COIN_REWARDS.comment})`}
                    variant="primary"
                    fullWidth
                    loading={pendingAction === 'comment'}
                    disabled={
                      pendingAction === 'comment' ||
                      commentText.trim().length === 0
                    }
                    leftIcon={
                      <Send size={16} color={colors.white} strokeWidth={2.2} />
                    }
                    onPress={handleSubmitComment}
                  />
                </View>
              ) : (
                <View style={styles.claimedNoteRow}>
                  <CheckCircle2
                    size={16}
                    color={colors.success.solid}
                    strokeWidth={2.2}
                  />
                  <Text style={styles.claimedNoteText}>
                    Comment submitted and coins credited.
                  </Text>
                </View>
              )}
            </Card>
          </View>

          <View style={styles.section}>
            <SectionHeader
              eyebrow="Community"
              title={`Latest Comments (${comments.length})`}
            />

            {commentsQuery.isLoading ? (
              <SkeletonCard lines={2} />
            ) : comments.length === 0 ? (
              <EmptyState
                icon={
                  <MessageSquare
                    size={22}
                    color={colors.slate[500]}
                    strokeWidth={1.8}
                  />
                }
                title="No comments yet"
                description="Be the first member to share your thoughts on this video."
                style={styles.emptyComments}
              />
            ) : (
              <View style={styles.commentsList}>
                {comments.map((comment) => {
                  const initials = getInitials(comment.userName || comment.userId);
                  return (
                    <Card key={comment._id} style={styles.commentItem}>
                      <View style={styles.commentAvatar}>
                        {comment.userImageUrl ? (
                          <Image
                            source={{ uri: comment.userImageUrl }}
                            style={styles.commentAvatarImg}
                            contentFit="cover"
                          />
                        ) : (
                          <Text style={styles.commentAvatarText}>
                            {initials}
                          </Text>
                        )}
                      </View>
                      <View style={styles.commentBody}>
                        <View style={styles.commentMetaRow}>
                          <Text style={styles.commentAuthor} numberOfLines={1}>
                            {comment.userName || comment.userId}
                          </Text>
                          <Text style={styles.commentDate}>
                            {formatMemberDate(comment.createdAt)}
                          </Text>
                        </View>
                        <Text style={styles.commentMessage}>
                          {comment.text}
                        </Text>
                      </View>
                    </Card>
                  );
                })}
              </View>
            )}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gateContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  container: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  loadingWrap: {
    gap: spacing.md,
  },
  playerCard: {
    overflow: 'hidden',
  },
  playerStage: {
    height: 196,
    backgroundColor: colors.slate[900],
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    position: 'relative',
  },
  playerStagePressed: {
    opacity: 0.92,
  },
  playButtonBig: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    backgroundColor: colors.brand.solid,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 3,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.32)',
  },
  playerHint: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.slate[300],
  },
  durationBadge: {
    position: 'absolute',
    bottom: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  durationText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  playerMeta: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  videoTitle: {
    ...typography.title,
    fontSize: 19,
    lineHeight: 25,
  },
  videoDescription: {
    ...typography.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text.secondary,
  },
  watchControlsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  watchPrimaryBtn: {
    flex: 1,
  },
  timerBox: {
    backgroundColor: colors.slate[50],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs + 2,
  },
  timerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  timerLabel: {
    ...typography.caption,
    color: colors.text.secondary,
    fontFamily: fonts.medium,
    flex: 1,
  },
  timerValue: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 7,
    borderRadius: radius.full,
    backgroundColor: colors.slate[200],
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.full,
    backgroundColor: colors.brand.solid,
  },
  progressFillDone: {
    backgroundColor: colors.success.solid,
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  statTile: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    gap: 3,
    ...shadows.subtle,
  },
  statValue: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text.muted,
  },
  feedbackCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
  },
  feedbackSuccess: {
    backgroundColor: colors.success.bg,
    borderColor: colors.success.border,
  },
  feedbackError: {
    backgroundColor: colors.danger.bg,
    borderColor: colors.danger.border,
  },
  feedbackInfo: {
    backgroundColor: colors.info.bg,
    borderColor: colors.info.border,
  },
  feedbackText: {
    ...typography.bodyMedium,
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  section: {
    gap: spacing.md,
  },
  actionsCard: {
    gap: 0,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  actionIconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.slate[50],
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionInfo: {
    flex: 1,
    gap: 2,
  },
  actionTitle: {
    ...typography.bodyMedium,
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 19,
  },
  actionDesc: {
    ...typography.caption,
    color: colors.text.muted,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: spacing.md,
  },
  shareBlock: {
    gap: spacing.sm,
  },
  shareNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.warning.bg,
    borderWidth: 1,
    borderColor: colors.warning.border,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
  },
  shareNoticeText: {
    ...typography.caption,
    color: colors.warning.text,
    flex: 1,
    lineHeight: 17,
  },
  commentCard: {
    gap: spacing.md,
  },
  commentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  commentForm: {
    gap: spacing.md,
  },
  commentInput: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  claimedNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    backgroundColor: colors.success.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.success.border,
    padding: spacing.sm + 2,
  },
  claimedNoteText: {
    ...typography.caption,
    color: colors.success.text,
    fontFamily: fonts.medium,
  },
  emptyComments: {
    paddingVertical: spacing.xl,
  },
  commentsList: {
    gap: spacing.sm + 2,
  },
  commentItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    padding: spacing.md,
    ...shadows.subtle,
  },
  commentAvatar: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  commentAvatarImg: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  commentAvatarText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brand.solid,
  },
  commentBody: {
    flex: 1,
    gap: 3,
  },
  commentMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  commentAuthor: {
    ...typography.bodyMedium,
    fontFamily: fonts.semiBold,
    fontSize: 13,
    lineHeight: 17,
    flexShrink: 1,
  },
  commentDate: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 15,
    color: colors.text.muted,
  },
  commentMessage: {
    ...typography.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text.secondary,
  },
});
