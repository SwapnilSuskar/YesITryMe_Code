import { API_PATHS } from '../config/api';
import type {
  CheckMobileResponse,
  ForgotPasswordResetResponse,
  ForgotPasswordSendOtpResponse,
  LoginPayload,
  LoginResponse,
  LookupSponsorResult,
  SendOtpResponse,
  SignupPayload,
  SignupResponse,
  SponsorInfo,
  VerifyOtpResponse,
} from '../types/auth';
import { apiClient } from './apiClient';

export async function login(payload: LoginPayload): Promise<LoginResponse> {
  const { data } = await apiClient.post<LoginResponse>(
    API_PATHS.auth.login,
    payload
  );
  return data;
}

export async function signup(payload: SignupPayload): Promise<SignupResponse> {
  const { data } = await apiClient.post<SignupResponse>(
    API_PATHS.auth.signup,
    payload
  );
  return data;
}

export async function checkMobile(mobile: string): Promise<CheckMobileResponse> {
  const { data } = await apiClient.post<CheckMobileResponse>(
    API_PATHS.auth.checkMobile,
    { mobile }
  );
  return data;
}

export async function sendSignupOtp(mobile: string): Promise<SendOtpResponse> {
  const { data } = await apiClient.post<SendOtpResponse>(
    API_PATHS.auth.sendOtp,
    { mobile }
  );
  return data;
}

export async function verifySignupOtp(
  mobile: string,
  otp: string
): Promise<VerifyOtpResponse> {
  const { data } = await apiClient.post<VerifyOtpResponse>(
    API_PATHS.auth.verifyOtp,
    { mobile, otp }
  );
  return data;
}

export async function lookupSponsorById(sponsorId: string): Promise<{
  success: boolean;
  sponsor?: LookupSponsorResult;
  message?: string;
}> {
  const { data } = await apiClient.post<{
    success: boolean;
    sponsor?: LookupSponsorResult;
    message?: string;
  }>(API_PATHS.auth.lookupSponsorById, { sponsorId });
  return data;
}

export async function lookupSponsorByMobile(mobile: string): Promise<{
  success: boolean;
  sponsor?: LookupSponsorResult;
  message?: string;
}> {
  const { data } = await apiClient.post<{
    success: boolean;
    sponsor?: LookupSponsorResult;
    message?: string;
  }>(API_PATHS.auth.lookupSponsorByMobile, { mobile });
  return data;
}

export async function getSponsorByReferralCode(code: string): Promise<{
  success: boolean;
  sponsorInfo?: SponsorInfo;
  message?: string;
}> {
  const { data } = await apiClient.get<{
    success: boolean;
    sponsorInfo?: SponsorInfo;
    message?: string;
  }>(API_PATHS.auth.referral(code));
  return data;
}

export async function sendForgotPasswordOtp(
  email: string
): Promise<ForgotPasswordSendOtpResponse> {
  const { data } = await apiClient.post<ForgotPasswordSendOtpResponse>(
    API_PATHS.auth.forgotPasswordSendOtp,
    { email }
  );
  return data;
}

export async function resetPasswordWithOtp(payload: {
  email: string;
  otp: string;
  newPassword: string;
}): Promise<ForgotPasswordResetResponse> {
  const { data } = await apiClient.post<ForgotPasswordResetResponse>(
    API_PATHS.auth.forgotPasswordReset,
    payload
  );
  return data;
}
