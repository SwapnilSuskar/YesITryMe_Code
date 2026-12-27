import { ArrowDown, ChevronRight, Search, SearchX, X } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  cx,
  focusRing,
  status,
  toneOf,
  transitions,
  type,
} from "../../../design/tokens";
import { Button, Card, EmptyState, Input } from "../../UI";
import { ADMIN_TOOL_COUNT, ADMIN_TOOL_SECTIONS } from "./adminTools";

/**
 * The "Admin tools" launcher on /admin: every admin screen as one compact,
 * searchable grid, grouped by area. The tools themselves live in
 * ./adminTools.js, so adding a screen is one entry there.
 *
 *   <AdminToolsGrid kycPending={kycStats.pending} />
 */

/* The fixed navbar is h-14; admin pages start at pt-20. An in-page jump lands
   the target just below the bar instead of underneath it. */
const NAV_CLEARANCE = "5rem";

const normalize = (value) =>
  String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "");

/* Precomputed once: what each tile can be found by. */
const INDEXED_SECTIONS = ADMIN_TOOL_SECTIONS.map((section) => ({
  ...section,
  tools: section.tools.map((tool) => ({
    ...tool,
    haystack: normalize(
      [tool.title, tool.description, section.label, ...(tool.keywords || [])].join(" ")
    ),
  })),
}));

const SECTION_COUNT = ADMIN_TOOL_SECTIONS.length;

/** Every word of the query must appear somewhere in the tile's text. */
function filterSections(query) {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return INDEXED_SECTIONS;
  return INDEXED_SECTIONS.map((section) => ({
    ...section,
    tools: section.tools.filter((tool) =>
      terms.every((term) => tool.haystack.includes(term))
    ),
  })).filter((section) => section.tools.length > 0);
}

/* Native fragment navigation (so focus moves with the jump), plus a top margin
   on the target if it has none, so the fixed navbar does not cover it. */
function prepareAnchorJump(hash) {
  if (typeof document === "undefined" || !hash) return;
  const target = document.getElementById(hash.replace(/^#/, ""));
  if (!target) return;
  const margin = parseFloat(window.getComputedStyle(target).scrollMarginTop);
  if (!margin) target.style.scrollMarginTop = NAV_CLEARANCE;
}

const tileClass = cx(
  "group flex h-full min-w-0 items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3",
  "hover:border-slate-300 hover:bg-slate-50/80 hover:shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-14px_rgba(15,23,42,0.30)]",
  transitions.base,
  focusRing
);

const nudge = cx(
  "h-4 w-4 shrink-0 text-slate-400 group-hover:text-brand-deep group-focus-visible:text-brand-deep",
  transitions.base,
  "motion-reduce:transform-none"
);

function PendingPill({ count }) {
  const label = count > 99 ? "99+" : String(count);
  return (
    <span
      className={cx(status.pending, "shrink-0 tabular-nums")}
      aria-label={`${count} pending`}
      title={`${count} pending`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
      {label}
    </span>
  );
}

function ToolTile({ tool, kycPending }) {
  const Icon = tool.icon;
  const isAnchor = Boolean(tool.href);
  const pending = tool.badge === "kycPending" ? kycPending : 0;

  const content = (
    <>
      <span
        className={cx(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
          toneOf(tool.tone)
        )}
        aria-hidden="true"
      >
        {Icon ? <Icon className="h-5 w-5" /> : null}
      </span>

      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold leading-snug text-slate-900">
          {tool.title}
        </span>
        {/* No `block` here: display utilities are emitted after line-clamp and
            would cancel its display:-webkit-box. */}
        <span className={cx(type.muted, "mt-0.5 leading-snug line-clamp-2")}>
          {tool.description}
        </span>
      </span>

      {pending > 0 ? <PendingPill count={pending} /> : null}

      {isAnchor ? (
        <ArrowDown
          className={cx(nudge, "group-hover:translate-y-0.5 group-focus-visible:translate-y-0.5")}
          aria-hidden="true"
        />
      ) : (
        <ChevronRight
          className={cx(nudge, "group-hover:translate-x-0.5 group-focus-visible:translate-x-0.5")}
          aria-hidden="true"
        />
      )}
    </>
  );

  if (isAnchor) {
    return (
      <a
        href={tool.href}
        className={tileClass}
        onClick={() => prepareAnchorJump(tool.href)}
      >
        {content}
      </a>
    );
  }

  return (
    <Link to={tool.to} className={tileClass}>
      {content}
    </Link>
  );
}

const AdminToolsGrid = ({ kycPending = 0 }) => {
  const uid = useId();
  const titleId = `${uid}-title`;
  const inputRef = useRef(null);
  const [query, setQuery] = useState("");

  const pendingCount = Math.max(0, Number(kycPending) || 0);
  const trimmed = query.trim();
  const sections = useMemo(() => filterSections(trimmed), [trimmed]);
  const matchCount = sections.reduce((sum, s) => sum + s.tools.length, 0);

  const clearSearch = () => {
    setQuery("");
    inputRef.current?.focus();
  };

  const summary = trimmed
    ? `${matchCount} of ${ADMIN_TOOL_COUNT} tools match`
    : `${ADMIN_TOOL_COUNT} tools across ${SECTION_COUNT} areas`;

  return (
    <Card
      as="section"
      id="admin-tools"
      padded={false}
      aria-labelledby={titleId}
      className="scroll-mt-20"
    >
      <div className="flex flex-col gap-3 border-b border-slate-200/80 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6 sm:py-5">
        <div className="min-w-0">
          <h2 id={titleId} className={type.h2}>
            Admin tools
          </h2>
          <p className={cx(type.muted, "mt-0.5 tabular-nums")} aria-live="polite">
            {summary}
          </p>
        </div>

        <div role="search" className="w-full sm:w-72">
          <Input
            ref={inputRef}
            type="search"
            icon={Search}
            placeholder="Find a tool"
            aria-label="Find a tool"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && query) {
                event.preventDefault();
                setQuery("");
              }
            }}
            className="[&::-webkit-search-cancel-button]:appearance-none"
            trailing={
              query ? (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search"
                  className={cx(
                    "inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900",
                    transitions.fast,
                    focusRing
                  )}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null
            }
          />
        </div>
      </div>

      <div className="px-4 py-5 sm:px-6 sm:py-6">
        {sections.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="No tools match your search"
            description={`Nothing matches “${trimmed}”. Try a shorter word, like “wallet” or “KYC”.`}
            action={
              <Button variant="outline" size="sm" icon={X} onClick={clearSearch}>
                Clear search
              </Button>
            }
            className="py-10"
          />
        ) : (
          <div className="space-y-6 sm:space-y-7">
            {sections.map((section) => {
              const headingId = `${uid}-${section.id}`;
              return (
                <section key={section.id} aria-labelledby={headingId}>
                  <div className="mb-3 flex items-center gap-2.5">
                    <h3 id={headingId} className={type.eyebrow}>
                      {section.label}
                    </h3>
                    <span
                      className="rounded-full bg-slate-100 px-1.5 py-px text-[11px] font-semibold tabular-nums text-slate-600"
                      aria-hidden="true"
                    >
                      {section.tools.length}
                    </span>
                    <span className="h-px flex-1 bg-slate-200/80" aria-hidden="true" />
                  </div>

                  {/* role="list" is not redundant in Safari: VoiceOver drops list
                      semantics once preflight sets list-style: none. */}
                  {/* eslint-disable-next-line jsx-a11y/no-redundant-roles */}
                  <ul
                    role="list"
                    className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3 xl:grid-cols-4"
                  >
                    {section.tools.map((tool) => (
                      <li key={tool.id} className="min-w-0">
                        <ToolTile tool={tool} kycPending={pendingCount} />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
};

export default AdminToolsGrid;
