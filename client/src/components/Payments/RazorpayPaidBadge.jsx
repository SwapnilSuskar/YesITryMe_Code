import { ExternalLink, Zap } from "lucide-react";

/**
 * Small, data-driven helpers for admin screens that list records created by
 * the Razorpay integration (paymentMethod "Razorpay" / paymentGateway "razorpay").
 * Manual records never match, so those screens look exactly as before for them.
 */

export const isRazorpayMethod = (value) =>
  String(value || "").trim().toLowerCase() === "razorpay";

/**
 * Package / super-package verifications: paymentMethod is free text that a user can
 * type on the manual form, so it alone is not proof. Only the server's automatic
 * Razorpay approval sets verifiedBy to "razorpay".
 */
export const isRazorpayVerification = (verification) =>
  Boolean(verification) &&
  isRazorpayMethod(verification.paymentMethod) &&
  String(verification.verifiedBy || "").trim().toLowerCase() === "razorpay";

export const razorpayPaymentUrl = (paymentId) =>
  `https://dashboard.razorpay.com/app/payments/${encodeURIComponent(paymentId || "")}`;

export const razorpayOrderUrl = (orderId) =>
  `https://dashboard.razorpay.com/app/orders/${encodeURIComponent(orderId || "")}`;

export function RazorpayPaidBadge({ className = "", label = "Paid online via Razorpay" }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ${className}`}
    >
      <Zap className="h-3 w-3 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}

/** Link to the payment in the Razorpay dashboard (paymentProofUrl already points there). */
export function RazorpayDashboardLink({ href, paymentId, className = "", children }) {
  const url = href || razorpayPaymentUrl(paymentId);
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-800 hover:underline ${className}`}
    >
      <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
      {children || "View in Razorpay"}
    </a>
  );
}

export default RazorpayPaidBadge;
