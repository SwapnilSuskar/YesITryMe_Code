export type UserStatus = 'free' | 'active' | 'kyc_verified' | 'blocked';

export type UserRole = 'user' | 'admin';

export type MlmLevel =
  | 'Free'
  | 'Active Member'
  | 'Team Leader'
  | 'Assistant Manager'
  | 'Manager'
  | 'Zonal Head'
  | 'National Head Promoter';

export interface AuthUser {
  _id?: string;
  userId: string;
  referralCode: string;
  referralLink: string;
  sponsorId: string;
  sponsorName: string;
  sponsorMobile?: string;
  firstName: string;
  lastName: string;
  imageUrl?: string;
  status: UserStatus;
  mobile: string;
  address: string;
  state: string;
  city: string;
  email: string;
  agreeToTerms: boolean;
  isActive: boolean;
  role: UserRole;
  mlmLevel?: MlmLevel | string;
  activationDate?: string | null;
  kycApprovedDate?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type LoginPayload =
  | { mobile: string; password: string }
  | { userId: string; password: string };

export interface LoginResponse {
  message: string;
  token: string;
  user: AuthUser;
}

export interface SignupPayload {
  sponsorId: string;
  sponsorName: string;
  firstName: string;
  lastName: string;
  mobile: string;
  address: string;
  state: string;
  city: string;
  email: string;
  password: string;
  otp: string;
  agreeToTerms: boolean;
}

export interface SignupResponse {
  message: string;
  user: AuthUser;
  credentials: {
    userId: string;
    password: string;
    message: string;
  };
}

export interface SponsorInfo {
  sponsorId: string;
  sponsorName: string;
  sponsorMobile?: string;
}

export interface LookupSponsorResult {
  userId: string;
  firstName: string;
  lastName: string;
  mobile?: string;
  email?: string;
  status?: string;
  imageUrl?: string;
}

export interface CheckMobileResponse {
  success: boolean;
  exists: boolean;
  message: string;
}

export interface SendOtpResponse {
  message: string;
  otp?: string;
  expiresIn?: string;
}

export interface VerifyOtpResponse {
  message: string;
  success: boolean;
}

export interface ForgotPasswordSendOtpResponse {
  success: boolean;
  message: string;
  email?: string;
}

export interface ForgotPasswordResetResponse {
  success: boolean;
  message: string;
  userId?: string;
}

export interface ApiErrorInfo {
  message: string;
  status: number;
  isNetworkError: boolean;
  isOffline: boolean;
  isAuthError: boolean;
}
