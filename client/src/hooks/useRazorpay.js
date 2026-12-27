import { useCallback, useEffect, useRef, useState } from "react";
import {
  DISABLED_RAZORPAY_CONFIG,
  RAZORPAY_STAGES,
  getRazorpayConfig,
  invalidateRazorpayConfig,
  payWithRazorpay,
  peekRazorpayConfig,
} from "../services/razorpayCheckout";
import { useAuthStore } from "../store/useAuthStore";

/**
 * Razorpay online payment state for one screen.
 *
 *   const { loading, isEnabledFor, pay, paying, stage, error } = useRazorpay();
 *   if (isEnabledFor("package")) ... await pay("package", { packageId });
 *
 * - config is fetched once per login (shared cache), never creates anything.
 * - pay() resolves { status, view } after Razorpay reported success, resolves
 *   null if a payment is already running (double click), and rejects
 *   { code: "DISMISSED" | "FAILED" | "ERROR", message } before any money moved.
 * - error holds the message to show inline ("" after a plain dismiss).
 */
export default function useRazorpay() {
  const token = useAuthStore((s) => s.token);

  const [config, setConfig] = useState(
    () => peekRazorpayConfig() || DISABLED_RAZORPAY_CONFIG
  );
  const [loading, setLoading] = useState(() => peekRazorpayConfig() === null);
  const [paying, setPaying] = useState(false);
  const [stage, setStage] = useState(null);
  const [error, setError] = useState("");

  const inFlightRef = useRef(false);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!token) {
      setConfig(DISABLED_RAZORPAY_CONFIG);
      setLoading(false);
      return undefined;
    }
    const cached = peekRazorpayConfig();
    if (cached) {
      setConfig(cached);
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    getRazorpayConfig().then((value) => {
      if (cancelled) return;
      setConfig(value);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const isEnabledFor = useCallback(
    (purpose) =>
      Boolean(
        config &&
          config.enabled &&
          config.keyId &&
          Array.isArray(config.purposes) &&
          config.purposes.includes(purpose)
      ),
    [config]
  );

  const clearError = useCallback(() => setError(""), []);

  const pay = useCallback(async (purpose, payload) => {
    if (inFlightRef.current) return null;
    inFlightRef.current = true;
    setPaying(true);
    setError("");
    setStage(RAZORPAY_STAGES.CREATING);

    try {
      return await payWithRazorpay({
        purpose,
        payload,
        onStage: (next, info) => {
          if (!mountedRef.current) return;
          setStage(next);
          if (next === RAZORPAY_STAGES.FAILED_ATTEMPT) {
            setError(info?.message || "Payment failed.");
          } else if (
            next === RAZORPAY_STAGES.VERIFYING ||
            next === RAZORPAY_STAGES.CONFIRMING
          ) {
            setError("");
          }
        },
      });
    } catch (err) {
      const failure =
        err && typeof err === "object" && err.code
          ? err
          : { code: "ERROR", message: "Something went wrong. Please try again." };
      if (failure.serverCode === "RAZORPAY_DISABLED" || failure.httpStatus === 503) {
        // The switch changed since we loaded the config: the next screen re-asks.
        invalidateRazorpayConfig();
      }
      if (mountedRef.current) {
        setError(failure.code === "DISMISSED" ? "" : failure.message || "Payment failed.");
      }
      throw failure;
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setPaying(false);
        setStage(null);
      }
    }
  }, []);

  return { config, loading, isEnabledFor, pay, paying, stage, error, clearError };
}
