import { isAxiosError } from 'axios';
import { API_PATHS } from '@/config/api';
import { apiClient, SKIP_AUTH_REDIRECT_HEADER } from '@/services/apiClient';
import {
  appendImageToFormData,
  type CompressedImage,
} from '@/utils/imageUpload';

export interface ProfilePhotoResponse {
  success: boolean;
  imageUrl: string;
  message?: string;
}

export type KycStatus = 'pending' | 'approved' | 'rejected';

export interface KycRecord {
  _id?: string;
  userId: string;
  name: string;
  accountNo: string;
  ifsc: string;
  branch: string;
  aadhaarUrl?: string;
  panUrl?: string;
  kycDocUrl?: string;
  status: KycStatus;
  adminNotes?: string;
  submittedAt?: string;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface SubmitKycInput {
  name: string;
  accountNo: string;
  ifsc: string;
  branch: string;
  aadhaar: CompressedImage;
  pan: CompressedImage;
  kycDoc: CompressedImage;
}

export interface KycApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export const BLOOD_RELATIONS = [
  'Father',
  'Mother',
  'Son',
  'Daughter',
  'Brother',
  'Sister',
  'Husband',
  'Wife',
  'Grandfather',
  'Grandmother',
  'Uncle',
  'Aunt',
  'Cousin',
] as const;

export type BloodRelation = (typeof BLOOD_RELATIONS)[number];

export interface NomineeRecord {
  _id?: string;
  userId: string;
  name: string;
  bloodRelation: BloodRelation;
  mobile: string;
  address: string;
  isActive?: boolean;
  addedDate?: string;
  updatedDate?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SaveNomineeInput {
  name: string;
  bloodRelation: BloodRelation;
  mobile: string;
  address: string;
}

export interface StandardPurchaseRecord {
  _id?: string;
  purchaseId?: string;
  packageName?: string;
  status?: string;
  paymentStatus?: string;
  purchaseDate?: string;
  createdAt?: string;
}

export interface SuperPackagePurchaseRecord {
  _id?: string;
  purchaseId?: string;
  superPackageName?: string;
  status?: string;
  paymentStatus?: string;
  purchaseDate?: string;
  expiresAt?: string;
  createdAt?: string;
}

export interface UnifiedPurchase {
  id: string;
  purchaseId: string;
  name: string;
  kind: 'standard' | 'super';
  status: string;
  paymentStatus?: string;
  purchaseDate?: string;
  expiresAt?: string;
}

export interface ContactPayload {
  name: string;
  email: string;
  message: string;
}

export interface ContactResponse {
  message: string;
}

export function maskAccountNumber(accountNo?: string | null): string {
  if (!accountNo) {
    return '—';
  }
  const cleaned = accountNo.replace(/\s+/g, '');
  if (cleaned.length <= 4) {
    return '••••';
  }
  const tail = cleaned.slice(-4);
  return `•••• •••• ${tail}`;
}

export async function uploadProfilePhoto(
  file: CompressedImage,
): Promise<ProfilePhotoResponse> {
  const formData = new FormData();
  await appendImageToFormData(formData, 'photo', file);

  const { data } = await apiClient.post<ProfilePhotoResponse>(
    API_PATHS.auth.profilePhoto,
    formData,
    { timeout: 45000 },
  );
  return data;
}

export async function getKycStatus(): Promise<KycRecord | null> {
  try {
    const { data } = await apiClient.get<KycApiResponse<KycRecord>>(
      API_PATHS.kyc.status,
    );
    return data?.success && data.data ? data.data : null;
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) {
      return null;
    }
    throw error;
  }
}

export async function submitKyc(
  input: SubmitKycInput,
): Promise<KycApiResponse<KycRecord>> {
  const formData = new FormData();
  formData.append('name', input.name.trim());
  formData.append('accountNo', input.accountNo.trim());
  formData.append('ifsc', input.ifsc.trim().toUpperCase());
  formData.append('branch', input.branch.trim());

  await appendImageToFormData(formData, 'aadhaar', input.aadhaar);
  await appendImageToFormData(formData, 'pan', input.pan);
  await appendImageToFormData(formData, 'kycDoc', input.kycDoc);

  const { data } = await apiClient.post<KycApiResponse<KycRecord>>(
    API_PATHS.kyc.submit,
    formData,
    { timeout: 60000 },
  );
  return data;
}

export async function getNominee(userId: string): Promise<NomineeRecord | null> {
  try {
    const { data } = await apiClient.get<{
      success: boolean;
      data?: NomineeRecord | null;
      message?: string;
    }>(API_PATHS.nominee.byUser(userId));
    return data?.success ? (data.data ?? null) : null;
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) {
      return null;
    }
    throw error;
  }
}

export async function saveNominee(
  userId: string,
  payload: SaveNomineeInput,
): Promise<NomineeRecord | null> {
  const { data } = await apiClient.post<{
    success: boolean;
    data?: NomineeRecord | null;
    message?: string;
  }>(API_PATHS.nominee.byUser(userId), {
    name: payload.name.trim(),
    bloodRelation: payload.bloodRelation,
    mobile: payload.mobile.trim(),
    address: payload.address.trim(),
  });
  return data?.data ?? null;
}

export async function deleteNominee(userId: string): Promise<void> {
  await apiClient.delete(API_PATHS.nominee.byUser(userId));
}

export async function getStandardPackagePurchases(
  page = 1,
  limit = 20,
): Promise<StandardPurchaseRecord[]> {
  const { data } = await apiClient.get<{
    success: boolean;
    data?: {
      purchases?: StandardPurchaseRecord[];
    };
  }>(API_PATHS.packages.purchases, {
    params: { page, limit },
  });
  return Array.isArray(data?.data?.purchases) ? data.data.purchases : [];
}

export async function getSuperPackagePurchases(): Promise<
  SuperPackagePurchaseRecord[]
> {
  const { data } = await apiClient.get<{
    success: boolean;
    data?: {
      purchases?: SuperPackagePurchaseRecord[];
    };
  }>(API_PATHS.superPackages.purchases);
  return Array.isArray(data?.data?.purchases) ? data.data.purchases : [];
}

export function unifyExistingPurchases(
  standardPurchases: StandardPurchaseRecord[],
  superPurchases: SuperPackagePurchaseRecord[],
): UnifiedPurchase[] {
  const standardItems: UnifiedPurchase[] = standardPurchases.map((item, idx) => ({
    id: item._id || item.purchaseId || `std-${idx}`,
    purchaseId: item.purchaseId || item._id || `STD-${idx + 1}`,
    name: item.packageName?.trim() || 'Standard Package',
    kind: 'standard',
    status: item.status || 'active',
    paymentStatus: item.paymentStatus,
    purchaseDate: item.purchaseDate || item.createdAt,
  }));

  const superItems: UnifiedPurchase[] = superPurchases.map((item, idx) => ({
    id: item._id || item.purchaseId || `sup-${idx}`,
    purchaseId: item.purchaseId || item._id || `SUP-${idx + 1}`,
    name: item.superPackageName?.trim() || 'Super Package',
    kind: 'super',
    status: item.status || 'active',
    paymentStatus: item.paymentStatus,
    purchaseDate: item.purchaseDate || item.createdAt,
    expiresAt: item.expiresAt,
  }));

  return [...standardItems, ...superItems].sort((a, b) => {
    const aTime = a.purchaseDate ? new Date(a.purchaseDate).getTime() : 0;
    const bTime = b.purchaseDate ? new Date(b.purchaseDate).getTime() : 0;
    return bTime - aTime;
  });
}

export async function sendContactMessage(
  payload: ContactPayload,
): Promise<ContactResponse> {
  const { data } = await apiClient.post<ContactResponse>(
    API_PATHS.contact.send,
    {
      name: payload.name.trim(),
      email: payload.email.trim(),
      message: payload.message.trim(),
    },
    {
      headers: {
        [SKIP_AUTH_REDIRECT_HEADER]: 'true',
      },
    },
  );
  return data;
}
