import { API_PATHS } from '@/config/api';
import { apiClient } from '@/services/apiClient';
import { normalizeMobile } from '@/utils/format';

export const VIDEO_COIN_REWARDS = {
  view: 50,
  like: 20,
  comment: 30,
  share: 10,
} as const;

export const VIDEO_VIEW_MIN_SECONDS = 30;
export const COMMENT_MAX_LENGTH = 500;
export const REFERRAL_BASE_URL = 'https://www.yesitryme.com/?referrer_code=';
export const SHARED_VIDEO_BASE_URL = 'https://www.yesitryme.com/shared-video/';

export type VideoEngagementAction = 'view' | 'like' | 'comment' | 'share';

export interface ReferralNode {
  userId: string;
  firstName?: string;
  lastName?: string;
  mobile?: string;
  status?: string;
  imageUrl?: string | null;
  email?: string;
  referralCode?: string;
  activationDate?: string | null;
  createdAt?: string | null;
  level?: number;
  isDirect?: boolean;
  subReferrals?: ReferralNode[];
}

export interface FlattenedReferralNode extends ReferralNode {
  depth: number;
  isDirect: boolean;
  directSubCount: number;
  totalSubtreeCount: number;
}

export interface ReferralTreeData {
  userId: string;
  directReferrals: ReferralNode[];
  /**
   * Note: Backend `totalReferrals` counts all users in DB with a sponsorId.
   * Always compute actual subtree count from `directReferrals` + recursive `subReferrals`.
   */
  totalReferrals?: number;
}

export interface DownlineStatsResponse {
  success: boolean;
  totalUniqueBuyers: number;
  directBuyers: number;
  indirectBuyers: number;
  uniqueSuccessfulDownline: number;
  uniqueIndirectSuccessfulDownline?: number;
}

export interface MlmRequirement {
  required: number;
  current: number;
  achieved: boolean;
}

export interface TeamStructureData {
  mlmLevel: string;
  mlmLevelDate?: string | null;
  directActiveMembers: number;
  teamLeaders: number;
  assistantManagers: number;
  managers: number;
  zonalHeads: number;
  isActiveMember: boolean;
  requirements: {
    teamLeader: MlmRequirement;
    assistantManager: MlmRequirement;
    manager: MlmRequirement;
    zonalHead: MlmRequirement;
    nationalHead: MlmRequirement;
  };
}

export interface PerformerItem {
  userId: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  imageUrl?: string | null;
  status?: string;
  totalEarned: number;
  computedTotal?: number;
}

export interface EngagementVideo {
  _id: string;
  title: string;
  description?: string;
  videoUrl: string;
  durationSeconds?: number | null;
  isActive: boolean;
  createdAt: string;
}

export interface VideoMyEngagementsData {
  videoId: string;
  actions: VideoEngagementAction[];
}

export interface VideoStatsData {
  videoId: string;
  byAction: Record<VideoEngagementAction, number>;
}

export interface VideoComment {
  _id: string;
  userId: string;
  userName: string;
  userImageUrl?: string;
  text: string;
  createdAt: string;
}

export interface ShareTokenData {
  token: string | null;
  videoId?: string;
  mode?: string;
  shareCoinsEarned: number;
}

export interface ClaimVideoActionPayload {
  action: VideoEngagementAction;
  watchTimeSeconds?: number;
  commentText?: string;
  shareToken?: string;
}

export interface ClaimVideoActionResponse {
  success: boolean;
  message: string;
  coinsEarned: number;
  newBalance: number;
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  message?: string;
}

export async function getReferralTree(): Promise<ReferralTreeData> {
  const response = await apiClient.get<ApiEnvelope<ReferralTreeData>>(
    API_PATHS.packages.referralTree,
  );
  const raw = response.data?.data;
  return {
    userId: raw?.userId ?? '',
    directReferrals: Array.isArray(raw?.directReferrals)
      ? raw.directReferrals
      : [],
    totalReferrals: raw?.totalReferrals,
  };
}

export async function getDownlineStats(
  period: '1day' | '7days' | '15days' | 'month' | 'alltime' = 'alltime',
): Promise<DownlineStatsResponse> {
  const response = await apiClient.get<DownlineStatsResponse>(
    API_PATHS.auth.downlineStats7Days,
    { params: { period } },
  );
  return {
    success: Boolean(response.data?.success),
    totalUniqueBuyers: Number(response.data?.totalUniqueBuyers ?? 0),
    directBuyers: Number(response.data?.directBuyers ?? 0),
    indirectBuyers: Number(response.data?.indirectBuyers ?? 0),
    uniqueSuccessfulDownline: Number(
      response.data?.uniqueSuccessfulDownline ?? 0,
    ),
    uniqueIndirectSuccessfulDownline: Number(
      response.data?.uniqueIndirectSuccessfulDownline ?? 0,
    ),
  };
}

export async function getTeamStructure(): Promise<TeamStructureData> {
  const response = await apiClient.get<ApiEnvelope<TeamStructureData>>(
    API_PATHS.mlm.teamStructure,
  );
  return response.data.data;
}

export async function getTopPerformers(): Promise<PerformerItem[]> {
  const response = await apiClient.get<
    ApiEnvelope<{ topEarners?: PerformerItem[] }>
  >(API_PATHS.auth.topPerformers);
  const list = response.data?.data?.topEarners;
  return Array.isArray(list) ? list : [];
}

export async function getTopDownlinePerformers(): Promise<PerformerItem[]> {
  const response = await apiClient.get<ApiEnvelope<PerformerItem[]>>(
    API_PATHS.auth.topDownlinePerformers,
  );
  const list = response.data?.data;
  return Array.isArray(list) ? list : [];
}

export async function getVideoTasks(): Promise<EngagementVideo[]> {
  const response = await apiClient.get<ApiEnvelope<EngagementVideo[]>>(
    API_PATHS.videoTasks.list,
  );
  const list = response.data?.data;
  return Array.isArray(list) ? list : [];
}

export async function getVideoTaskById(
  videoId: string,
): Promise<EngagementVideo> {
  const response = await apiClient.get<ApiEnvelope<EngagementVideo>>(
    API_PATHS.videoTasks.byId(videoId),
  );
  return response.data.data;
}

export async function getMyVideoEngagements(
  videoId: string,
): Promise<VideoMyEngagementsData> {
  const response = await apiClient.get<ApiEnvelope<VideoMyEngagementsData>>(
    API_PATHS.videoTasks.myEngagements(videoId),
  );
  const raw = response.data?.data;
  return {
    videoId: raw?.videoId ?? videoId,
    actions: Array.isArray(raw?.actions) ? raw.actions : [],
  };
}

export async function getVideoStats(videoId: string): Promise<VideoStatsData> {
  const response = await apiClient.get<ApiEnvelope<VideoStatsData>>(
    API_PATHS.videoTasks.stats(videoId),
  );
  const byAction = response.data?.data?.byAction;
  return {
    videoId: response.data?.data?.videoId ?? videoId,
    byAction: {
      view: Number(byAction?.view ?? 0),
      like: Number(byAction?.like ?? 0),
      comment: Number(byAction?.comment ?? 0),
      share: Number(byAction?.share ?? 0),
    },
  };
}

export async function getVideoComments(
  videoId: string,
): Promise<VideoComment[]> {
  const response = await apiClient.get<ApiEnvelope<VideoComment[]>>(
    API_PATHS.videoTasks.comments(videoId),
  );
  const list = response.data?.data;
  return Array.isArray(list) ? list : [];
}

export async function createVideoShareToken(
  videoId: string,
): Promise<ShareTokenData> {
  const response = await apiClient.post<ApiEnvelope<ShareTokenData>>(
    API_PATHS.videoTasks.shareToken(videoId),
  );
  const raw = response.data?.data;
  return {
    token: raw?.token ?? null,
    videoId: raw?.videoId ?? videoId,
    mode: raw?.mode,
    shareCoinsEarned: Number(raw?.shareCoinsEarned ?? 0),
  };
}

export async function claimVideoAction(
  videoId: string,
  payload: ClaimVideoActionPayload,
): Promise<ClaimVideoActionResponse> {
  const response = await apiClient.post<ClaimVideoActionResponse>(
    API_PATHS.videoTasks.claim(videoId),
    payload,
  );
  return response.data;
}

export function countSubtreeNodes(
  nodes: readonly ReferralNode[] | undefined,
  seen = new Set<string>(),
): number {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return 0;
  }

  let count = 0;
  for (const node of nodes) {
    if (!node?.userId || seen.has(node.userId)) {
      continue;
    }
    seen.add(node.userId);
    count += 1;
    count += countSubtreeNodes(node.subReferrals, seen);
  }
  return count;
}

export function flattenReferralTree(
  directReferrals: readonly ReferralNode[] | undefined,
): FlattenedReferralNode[] {
  if (!Array.isArray(directReferrals) || directReferrals.length === 0) {
    return [];
  }

  const seen = new Set<string>();
  const flattened: FlattenedReferralNode[] = [];

  const visit = (nodes: readonly ReferralNode[], depth: number): void => {
    for (const node of nodes) {
      if (!node?.userId || seen.has(node.userId)) {
        continue;
      }
      seen.add(node.userId);
      const children = Array.isArray(node.subReferrals) ? node.subReferrals : [];
      const totalSubtreeCount = countSubtreeNodes(children, new Set([node.userId]));

      flattened.push({
        ...node,
        depth,
        isDirect: depth === 1,
        directSubCount: children.length,
        totalSubtreeCount,
      });

      if (children.length > 0) {
        visit(children, depth + 1);
      }
    }
  };

  visit(directReferrals, 1);
  return flattened;
}

export function isActiveStatus(status?: string | null): boolean {
  const normalized = (status ?? '').trim().toLowerCase();
  return normalized === 'active' || normalized === 'kyc_verified';
}

export function getMemberDisplayName(member: {
  name?: string;
  firstName?: string;
  lastName?: string;
  userId?: string;
}): string {
  const combined = `${member.firstName ?? ''} ${member.lastName ?? ''}`.trim();
  if (combined) return combined;
  if (member.name?.trim()) return member.name.trim();
  return member.userId ?? 'Member';
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'Y';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatMemberDate(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDuration(seconds?: number | null): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildWhatsAppLink(
  mobile?: string | null,
  message?: string,
): string | null {
  const digits = mobile ? normalizeMobile(mobile) : '';
  if (!/^\d{10}$/.test(digits)) {
    return null;
  }
  const base = `https://wa.me/91${digits}`;
  if (!message?.trim()) {
    return base;
  }
  return `${base}?text=${encodeURIComponent(message.trim())}`;
}

export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message.trim())}`;
}

export function formatStatusLabel(status?: string | null): string {
  switch ((status ?? '').trim().toLowerCase()) {
    case 'kyc_verified':
      return 'KYC Verified';
    case 'active':
      return 'Active';
    case 'blocked':
      return 'Blocked';
    case 'free':
    default:
      return 'Free';
  }
}

export function getReferralLink(
  referralLink?: string | null,
  referralCode?: string | null,
  userId?: string | null,
): string {
  const trimmedLink = referralLink?.trim();
  if (trimmedLink && /^https?:\/\//i.test(trimmedLink)) {
    return trimmedLink;
  }
  const code = referralCode?.trim() || userId?.trim() || '';
  return `${REFERRAL_BASE_URL}${encodeURIComponent(code)}`;
}
