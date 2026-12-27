import { z } from 'zod';
import type { LoginPayload } from '../types/auth';

export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, 'User ID or mobile number is required'),
  password: z.string().min(1, 'Password is required'),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const signupSchema = z
  .object({
    sponsorId: z.string().trim().min(1, 'Sponsor ID is required'),
    sponsorName: z.string().trim().min(1, 'Sponsor name is required'),
    firstName: z
      .string()
      .trim()
      .min(2, 'First name must be at least 2 characters')
      .max(50, 'First name cannot exceed 50 characters'),
    lastName: z
      .string()
      .trim()
      .min(2, 'Last name must be at least 2 characters')
      .max(50, 'Last name cannot exceed 50 characters'),
    mobile: z
      .string()
      .trim()
      .regex(/^\d{10}$/, 'Mobile number must be 10 digits'),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'OTP must be 6 digits'),
    address: z.string().trim().min(1, 'Address is required'),
    state: z.string().trim().min(1, 'State is required'),
    city: z.string().trim().min(1, 'City is required'),
    email: z.string().trim().email('Please enter a valid email address'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
    agreeToTerms: z
      .boolean()
      .refine((value) => value === true, {
        message: 'You must agree to the Terms and Conditions',
      }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

export type SignupFormValues = z.infer<typeof signupSchema>;

export const forgotEmailSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
});

export type ForgotEmailFormValues = z.infer<typeof forgotEmailSchema>;

export const forgotOtpSchema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'OTP must be 6 digits'),
});

export type ForgotOtpFormValues = z.infer<typeof forgotOtpSchema>;

export const forgotResetSchema = z
  .object({
    newPassword: z.string().min(6, 'Password must be at least 6 characters'),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

export type ForgotResetFormValues = z.infer<typeof forgotResetSchema>;

export function buildLoginPayload(
  identifier: string,
  password: string
): LoginPayload {
  const rawIdentifier = identifier.trim();
  const digitsOnly = rawIdentifier.replace(/\D/g, '');

  let mobileForLogin = '';
  if (digitsOnly.length === 10) {
    mobileForLogin = digitsOnly;
  } else if (digitsOnly.length > 10) {
    mobileForLogin = digitsOnly.slice(-10);
  }

  const isMobile = /^\d{10}$/.test(mobileForLogin);

  return isMobile
    ? { mobile: mobileForLogin, password }
    : { userId: rawIdentifier, password };
}
