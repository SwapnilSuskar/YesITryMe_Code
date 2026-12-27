# YesITryMe Mobile App (`mobile/`)

Native Android & iOS app built with **Expo SDK 58**, **TypeScript**, **Expo Router**, **TanStack Query**, **Zustand**, **axios**, **react-hook-form + zod**, **expo-secure-store**, and **lucide-react-native**.

Uses the existing backend API in `server/` (no second backend or database).

## Features Included (v1)

- **Auth**: Login (User ID or 10-digit mobile), Signup (sponsor lookup by ID/mobile, referral deep link `/?referrer_code=ID` & `yesitryme://?referrer_code=ID`, website-matching OTP flow, copyable User ID modal), 4-step Forgot Password via email OTP
- **Home & Notifications**: Guest discovery home + member dashboard (balances, earnings summary, 7-day referrals chart, downline stats by period, featured shop products, daily note, gallery, top performers), notifications with live unread badge polling
- **Wallet & Payments**: Smart Wallet, Main Earnings Wallet, Coin Wallet (`100 coins = ₹1`), Top-Up (Razorpay when enabled by `/api/razorpay/config` & native SDK is installed, otherwise manual UPI/QR + compressed screenshot upload), P2P Smart Wallet transfer, unified transactions with filters, Payout requests (`min ₹200`, `10% admin`, `2% TDS`, itemized preview before confirm), TDS history, pending Razorpay status recovery on reopen
- **Recharge**: Prepaid, Postpaid, and DTH (wallet-only, `min ₹10`), exact operator/circle mappings (manual circle picker for prepaid), plans sheet with manual fallback, confirmation breakdown, live polling status screen, paginated history
- **Shop**: Categories, search, sort, featured badges, product gallery & variant picker, per-user persisted cart, checkout (server-verified flat delivery from `/api/product-orders/config` & coin discount up to `20%` of product subtotal), order detail with UPI QR, Razorpay (when enabled & native), or manual screenshot upload, order tracking
- **Referrals, Team & Tasks**: Referral link + live QR + share, Team hub (Direct / My Team / Active Downline + MLM level progress), Leaderboard (public top 3 + downline top 3), Video Tasks with 30s watch timer & reward claims
- **Account & Info**: Profile & compressed photo upload, Digital ID Card with QR, KYC submission (JPG/PNG compressed image uploads), Nominee (exact 13-value blood relation enum), read-only Existing Purchases, Contact Us, FAQ, Terms & Conditions, Privacy Policy, Logout, and 404 screen (`+not-found.tsx`)

> **v1 Scope**: Does **not** sell packages, courses, or ebooks (shows existing purchases only). No admin panel, no franchises, no guaranteed income claims.

## Local Setup

```powershell
cd mobile
npm install --legacy-peer-deps
Copy-Item .env.example .env
```

Edit `mobile/.env`:

```env
# Android Emulator:
EXPO_PUBLIC_API_URL=http://10.0.2.2:5000

# Physical Android phone on same Wi-Fi (use your PC's LAN IP):
# EXPO_PUBLIC_API_URL=http://192.168.1.X:5000
```

> Always test against a **test database** and **Razorpay test mode**. Never place secrets in `mobile/`.

## Running Locally

### Web Preview (port `3000` matches existing `server/` CORS whitelist)
```powershell
cd mobile
npx expo start --web --port 3000
```

### Android Phone via Expo Go (UI & API testing without native Razorpay)
```powershell
cd mobile
npx expo start
```
Scan the QR code in Expo Go. Note: native Razorpay checkout requires an Expo development build — in Expo Go and Web the app falls back to the manual UPI/QR + screenshot flow.

## Building an Installable Android App (Expo Development Build / APK)

1. Install EAS CLI and sign in:
   ```powershell
   npm install -g eas-cli
   eas login
   ```
2. Configure EAS in `mobile/`:
   ```powershell
   cd mobile
   eas build:configure
   ```
3. (Optional for native Razorpay) Install `react-native-razorpay` before creating your dev/release build — `src/services/razorpayService.ts` automatically detects the native module when present.
4. Build an installable Android APK (preview/test):
   ```powershell
   eas build --platform android --profile preview
   ```
5. Build a Google Play Store AAB (production):
   ```powershell
   eas build --platform android --profile production
   ```

## Checks

```powershell
cd mobile
npm run typecheck
npm run lint
```

## Notes & Missing Server APIs

- `GET /api/auth/me` is not implemented on the server yet, so profile info reflects the login response until updated (photo updates immediately after upload).
- `DELETE /api/auth/account` (in-app account deletion) is not implemented on the server yet — **required before submitting to Google Play or Apple App Store**.
- `POST /api/auth/signup` ignores `otp` on the server; the mobile app verifies OTP via `POST /api/auth/verify-otp` matching the website flow.
- `GET /api/recharge/detect-circle` is disabled on the server, so prepaid circle selection is always manual.
- `server/routes/kyc.js` passes uploaded files straight to `sharp()`, so the app enforces JPG/PNG image uploads (compressed client-side before upload).
- `GET /api/packages/referral-tree`'s `totalReferrals` counts all database users with a sponsor; the app computes the member's actual subtree count recursively.
- Push notifications (Expo Push / FCM) are not enabled yet; unread notification count polls every 60s while the app is open and signed in.
