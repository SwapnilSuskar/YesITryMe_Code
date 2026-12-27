import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from "chart.js";
import { TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { Bar } from "react-chartjs-2";
import {
  cx,
  focusRing,
  formatAmount,
  toneOf,
  transitions,
  type,
} from "../../../design/tokens";
import { Card, Skeleton } from "../../UI";

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

/**
 * "Growth, last 14 days": daily new sign-ups vs daily activations as grouped
 * thin columns. Part of AdminOverview; the day buckets are computed there.
 *
 * Series colours were run through the dataviz validator against the white
 * card surface (`validate_palette.js "#FF4E00,#4f46e5" --mode light
 * --surface "#ffffff"`): every check passes, worst adjacent CVD dE 32.5,
 * normal-vision dE 42.3, both marks >= 3:1. Text never wears these colours;
 * the swatch beside the text carries identity.
 */
export const GROWTH_SERIES = [
  {
    key: "signups",
    label: "New sign-ups",
    color: "#FF4E00", // brand-primary
    hover: "#CC3E00", // brand-deep
  },
  {
    key: "activations",
    label: "Activations",
    color: "#4f46e5", // indigo-600
    hover: "#4338ca", // indigo-700
  },
];

const FONT = "Inter, ui-sans-serif, system-ui, sans-serif";
const INK_MUTED = "#64748b"; // slate-500
const GRID = "#f1f5f9"; // slate-100
const BASELINE = "#e2e8f0"; // slate-200
const TIP_WIDTH = 168;

function ViewToggle({ view, onChange }) {
  const options = [
    { id: "chart", label: "Chart" },
    { id: "table", label: "Table" },
  ];
  return (
    <div
      role="group"
      aria-label="Show growth as"
      className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-0.5"
    >
      {options.map((o) => {
        const on = view === o.id;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.id)}
            className={cx(
              "rounded-lg px-3 py-1 text-xs font-semibold",
              transitions.fast,
              focusRing,
              on
                ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export default function OverviewGrowthCard({
  days,
  totals,
  initialLoading,
  refreshing,
  reduceMotion,
}) {
  const [view, setView] = useState("chart");
  const [tip, setTip] = useState(null);

  const data = useMemo(
    () => ({
      labels: days.map((d) => d.label),
      datasets: GROWTH_SERIES.map((s) => ({
        label: s.label,
        data: days.map((d) => d[s.key]),
        backgroundColor: s.color,
        hoverBackgroundColor: s.hover,
        /* A 1px surface-white edge on each side of every column: two touching
           columns read as two marks through a constant 2px gap. */
        borderColor: "#ffffff",
        hoverBorderColor: "#ffffff",
        borderWidth: { top: 0, right: 1, bottom: 0, left: 1 },
        /* 4px rounded data-end; borderSkipped keeps the baseline end square. */
        borderRadius: 4,
        borderSkipped: "start",
        barPercentage: 1,
        categoryPercentage: 0.62,
        maxBarThickness: 26,
      })),
    }),
    [days]
  );

  const options = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: reduceMotion ? false : { duration: 250, easing: "easeOutQuart" },
      interaction: { mode: "index", intersect: false },
      layout: { padding: { top: 6 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: false,
          external: ({ chart, tooltip }) => {
            if (!tooltip || tooltip.opacity === 0) {
              setTip(null);
              return;
            }
            const index = tooltip.dataPoints?.[0]?.dataIndex;
            if (index === undefined) return;
            const x = Math.round(tooltip.caretX);
            const width = chart.width;
            const top = Math.round(chart.chartArea?.top ?? 0);
            setTip((prev) =>
              prev && prev.index === index && prev.x === x && prev.width === width
                ? prev
                : { index, x, width, top }
            );
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { color: BASELINE },
          ticks: {
            color: INK_MUTED,
            font: { family: FONT, size: 11 },
            maxRotation: 0,
            autoSkip: true,
            autoSkipPadding: 14,
          },
        },
        y: {
          beginAtZero: true,
          suggestedMax: 4,
          border: { display: false },
          grid: { color: GRID, drawTicks: false },
          ticks: {
            color: INK_MUTED,
            font: { family: FONT, size: 11 },
            precision: 0,
            maxTicksLimit: 5,
            padding: 8,
          },
        },
      },
    }),
    [reduceMotion]
  );

  const first = days[0];
  const last = days[days.length - 1];
  const empty = totals.signups === 0 && totals.activations === 0;
  const peak = days.reduce(
    (best, d) => (d.signups > (best?.signups ?? -1) ? d : best),
    null
  );

  const summary =
    first && last
      ? `Column chart of daily new sign-ups and activations from ${first.label} to ${last.label}. ` +
        `${formatAmount(totals.signups)} sign-ups and ${formatAmount(totals.activations)} activations in total.` +
        (peak && peak.signups > 0
          ? ` Busiest day: ${peak.fullLabel} with ${formatAmount(peak.signups)} sign-ups.`
          : "")
      : "Daily new sign-ups and activations";

  const tipDay = tip ? days[tip.index] : null;
  const tipStyle = tip
    ? tip.x > tip.width / 2
      ? { right: Math.max(0, Math.min(tip.width - tip.x + 14, tip.width - TIP_WIDTH)), top: tip.top }
      : { left: Math.max(0, Math.min(tip.x + 14, tip.width - TIP_WIDTH)), top: tip.top }
    : null;

  return (
    <Card
      as="section"
      padded={false}
      aria-labelledby="overview-growth-title"
      className="flex min-w-0 flex-col p-5 sm:p-6 lg:col-span-2"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cx(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
              toneOf("orange")
            )}
          >
            <TrendingUp className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="overview-growth-title" className={type.h2}>
              Growth, last 14 days
            </h2>
            <p className={cx(type.muted, "mt-0.5")}>
              New sign-ups and activations per day
            </p>
          </div>
        </div>
        <ViewToggle view={view} onChange={setView} />
      </div>

      {/* Legend: a swatch that mirrors the mark, the series name, its total. */}
      <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3">
        {GROWTH_SERIES.map((s) => (
          <div key={s.key} className="min-w-0">
            <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                style={{ backgroundColor: s.color }}
                aria-hidden="true"
              />
              {s.label}
            </dt>
            <dd className="mt-1">
              {initialLoading ? (
                <Skeleton className="h-7 w-16" />
              ) : (
                <span className="text-2xl font-bold tracking-tight tabular-nums text-slate-900">
                  {formatAmount(totals[s.key])}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>

      {initialLoading ? (
        <Skeleton className="mt-5 h-64 w-full" />
      ) : (
        <>
          {view === "chart" && (
            <div
              role="img"
              aria-label={summary}
              className={cx(
                "relative mt-5 h-64 w-full",
                transitions.base,
                refreshing && "opacity-60"
              )}
            >
              <Bar data={data} options={options} />
              {empty && (
                <p className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-slate-500">
                  No sign-ups or activations in the last 14 days
                </p>
              )}
              {tipDay && tipStyle && (
                <div
                  aria-hidden="true"
                  style={{ ...tipStyle, width: TIP_WIDTH }}
                  className="pointer-events-none absolute z-10 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.06),0_12px_28px_-12px_rgba(15,23,42,0.35)]"
                >
                  <p className="text-[11px] font-semibold text-slate-500">
                    {tipDay.fullLabel}
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {GROWTH_SERIES.map((s) => (
                      <li key={s.key} className="flex items-center gap-2 text-xs">
                        <span
                          className="h-0.5 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: s.color }}
                        />
                        <span className="font-semibold tabular-nums text-slate-900">
                          {formatAmount(tipDay[s.key])}
                        </span>
                        <span className="truncate text-slate-500">{s.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* The chart's table twin: visible in Table view, screen-reader only
              in Chart view, so every value is reachable without hovering. */}
          <div
            className={cx(
              view === "table" ? "mt-5 overflow-x-auto" : "sr-only",
              refreshing && view === "table" && "opacity-60"
            )}
          >
            <table className="w-full min-w-[18rem] border-collapse text-left">
              <caption className="sr-only">
                Daily new sign-ups and activations, last 14 days
              </caption>
              <thead>
                <tr className="border-b border-slate-200">
                  <th scope="col" className={cx(type.tableHead, "py-2 pr-4")}>
                    Day
                  </th>
                  {GROWTH_SERIES.map((s) => (
                    <th
                      key={s.key}
                      scope="col"
                      className={cx(type.tableHead, "py-2 pl-4 text-right")}
                    >
                      {s.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {days.map((d) => (
                  <tr key={d.key}>
                    <th
                      scope="row"
                      className="whitespace-nowrap py-2 pr-4 text-sm font-medium text-slate-700"
                    >
                      {d.fullLabel}
                    </th>
                    {GROWTH_SERIES.map((s) => (
                      <td
                        key={s.key}
                        className="py-2 pl-4 text-right text-sm tabular-nums text-slate-900"
                      >
                        {formatAmount(d[s.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200">
                  <th scope="row" className="py-2 pr-4 text-sm font-semibold text-slate-900">
                    Total
                  </th>
                  {GROWTH_SERIES.map((s) => (
                    <td
                      key={s.key}
                      className="py-2 pl-4 text-right text-sm font-semibold tabular-nums text-slate-900"
                    >
                      {formatAmount(totals[s.key])}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}
