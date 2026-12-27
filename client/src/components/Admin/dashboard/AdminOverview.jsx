import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Minus,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import CountUp from "react-countup";
import { Link } from "react-router-dom";
import {
  cx,
  focusRingOnDark,
  formatAmount,
  surface,
  toneOf,
  transitions,
  type,
} from "../../../design/tokens";
import { Button, Card, Skeleton } from "../../UI";
import OverviewGrowthCard from "./OverviewGrowthCard";

/**
 * Top of the admin home (/admin): the dark hero band with the page's only h1,
 * the KPI tiles that overlap its lower edge, and two insight cards (14-day
 * growth chart, KYC breakdown). Everything is derived from the props here;
 * this component fetches nothing.
 *
 *   <AdminOverview users={users} kycStats={kycStats} loading={loading} onRefresh={refreshAll} />
 */

const DAY_COUNT = 14;

/* -------------------------------- helpers -------------------------------- */

const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** One bucket per local calendar day, oldest first, ending today. */
function buildDailySeries(users, dayCount) {
  const now = new Date();
  const days = [];
  const index = new Map();
  for (let i = 0; i < dayCount; i += 1) {
    const date = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - (dayCount - 1 - i)
    );
    const key = dayKey(date);
    index.set(key, i);
    days.push({
      key,
      label: date.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
      fullLabel: date.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
      }),
      signups: 0,
      activations: 0,
    });
  }
  const bump = (value, field) => {
    if (!value) return;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return;
    const i = index.get(dayKey(d));
    if (i !== undefined) days[i][field] += 1;
  };
  for (const u of users) {
    bump(u?.createdAt, "signups");
    bump(u?.activationDate, "activations");
  }
  return days;
}

const sumOf = (days, field) => days.reduce((n, d) => n + d[field], 0);

const percent = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

function greetingFor(hour) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function usePrefersReducedMotion() {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduce, setReduce] = useState(
    () => typeof window !== "undefined" && Boolean(window.matchMedia?.(query).matches)
  );
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return undefined;
    const onChange = () => setReduce(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  return reduce;
}

/* ------------------------------- primitives ------------------------------ */

/** Counts up visually; a screen reader hears only the final value. */
function AnimatedNumber({ value, reduceMotion }) {
  const text = formatAmount(value);
  return (
    <>
      <span aria-hidden="true">
        {reduceMotion ? (
          text
        ) : (
          <CountUp end={value} duration={0.9} preserveValue formattingFn={formatAmount} />
        )}
      </span>
      <span className="sr-only">{text}</span>
    </>
  );
}

function Delta({ current, previous }) {
  const diff = current - previous;
  if (diff === 0) {
    return (
      <span className="inline-flex items-center gap-1">
        <Minus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Same as prior 7 days
      </span>
    );
  }
  const up = diff > 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span>
      <span
        className={cx(
          "inline-flex items-center gap-0.5 font-semibold",
          up ? "text-emerald-700" : "text-red-700"
        )}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {up ? "+" : "−"}
        {formatAmount(Math.abs(diff))}
      </span>{" "}
      vs prior 7 days
    </span>
  );
}

function KpiTile({
  label,
  value,
  hint,
  icon: Icon,
  tone,
  to,
  attention = false,
  initialLoading,
  reduceMotion,
  className,
}) {
  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-slate-500 sm:text-[13px]">{label}</p>
        <span
          className={cx(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
            toneOf(tone)
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
      {initialLoading ? (
        <>
          <Skeleton className="mt-2 h-8 w-20" />
          <Skeleton className="mt-2.5 h-3 w-24" />
        </>
      ) : (
        <>
          <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-slate-900 sm:text-[28px] sm:leading-9">
            <AnimatedNumber value={value} reduceMotion={reduceMotion} />
          </p>
          <div className="mt-1 text-xs leading-snug text-slate-500">{hint}</div>
        </>
      )}
    </>
  );

  const shell = cx("flex min-w-0 flex-col p-4 sm:p-5", className);

  if (to) {
    return (
      <Card
        as={Link}
        to={to}
        hover
        padded={false}
        className={cx(shell, attention && "ring-1 ring-amber-300")}
      >
        {content}
      </Card>
    );
  }
  return (
    <Card padded={false} className={shell}>
      {content}
    </Card>
  );
}

function HeroChip({ icon: Icon, iconClass, value, label, initialLoading }) {
  if (initialLoading) {
    return (
      <li
        aria-hidden="true"
        className="h-7 w-32 animate-pulse rounded-full bg-white/10 motion-reduce:animate-none"
      />
    );
  }
  return (
    <li className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-xs text-slate-300">
      <Icon className={cx("h-3.5 w-3.5 shrink-0", iconClass)} aria-hidden="true" />
      <span className="font-semibold tabular-nums text-white">{formatAmount(value)}</span>
      {label}
    </li>
  );
}

/* -------------------------------- KYC card ------------------------------- */

/* Status hues: one meaning each, shipped with an icon and a label, never
   colour alone. Segment and icon share the 600 step (>= 3:1 on white). */
const KYC_PARTS = [
  { key: "pending", label: "Pending", icon: Clock, bar: "bg-amber-600", ink: "text-amber-600" },
  { key: "approved", label: "Approved", icon: CheckCircle2, bar: "bg-emerald-600", ink: "text-emerald-600" },
  { key: "rejected", label: "Rejected", icon: XCircle, bar: "bg-red-600", ink: "text-red-600" },
];

function KycCard({ counts, activated, totalUsers, initialLoading, refreshing }) {
  const sum = KYC_PARTS.reduce((n, p) => n + counts[p.key], 0);
  const activationRate = percent(activated, totalUsers);
  const barLabel = sum
    ? `KYC submissions: ${KYC_PARTS.map(
        (p) => `${p.label} ${formatAmount(counts[p.key])} (${percent(counts[p.key], sum)}%)`
      ).join(", ")}`
    : "No KYC submissions yet";

  return (
    <Card
      as="section"
      padded={false}
      aria-labelledby="overview-kyc-title"
      className="flex min-w-0 flex-col p-5 sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span
          className={cx(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
            toneOf("emerald")
          )}
        >
          <ShieldCheck className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="overview-kyc-title" className={type.h2}>
            KYC status
          </h2>
          <p className={cx(type.muted, "mt-0.5")}>
            {initialLoading
              ? "Loading submissions"
              : `${formatAmount(sum)} ${sum === 1 ? "submission" : "submissions"}`}
          </p>
        </div>
      </div>

      {initialLoading ? (
        <div className="mt-5 space-y-4">
          <Skeleton className="h-2 w-full" />
          <div className="grid grid-cols-3 gap-2">
            <Skeleton className="h-[68px]" />
            <Skeleton className="h-[68px]" />
            <Skeleton className="h-[68px]" />
          </div>
          <Skeleton className="h-12 w-full" />
        </div>
      ) : (
        <div className={cx(transitions.base, refreshing && "opacity-60")}>
          {/* Thin segmented bar: the figures sit in the list right below it. */}
          <div role="img" aria-label={barLabel} className="mt-5 flex h-2 w-full gap-0.5">
            {sum === 0 ? (
              <span className="h-2 w-full rounded-full bg-slate-100" />
            ) : (
              KYC_PARTS.filter((p) => counts[p.key] > 0).map((p) => (
                <span
                  key={p.key}
                  className={cx("h-2 min-w-[6px] rounded-full", p.bar)}
                  style={{ flexGrow: counts[p.key], flexBasis: 0 }}
                />
              ))
            )}
          </div>

          <dl className="mt-4 grid grid-cols-3 gap-2">
            {KYC_PARTS.map((p) => {
              const Icon = p.icon;
              return (
                <div key={p.key} className={cx(surface.inset, "min-w-0 px-2.5 py-2.5 sm:px-3")}>
                  <dt className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs font-medium text-slate-600">
                    <Icon className={cx("h-3.5 w-3.5 shrink-0", p.ink)} aria-hidden="true" />
                    <span>{p.label}</span>
                  </dt>
                  <dd className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                    {formatAmount(counts[p.key])}
                  </dd>
                  <dd className="text-[11px] tabular-nums text-slate-500">
                    {percent(counts[p.key], sum)}%
                  </dd>
                </div>
              );
            })}
          </dl>

          <div className="mt-5 border-t border-slate-200/80 pt-4">
            <div className="flex items-baseline justify-between gap-3">
              <p id="overview-activation-label" className="text-sm font-medium text-slate-700">
                Activation rate
              </p>
              <p className="text-sm font-bold tabular-nums text-slate-900">{activationRate}%</p>
            </div>
            <div
              role="meter"
              aria-labelledby="overview-activation-label"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={activationRate}
              aria-valuetext={`${activationRate}%, ${formatAmount(activated)} of ${formatAmount(totalUsers)} users`}
              className="mt-2 h-2 w-full overflow-hidden rounded-full bg-orange-100"
            >
              <div
                className={cx(
                  "h-full rounded-full bg-brand-primary",
                  "transition-[width] duration-[250ms] ease-out motion-reduce:transition-none"
                )}
                style={{ width: `${activationRate}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              {formatAmount(activated)} of {formatAmount(totalUsers)} users activated
            </p>
          </div>
        </div>
      )}

      <div className="mt-auto pt-5">
        <Button
          as={Link}
          to="/admin/kyc"
          variant="outline"
          iconRight={ArrowRight}
          className="w-full"
        >
          Review KYC
          {counts.pending > 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-800">
              {formatAmount(counts.pending)} waiting
            </span>
          )}
        </Button>
      </div>
    </Card>
  );
}

/* ------------------------------- the section ------------------------------ */

const DOT_GRID = {
  backgroundImage: "radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)",
  backgroundSize: "18px 18px",
  maskImage: "linear-gradient(to bottom, rgba(0,0,0,0.9), transparent 80%)",
  WebkitMaskImage: "linear-gradient(to bottom, rgba(0,0,0,0.9), transparent 80%)",
};

const NO_USERS = [];

export default function AdminOverview({ users = NO_USERS, kycStats, loading = false, onRefresh }) {
  const reduceMotion = usePrefersReducedMotion();
  const list = useMemo(() => (Array.isArray(users) ? users : []), [users]);
  /* Skeletons only on the first load; a refresh keeps the last numbers on
     screen, dimmed, so nothing jumps. */
  const initialLoading = loading && list.length === 0;
  const refreshing = loading && list.length > 0;

  const [updatedAt, setUpdatedAt] = useState(null);
  useEffect(() => {
    if (!loading) setUpdatedAt(new Date());
  }, [loading]);

  const stats = useMemo(() => {
    const days = buildDailySeries(list, DAY_COUNT);
    const activated = list.filter((u) => u?.activationDate).length;
    const kycFromUsers = list.filter((u) => u?.kycApprovedDate).length;

    const pending = Number(kycStats?.pending) || 0;
    const approvedStat = Number(kycStats?.approved) || 0;
    const rejected = Number(kycStats?.rejected) || 0;
    const statsTotal = Number(kycStats?.total) || 0;
    /* The stats endpoint starts at all zeros; until it answers, the approved
       count falls back to the users that carry a kycApprovedDate. */
    const statsReady = pending + approvedStat + rejected + statsTotal > 0;
    const approved = statsReady ? approvedStat : kycFromUsers;
    const kycSubmitted = statsReady
      ? Math.max(statsTotal, pending + approvedStat + rejected)
      : approved;

    return {
      days,
      total: list.length,
      activated,
      kyc: { pending, approved, rejected: statsReady ? rejected : 0 },
      kycSubmitted,
      last7: sumOf(days.slice(-7), "signups"),
      prev7: sumOf(days.slice(0, DAY_COUNT - 7), "signups"),
      today: days[days.length - 1],
      totals: { signups: sumOf(days, "signups"), activations: sumOf(days, "activations") },
    };
  }, [list, kycStats]);

  const now = new Date();
  const greeting = greetingFor(now.getHours());
  const dateLabel = now.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const { total, activated, kyc, kycSubmitted, last7, prev7, today } = stats;

  const tiles = [
    {
      id: "total",
      label: "Total users",
      value: total,
      icon: Users,
      tone: "blue",
      hint: `${formatAmount(Math.max(total - activated, 0))} not activated yet`,
      className: "col-span-2 lg:col-span-1",
    },
    {
      id: "activated",
      label: "Activated",
      value: activated,
      icon: Zap,
      tone: "indigo",
      hint: `${percent(activated, total)}% of all users`,
    },
    {
      id: "kyc-approved",
      label: "KYC approved",
      value: kyc.approved,
      icon: ShieldCheck,
      tone: "emerald",
      hint: kycSubmitted > 0 ? `of ${formatAmount(kycSubmitted)} submitted` : "Verified accounts",
    },
    {
      id: "kyc-pending",
      label: "KYC pending",
      value: kyc.pending,
      icon: Clock,
      tone: kyc.pending > 0 ? "amber" : "slate",
      to: "/admin/kyc",
      attention: kyc.pending > 0,
      hint:
        kyc.pending > 0 ? (
          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
            Waiting for review
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </span>
        ) : (
          <span className="inline-flex items-center gap-1">
            All caught up
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </span>
        ),
    },
    {
      id: "new-7d",
      label: "New users, 7 days",
      value: last7,
      icon: UserPlus,
      tone: "orange",
      hint: <Delta current={last7} previous={prev7} />,
    },
  ];

  const updatedText = loading
    ? "Refreshing…"
    : updatedAt
      ? `Updated ${updatedAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`
      : "";

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="relative">
        <header className="relative overflow-hidden rounded-2xl bg-slate-950 px-5 pb-16 pt-6 text-white ring-1 ring-inset ring-white/10 sm:px-8 sm:pb-20 sm:pt-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-32 h-80 w-80 rounded-full bg-brand-primary/30 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-40 left-1/4 h-72 w-72 rounded-full bg-orange-500/10 blur-3xl"
          />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={DOT_GRID} />

          <div className="relative flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-primary" aria-hidden="true" />
                Admin console
              </p>
              <h1 className="mt-2 text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl">
                Dashboard
              </h1>
              <p className="mt-1.5 text-sm text-slate-300">
                {greeting}
                <span className="text-slate-400" aria-hidden="true">
                  {" · "}
                </span>
                <span className="text-slate-400">{dateLabel}</span>
              </p>
              <ul className="mt-5 flex flex-wrap gap-2" aria-label="Today so far">
                <HeroChip
                  icon={UserPlus}
                  iconClass="text-orange-300"
                  value={today?.signups ?? 0}
                  label={today?.signups === 1 ? "sign-up today" : "sign-ups today"}
                  initialLoading={initialLoading}
                />
                <HeroChip
                  icon={Zap}
                  iconClass="text-indigo-300"
                  value={today?.activations ?? 0}
                  label={today?.activations === 1 ? "activation today" : "activations today"}
                  initialLoading={initialLoading}
                />
              </ul>
            </div>

            {onRefresh && (
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <button
                  type="button"
                  /* Stays focusable while loading (aria-disabled, not disabled)
                     so keyboard focus is not dropped mid-refresh. */
                  onClick={loading ? undefined : onRefresh}
                  aria-disabled={loading || undefined}
                  aria-busy={loading || undefined}
                  className={cx(
                    "inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2 text-sm font-semibold text-white",
                    "hover:border-white/25 hover:bg-white/10 aria-disabled:cursor-progress",
                    transitions.base,
                    focusRingOnDark
                  )}
                >
                  <RefreshCw
                    className={cx("h-4 w-4 shrink-0", loading && "animate-spin motion-reduce:animate-none")}
                    aria-hidden="true"
                  />
                  Refresh
                </button>
                <p role="status" className="whitespace-nowrap text-[11px] text-slate-400">
                  {updatedText}
                </p>
              </div>
            )}
          </div>
        </header>

        {/* KPI tiles float over the hero's lower edge. */}
        <div
          aria-busy={loading || undefined}
          className={cx(
            "relative -mt-10 grid grid-cols-2 gap-3 px-2 sm:-mt-12 sm:gap-4 sm:px-4 lg:grid-cols-5 lg:px-5",
            transitions.base,
            refreshing && "opacity-80"
          )}
        >
          {tiles.map(({ id, ...tile }) => (
            <KpiTile
              key={id}
              {...tile}
              initialLoading={initialLoading}
              reduceMotion={reduceMotion}
            />
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-3">
        <OverviewGrowthCard
          days={stats.days}
          totals={stats.totals}
          initialLoading={initialLoading}
          refreshing={refreshing}
          reduceMotion={reduceMotion}
        />
        <KycCard
          counts={kyc}
          activated={activated}
          totalUsers={total}
          initialLoading={initialLoading}
          refreshing={refreshing}
        />
      </div>
    </div>
  );
}
