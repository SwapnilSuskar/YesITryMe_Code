import { AlertCircle, CheckCircle2, Clock, ShieldCheck, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import useRazorpay from "../../hooks/useRazorpay";
import {
  RAZORPAY_STAGES,
  loadRazorpayScript,
  pendingPaymentMessage,
} from "../../services/razorpayCheckout";
import { Button } from "../UI";

/**
 * "Pay online" button for one Razorpay purpose.
 *
 * Renders NOTHING unless the server says online payment is enabled for this
 * user and purpose, so the manual QR flow around it is unchanged when off.
 *
 *   <RazorpayPayButton purpose="package" payload={{ packageId }} amountInr={999}
 *     onPaid={(view) => ...} onPending={(view) => ...} />
 *
 * Pass `title` (and optionally `description` / `separatorLabel`) to get the
 * highlighted "fastest option" card used above the manual forms; without a
 * title it is a plain button with its status line (for lists).
 *
 * onPaid(view)    - payment captured and the item delivered (status "fulfilled").
 * onPending(view) - payment received but not delivered yet (being finished or
 *                   checked by support). The user must NOT pay again.
 * `payload` may be a function, evaluated on click.
 */

const STAGE_TEXT = {
  [RAZORPAY_STAGES.CREATING]: {
    button: "Starting secure payment…",
    hint: "Preparing your payment…",
  },
  [RAZORPAY_STAGES.CHECKOUT_OPEN]: {
    button: "Waiting for payment…",
    hint: "Complete the payment in the Razorpay window.",
  },
  [RAZORPAY_STAGES.FAILED_ATTEMPT]: {
    button: "Waiting for payment…",
    hint: null,
  },
  [RAZORPAY_STAGES.CHECKING]: {
    button: "Checking payment…",
    hint: "Checking whether a payment went through…",
  },
  [RAZORPAY_STAGES.VERIFYING]: {
    button: "Confirming payment…",
    hint: "Payment done. Confirming it now — please don't close this page.",
  },
  [RAZORPAY_STAGES.CONFIRMING]: {
    button: "Finishing up…",
    hint: "Payment received. Finishing your order — please don't close this page.",
  },
};

const formatInr = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return "";
  const rounded = Math.round(n * 100) / 100;
  return rounded.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  });
};

const RazorpayPayButton = ({
  purpose,
  payload,
  amountInr,
  label,
  onPaid,
  onPending,
  disabled = false,
  disabledReason = "",
  className = "",
  title,
  description,
  separatorLabel,
  size = "md",
}) => {
  const { loading, isEnabledFor, pay, paying, stage, error } = useRazorpay();
  const [outcome, setOutcome] = useState(null); // { kind: "paid" | "pending", message }
  const clickLockRef = useRef(false);

  const enabled = !loading && isEnabledFor(purpose);

  // Warm up checkout.js once the option is actually shown, so the click opens fast.
  useEffect(() => {
    if (enabled) loadRazorpayScript().catch(() => {});
  }, [enabled]);

  if (!enabled) return null;

  const handleClick = async () => {
    if (clickLockRef.current || paying || disabled || outcome) return;
    clickLockRef.current = true;
    try {
      const body = typeof payload === "function" ? payload() : payload;
      const result = await pay(purpose, body || {});
      if (!result) return; // a payment was already running
      const view = result.view || null;
      if (result.status === "fulfilled") {
        setOutcome({ kind: "paid", message: "Payment successful." });
        if (typeof onPaid === "function") onPaid(view, result);
      } else {
        setOutcome({ kind: "pending", message: pendingPaymentMessage(result) });
        if (typeof onPending === "function") onPending(view, result);
      }
    } catch {
      // Dismissed / failed / not allowed: the hook already holds the message.
    } finally {
      clickLockRef.current = false;
    }
  };

  const amountText = formatInr(amountInr);
  const defaultLabel = amountText
    ? `Pay ₹${amountText} online (UPI / Card / NetBanking)`
    : "Pay online (UPI / Card / NetBanking)";
  const stageInfo = paying
    ? STAGE_TEXT[stage] || STAGE_TEXT[RAZORPAY_STAGES.CREATING]
    : null;

  let buttonText = label || defaultLabel;
  if (outcome) buttonText = outcome.kind === "paid" ? "Payment successful" : "Payment received";
  else if (stageInfo) buttonText = stageInfo.button;

  const button = (
    <Button
      variant={outcome?.kind === "paid" ? "success" : "primary"}
      size={size}
      icon={outcome ? CheckCircle2 : Zap}
      loading={paying}
      disabled={disabled || Boolean(outcome)}
      onClick={handleClick}
      className="w-full text-center"
    >
      {buttonText}
    </Button>
  );

  const statusLine = (
    <div aria-live="polite">
      {paying && stageInfo?.hint && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-gray-600">
          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{stageInfo.hint}</span>
        </p>
      )}
      {error && (
        <p
          className="mt-2 flex items-start gap-1.5 text-xs font-medium text-red-700"
          role="alert"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {error}
            {paying && stage === RAZORPAY_STAGES.FAILED_ATTEMPT
              ? " You can try again in the payment window."
              : ""}
          </span>
        </p>
      )}
      {!paying && !error && !outcome && disabled && disabledReason && (
        <p className="mt-2 text-xs text-gray-500">{disabledReason}</p>
      )}
      {outcome && (
        <p
          className={`mt-2 flex items-start gap-1.5 text-xs font-medium ${
            outcome.kind === "paid" ? "text-emerald-700" : "text-amber-700"
          }`}
        >
          {outcome.kind === "paid" ? (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{outcome.message}</span>
        </p>
      )}
    </div>
  );

  if (!title) {
    return (
      <div className={className}>
        {button}
        {statusLine}
      </div>
    );
  }

  return (
    <div className={className}>
      <div className="rounded-2xl border-2 border-orange-200 bg-gradient-to-br from-orange-50 via-white to-amber-50 p-4 text-left shadow-sm sm:p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#CC3E00] text-white shadow-sm">
            <Zap className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-base font-bold text-gray-900 sm:text-lg">{title}</h4>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800">
                Fastest
              </span>
            </div>
            {description && (
              <p className="mt-1 text-xs text-gray-600 sm:text-sm">{description}</p>
            )}
          </div>
        </div>
        <div className="mt-4">
          {button}
          {statusLine}
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-gray-500">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
          Secured by Razorpay. No screenshot or transaction ID needed.
        </p>
      </div>
      {separatorLabel && (
        <div className="mt-4 flex items-center gap-3 text-xs font-medium text-gray-500 sm:mt-6">
          <span className="h-px flex-1 bg-gray-200" aria-hidden="true" />
          <span className="text-center">{separatorLabel}</span>
          <span className="h-px flex-1 bg-gray-200" aria-hidden="true" />
        </div>
      )}
    </div>
  );
};

export default RazorpayPayButton;
