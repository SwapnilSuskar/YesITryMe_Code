import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api, { API_ENDPOINTS } from "../../config/api";
import { razorpayOrderUrl, razorpayPaymentUrl } from "../Payments/RazorpayPaidBadge";
import { Button, Modal } from "../UI";

/**
 * Admin: every Razorpay order (one RazorpayPayment record each).
 * GET    /api/razorpay/admin/payments?status=&purpose=&search=&page=&limit=
 * POST   /api/razorpay/admin/payments/:id/check    (created / paid / fulfilling)
 * PATCH  /api/razorpay/admin/payments/:id/resolve  { note } (needs_review only)
 */

const PAGE_SIZE = 20;

const STATUS_META = {
  needs_review: {
    label: "Needs review",
    icon: AlertTriangle,
    pill: "border-red-200 bg-red-50 text-red-700",
    chipOn: "border-red-600 bg-red-600 text-white",
  },
  paid: {
    label: "Paid",
    icon: CheckCircle2,
    pill: "border-blue-200 bg-blue-50 text-blue-700",
    chipOn: "border-blue-600 bg-blue-600 text-white",
  },
  fulfilling: {
    label: "Fulfilling",
    icon: Loader2,
    pill: "border-amber-200 bg-amber-50 text-amber-700",
    chipOn: "border-amber-600 bg-amber-600 text-white",
  },
  created: {
    label: "Awaiting payment",
    icon: Clock,
    pill: "border-slate-200 bg-slate-50 text-slate-700",
    chipOn: "border-slate-700 bg-slate-700 text-white",
  },
  fulfilled: {
    label: "Fulfilled",
    icon: CheckCircle2,
    pill: "border-emerald-200 bg-emerald-50 text-emerald-700",
    chipOn: "border-emerald-700 bg-emerald-700 text-white",
  },
  resolved: {
    label: "Resolved",
    icon: ShieldCheck,
    pill: "border-indigo-200 bg-indigo-50 text-indigo-700",
    chipOn: "border-indigo-600 bg-indigo-600 text-white",
  },
  expired: {
    label: "Expired",
    icon: XCircle,
    pill: "border-gray-200 bg-gray-100 text-gray-600",
    chipOn: "border-gray-600 bg-gray-600 text-white",
  },
};
const STATUS_ORDER = ["needs_review", "paid", "fulfilling", "created", "fulfilled", "resolved", "expired"];

const PURPOSE_LABEL = {
  package: "Package",
  super_package: "Super package",
  wallet_topup: "Smart Wallet top-up",
  product_order: "Shop order",
};

/** Where the record that fulfillment created can be seen. */
const RELATED_ADMIN_PAGE = {
  package: { to: "/admin/payments", label: "Payment Manager" },
  super_package: { to: "/admin/super-package-payments", label: "Super Package Payments" },
  wallet_topup: { to: "/admin/wallet-topup-manager", label: "Wallet Top-Up Manager" },
  product_order: { to: "/admin/product-orders", label: "Product Orders" },
};

const CHECKABLE = new Set(["created", "paid", "fulfilling"]);

const inr = (paise) => {
  const n = Number(paise);
  if (!Number.isFinite(n)) return "—";
  return `₹${(n / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const when = (value) => (value ? new Date(value).toLocaleString("en-IN") : "—");

const fullName = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(" ").trim();

const snapshotTitle = (p) => {
  const s = p?.snapshot || {};
  if (s.packageName) return s.packageName;
  if (s.superPackageName) return s.superPackageName;
  if (s.orderNumber) return `Order #${s.orderNumber}`;
  return "";
};

const isEmptyValue = (v) =>
  v === undefined ||
  v === null ||
  v === false ||
  v === "" ||
  (typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0) ||
  (Array.isArray(v) && v.length === 0);

/** The action endpoints return the updated record; accept a couple of shapes. */
const extractRecord = (data) => {
  if (!data || typeof data !== "object") return null;
  if (data._id && data.razorpayOrderId) return data;
  for (const key of ["payment", "record"]) {
    if (data[key] && data[key]._id) return data[key];
  }
  return null;
};

function StatusPill({ status }) {
  const meta = STATUS_META[status] || {
    label: status || "unknown",
    pill: "border-gray-200 bg-gray-50 text-gray-600",
  };
  const Icon = meta.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.pill}`}
    >
      {Icon ? <Icon className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
      {meta.label}
    </span>
  );
}

function Field({ label, children, mono = false }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{label}</dt>
      <dd className={`mt-0.5 break-words text-sm text-gray-900 ${mono ? "font-mono text-xs" : ""}`}>
        {isEmptyValue(children) ? "—" : children}
      </dd>
    </div>
  );
}

function Section({ title, children, tone = "default" }) {
  const shell =
    tone === "danger"
      ? "border-red-200 bg-red-50/60"
      : tone === "warning"
        ? "border-amber-200 bg-amber-50/60"
        : "border-gray-200 bg-gray-50/60";
  return (
    <section className={`rounded-xl border p-4 ${shell}`}>
      <h3 className="mb-3 text-sm font-bold text-gray-800">{title}</h3>
      {children}
    </section>
  );
}

function JsonBlock({ value }) {
  if (isEmptyValue(value)) return <p className="text-sm text-gray-500">—</p>;
  return (
    <pre className="max-h-64 overflow-auto rounded-xl bg-slate-900 p-3 text-xs leading-relaxed text-slate-100">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

function ExternalA({ href, children }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-800 hover:underline"
    >
      {children}
      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    </a>
  );
}

const AdminRazorpayPayments = () => {
  const [filters, setFilters] = useState({ status: "", purpose: "", search: "" });
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);

  const [payments, setPayments] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_SIZE, total: 0, pages: 1 });
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(""); // "check" | "resolve" | ""
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [resolveNote, setResolveNote] = useState("");

  const fetchPayments = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      setError("");
      try {
        const params = { page, limit: PAGE_SIZE };
        if (filters.status) params.status = filters.status;
        if (filters.purpose) params.purpose = filters.purpose;
        if (filters.search) params.search = filters.search;
        const res = await api.get(API_ENDPOINTS.razorpay.adminPayments, { params });
        const data = res.data?.data || {};
        setPayments(Array.isArray(data.payments) ? data.payments : []);
        setPagination({
          page: Number(data.pagination?.page) || page,
          limit: Number(data.pagination?.limit) || PAGE_SIZE,
          total: Number(data.pagination?.total) || 0,
          pages: Math.max(1, Number(data.pagination?.pages) || 1),
        });
        setCounts(data.counts && typeof data.counts === "object" ? data.counts : {});
      } catch (err) {
        setError(err.response?.data?.message || "Failed to load online payments");
        if (!silent) setPayments([]);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [filters, page]
  );

  useEffect(() => {
    fetchPayments();
  }, [fetchPayments]);

  const applyFilter = (patch) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };

  const submitSearch = (e) => {
    e.preventDefault();
    applyFilter({ search: searchInput.trim() });
  };

  const openDetails = (payment) => {
    setSelected(payment);
    setActionError("");
    setActionNotice("");
    setResolveNote("");
  };

  const closeDetails = () => {
    if (busy) return;
    setSelected(null);
  };

  const mergeUpdated = (updated) => {
    if (!updated) return;
    const id = String(updated._id);
    setSelected((prev) =>
      prev && String(prev._id) === id ? { ...prev, ...updated, user: updated.user || prev.user } : prev
    );
    setPayments((list) =>
      list.map((p) =>
        String(p._id) === id ? { ...p, ...updated, user: updated.user || p.user } : p
      )
    );
  };

  const runCheck = async () => {
    if (!selected || busy) return;
    setBusy("check");
    setActionError("");
    setActionNotice("");
    try {
      const res = await api.post(API_ENDPOINTS.razorpay.adminCheck(selected._id), {});
      mergeUpdated(extractRecord(res.data?.data));
      setActionNotice(res.data?.message || "Checked with Razorpay.");
      fetchPayments({ silent: true });
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not check this payment. Try again.");
    } finally {
      setBusy("");
    }
  };

  const runResolve = async () => {
    if (!selected || busy) return;
    const note = resolveNote.trim();
    if (!note) {
      setActionError("Write what you did (for example: refunded in Razorpay, or activated manually).");
      return;
    }
    setBusy("resolve");
    setActionError("");
    setActionNotice("");
    try {
      const res = await api.patch(API_ENDPOINTS.razorpay.adminResolve(selected._id), { note });
      const updated = extractRecord(res.data?.data);
      if (updated) mergeUpdated(updated);
      else mergeUpdated({ _id: selected._id, status: "resolved", resolutionNote: note, resolvedAt: new Date().toISOString() });
      setResolveNote("");
      setActionNotice(res.data?.message || "Marked as resolved.");
      fetchPayments({ silent: true });
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not mark this payment as resolved.");
    } finally {
      setBusy("");
    }
  };

  const totalAll = Object.values(counts).reduce((sum, n) => sum + (Number(n) || 0), 0);
  const chipBase =
    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors";
  const chipOff = "border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50";

  const steps = selected?.steps && typeof selected.steps === "object"
    ? Object.entries(selected.steps).sort((a, b) => new Date(a[1]) - new Date(b[1]))
    : [];
  const related = selected ? RELATED_ADMIN_PAGE[selected.purpose] : null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-orange-50/30 py-12 px-4 mt-12">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-2xl shadow-xl border border-orange-100 p-6 sm:p-8 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl font-extrabold text-gray-800 flex items-center gap-2">
                <Zap className="w-7 h-7 text-orange-500" aria-hidden="true" />
                Online payments (Razorpay)
              </h1>
              <p className="text-gray-600 mt-2 text-sm max-w-3xl">
                Every Razorpay order: what it was for, whether it was paid and whether it was
                delivered. <strong>Needs review</strong> means money was received but something has
                to be checked by hand (often a refund in the Razorpay dashboard).
              </p>
            </div>
            <Button
              variant="outline"
              icon={RefreshCw}
              loading={loading}
              onClick={() => fetchPayments()}
              className="shrink-0"
            >
              Refresh
            </Button>
          </div>
        </div>

        {/* Counts per status (click to filter) */}
        <div className="mb-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => applyFilter({ status: "" })}
            className={`${chipBase} ${!filters.status ? "border-[#CC3E00] bg-[#CC3E00] text-white" : chipOff}`}
          >
            All <span className="tabular-nums">{totalAll}</span>
          </button>
          {STATUS_ORDER.map((s) => {
            const meta = STATUS_META[s];
            const active = filters.status === s;
            const n = Number(counts[s]) || 0;
            return (
              <button
                key={s}
                type="button"
                onClick={() => applyFilter({ status: active ? "" : s })}
                className={`${chipBase} ${active ? meta.chipOn : chipOff} ${
                  s === "needs_review" && n > 0 && !active ? "border-red-300 text-red-700" : ""
                }`}
              >
                {meta.label} <span className="tabular-nums">{n}</span>
              </button>
            );
          })}
        </div>

        {/* Filters */}
        <form
          onSubmit={submitSearch}
          className="bg-white rounded-2xl shadow border border-gray-200 p-4 mb-6 grid gap-3 md:grid-cols-[1fr_auto_auto_auto] md:items-end"
        >
          <label className="block">
            <span className="text-xs font-semibold text-gray-600">Search</span>
            <div className="relative mt-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Order ID, payment ID, receipt or user ID"
                className="w-full rounded-xl border border-gray-300 py-2.5 pl-9 pr-3 text-sm focus:border-transparent focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-gray-600">Status</span>
            <select
              value={filters.status}
              onChange={(e) => applyFilter({ status: e.target.value })}
              className="mt-1 w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-orange-500 md:w-44"
            >
              <option value="">All statuses</option>
              {STATUS_ORDER.map((s) => (
                <option key={s} value={s}>
                  {STATUS_META[s].label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-gray-600">Purpose</span>
            <select
              value={filters.purpose}
              onChange={(e) => applyFilter({ purpose: e.target.value })}
              className="mt-1 w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-orange-500 md:w-48"
            >
              <option value="">All purposes</option>
              {Object.entries(PURPOSE_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" icon={Search}>
            Search
          </Button>
        </form>

        {/* Table */}
        <div className="bg-white rounded-2xl shadow-xl border border-gray-200 overflow-hidden">
          {loading && payments.length === 0 ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-orange-500" aria-label="Loading" />
            </div>
          ) : error ? (
            <div className="py-12 text-center">
              <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-red-500" aria-hidden="true" />
              <p className="text-sm font-medium text-red-600">{error}</p>
            </div>
          ) : payments.length === 0 ? (
            <div className="py-12 text-center text-sm text-gray-500">
              No online payments found{filters.status || filters.purpose || filters.search ? " for these filters" : " yet"}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-gradient-to-r from-[#FF4E00] to-orange-500 text-white">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-3 text-left font-semibold">Created</th>
                    <th className="whitespace-nowrap px-4 py-3 text-left font-semibold">User</th>
                    <th className="whitespace-nowrap px-4 py-3 text-left font-semibold">For</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">Amount</th>
                    <th className="whitespace-nowrap px-4 py-3 text-left font-semibold">Status</th>
                    <th className="whitespace-nowrap px-4 py-3 text-left font-semibold">Razorpay IDs</th>
                    <th className="px-4 py-3" aria-label="Actions" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {payments.map((p) => {
                    const hasWarnings =
                      (Array.isArray(p.warnings) && p.warnings.length > 0) ||
                      (Array.isArray(p.extraPayments) && p.extraPayments.length > 0);
                    return (
                      <tr
                        key={p._id}
                        className={`align-top hover:bg-orange-50/40 ${p.status === "needs_review" ? "bg-red-50/40" : ""}`}
                      >
                        <td className="whitespace-nowrap px-4 py-3 text-gray-600">{when(p.createdAt)}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-gray-900">{fullName(p.user) || "—"}</p>
                          <p className="font-mono text-xs text-gray-500">{p.userId}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-gray-900">{PURPOSE_LABEL[p.purpose] || p.purpose}</p>
                          {snapshotTitle(p) && <p className="text-xs text-gray-500">{snapshotTitle(p)}</p>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-gray-900">
                          {inr(p.amount)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <StatusPill status={p.status} />
                            {hasWarnings && (
                              <AlertTriangle
                                className="h-4 w-4 text-amber-600"
                                aria-label="Has warnings"
                              />
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-gray-700">
                          <div className="break-all">{p.razorpayOrderId}</div>
                          {p.razorpayPaymentId && (
                            <div className="break-all text-gray-500">{p.razorpayPaymentId}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button size="sm" variant="outline" icon={Eye} onClick={() => openDetails(p)}>
                            Details
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {!error && pagination.total > 0 && (
            <div className="flex flex-col gap-3 border-t border-gray-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-gray-600">
                Page {pagination.page} of {pagination.pages} · {pagination.total} payment
                {pagination.total === 1 ? "" : "s"}
              </p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  icon={ChevronLeft}
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((n) => Math.max(1, n - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  iconRight={ChevronRight}
                  disabled={page >= pagination.pages || loading}
                  onClick={() => setPage((n) => n + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Details */}
      <Modal
        open={Boolean(selected)}
        onClose={closeDetails}
        title="Razorpay payment"
        size="xl"
        closeOnBackdrop={!busy}
        closeOnEscape={!busy}
        footer={
          selected ? (
            <>
              {CHECKABLE.has(selected.status) && (
                <Button
                  variant="outline"
                  icon={RefreshCw}
                  loading={busy === "check"}
                  disabled={Boolean(busy)}
                  onClick={runCheck}
                >
                  Check with Razorpay
                </Button>
              )}
              <Button variant="ghost" onClick={closeDetails} disabled={Boolean(busy)}>
                Close
              </Button>
            </>
          ) : null
        }
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <StatusPill status={selected.status} />
              <span className="text-lg font-bold tabular-nums text-gray-900">{inr(selected.amount)}</span>
              <span className="text-sm text-gray-600">
                {PURPOSE_LABEL[selected.purpose] || selected.purpose}
                {snapshotTitle(selected) ? ` · ${snapshotTitle(selected)}` : ""}
              </span>
            </div>

            {actionNotice && (
              <p className="flex items-start gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {actionNotice}
              </p>
            )}
            {actionError && (
              <p
                className="flex items-start gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                role="alert"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {actionError}
              </p>
            )}

            {selected.status === "needs_review" && (
              <Section title="Needs review" tone="danger">
                <p className="text-sm font-medium text-red-800">
                  {selected.reviewReason || "No reason recorded."}
                </p>
                <p className="mt-2 text-xs text-red-700">
                  The user was told their payment was received and that they do not need to pay
                  again. Fix it (refund in the Razorpay dashboard, or deliver by hand), then mark it
                  resolved with a note.
                </p>
                <label className="mt-3 block">
                  <span className="text-xs font-semibold text-gray-700">
                    Resolution note <span className="text-red-600">*</span>
                  </span>
                  <textarea
                    value={resolveNote}
                    onChange={(e) => setResolveNote(e.target.value)}
                    rows={3}
                    maxLength={1000}
                    placeholder="e.g. Refunded pay_xxx in Razorpay on 5 Nov; user informed."
                    className="mt-1 w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm focus:border-transparent focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </label>
                <div className="mt-2 flex justify-end">
                  <Button
                    variant="success"
                    size="sm"
                    icon={ShieldCheck}
                    loading={busy === "resolve"}
                    disabled={Boolean(busy) || !resolveNote.trim()}
                    onClick={runResolve}
                  >
                    Mark resolved
                  </Button>
                </div>
              </Section>
            )}

            {(selected.lastError || selected.lastPaymentError) && (
              <Section title="Errors" tone="warning">
                <dl className="grid gap-3 sm:grid-cols-2">
                  <Field label="Last fulfillment error">{selected.lastError}</Field>
                  <Field label="Last failed payment attempt">{selected.lastPaymentError}</Field>
                </dl>
              </Section>
            )}

            {Array.isArray(selected.warnings) && selected.warnings.length > 0 && (
              <Section title="Warnings" tone="warning">
                <ul className="list-disc space-y-1 pl-5 text-sm text-amber-900">
                  {selected.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </Section>
            )}

            {Array.isArray(selected.extraPayments) && selected.extraPayments.length > 0 && (
              <Section title="Extra payments on this order (refund these)" tone="danger">
                <ul className="space-y-2 text-sm">
                  {selected.extraPayments.map((ep, i) => (
                    <li key={ep.paymentId || i} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <ExternalA href={razorpayPaymentUrl(ep.paymentId)}>
                        <span className="font-mono text-xs">{ep.paymentId}</span>
                      </ExternalA>
                      <span className="tabular-nums">{inr(ep.amount)}</span>
                      {ep.status && <span className="text-xs text-gray-600">{ep.status}</span>}
                      <span className="text-xs text-gray-500">{when(ep.seenAt)}</span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            <Section title="Razorpay">
              <dl className="grid gap-3 sm:grid-cols-2">
                <Field label="Order ID" mono>
                  {selected.razorpayOrderId && (
                    <ExternalA href={razorpayOrderUrl(selected.razorpayOrderId)}>
                      {selected.razorpayOrderId}
                    </ExternalA>
                  )}
                </Field>
                <Field label="Payment ID" mono>
                  {selected.razorpayPaymentId && (
                    <ExternalA href={razorpayPaymentUrl(selected.razorpayPaymentId)}>
                      {selected.razorpayPaymentId}
                    </ExternalA>
                  )}
                </Field>
                <Field label="Amount">
                  {`${inr(selected.amount)} (${selected.amount ?? "—"} paise, ${selected.currency || "INR"})`}
                </Field>
                <Field label="Method">{selected.paymentMethod}</Field>
                <Field label="Receipt" mono>{selected.receipt}</Field>
                <Field label="Confirmed via">{selected.paidVia}</Field>
                <Field label="Last webhook event" mono>{selected.lastWebhookEventId}</Field>
                <Field label="Provider checks">
                  {selected.providerCheckCount
                    ? `${selected.providerCheckCount} (last ${when(selected.lastProviderCheckAt)})`
                    : ""}
                </Field>
              </dl>
            </Section>

            <Section title="User">
              <dl className="grid gap-3 sm:grid-cols-2">
                <Field label="Name">{fullName(selected.user)}</Field>
                <Field label="User ID" mono>{selected.userId}</Field>
                <Field label="Email">{selected.user?.email}</Field>
                <Field label="Mobile">{selected.user?.mobile}</Field>
              </dl>
            </Section>

            <Section title="Timeline">
              <dl className="grid gap-3 sm:grid-cols-2">
                <Field label="Created">{when(selected.createdAt)}</Field>
                <Field label="Paid">{selected.paidAt ? when(selected.paidAt) : ""}</Field>
                <Field label="Fulfillment started">
                  {selected.fulfillmentStartedAt ? when(selected.fulfillmentStartedAt) : ""}
                </Field>
                <Field label="Fulfilled">{selected.fulfilledAt ? when(selected.fulfilledAt) : ""}</Field>
                <Field label="Fulfillment attempts">{String(selected.fulfillmentAttempts ?? 0)}</Field>
                <Field label="Lease until">
                  {selected.fulfillmentLeaseUntil ? when(selected.fulfillmentLeaseUntil) : ""}
                </Field>
                <Field label="Last updated">{when(selected.updatedAt)}</Field>
                {selected.resolvedAt && (
                  <Field label="Resolved">
                    {`${when(selected.resolvedAt)}${selected.resolvedBy ? ` by ${selected.resolvedBy}` : ""}`}
                  </Field>
                )}
              </dl>
              {selected.resolutionNote && (
                <p className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
                  <span className="font-semibold">Resolution note: </span>
                  {selected.resolutionNote}
                </p>
              )}
            </Section>

            <Section title="What was paid for">
              <dl className="mb-3 grid gap-3 sm:grid-cols-2">
                <Field label="Reference ID" mono>{selected.referenceId}</Field>
                <Field label="Created record ID" mono>{selected.domainId}</Field>
              </dl>
              {related && (
                <p className="mb-3 text-sm">
                  <Link to={related.to} className="font-semibold text-orange-700 hover:underline">
                    Open {related.label}
                  </Link>
                </p>
              )}
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">Snapshot</p>
              <JsonBlock value={selected.snapshot} />
              <p className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                Fulfillment result
              </p>
              <JsonBlock value={selected.fulfillmentResult} />
            </Section>

            <Section title="Fulfillment steps">
              {steps.length === 0 ? (
                <p className="text-sm text-gray-500">No steps recorded.</p>
              ) : (
                <ol className="space-y-1 text-sm">
                  {steps.map(([name, at]) => (
                    <li key={name} className="flex flex-wrap justify-between gap-2">
                      <span className="font-mono text-xs text-gray-800">{name}</span>
                      <span className="text-xs text-gray-500">{when(at)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Section>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default AdminRazorpayPayments;
