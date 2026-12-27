import { useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  SearchX,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  badge,
  chip,
  control,
  cx,
  focusRing,
  surface,
  toneOf,
  transitions,
  type,
} from '../../../design/tokens';
import { Button, ConfirmDialog, DataTable, EmptyState, StatusBadge } from '../../UI';

/**
 * The member list on the admin home page: search, a paged table, inline Edit /
 * Delete actions and the delete confirmation.
 *
 *   <AdminUsersTable
 *     users={users} loading={loading} error={error} onRetry={fetchUsers}
 *     onEdit={(user) => openEditModal(user)}
 *     onDelete={(userId) => api.delete(...).then(fetchUsers)}
 *   />
 *
 * Search and paging are client-side over `users`. `onDelete` is awaited from
 * inside the confirm dialog, so the dialog is the only confirmation step: it
 * shows a busy button while the promise is pending, closes when it resolves and
 * keeps itself open with the error when it rejects.
 */

const PAGE_SIZE = 10;
const MAX_PAGE_BUTTONS = 5;

/* DataTable draws its own card. Here it sits inside one card together with the
   pagination footer, so its own frame is switched off. `!` because the token
   string already sets these and Tailwind resolves conflicts by stylesheet order. */
const FLAT_TABLE = '!rounded-none !border-0 !shadow-none';

const iconAction = cx(
  'inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500',
  transitions.fast,
  focusRing
);
const editAction = cx(iconAction, 'hover:bg-slate-100 hover:text-slate-900');
const deleteAction = cx(iconAction, 'hover:bg-red-50 hover:text-red-700');

/* Own box, chip colours: chip.base's rounded-full / px-3.5 / text-sm would win
   over smaller overrides by stylesheet order, so only chip.on / chip.off (which
   are colour-only) are reused. Same height as the h-8 Previous / Next buttons. */
const pageButton = cx(
  'inline-flex h-8 min-w-[2rem] shrink-0 items-center justify-center rounded-xl border px-2.5 text-xs font-semibold tabular-nums',
  transitions.base,
  focusRing
);

/* --------------------------------- helpers -------------------------------- */

const fullName = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim();

const displayName = (u) => fullName(u) || u?.userId || 'this member';

function initialsOf(u) {
  const first = String(u?.firstName || '').trim().charAt(0);
  const last = String(u?.lastName || '').trim().charAt(0);
  return (first + last || String(u?.email || '').charAt(0) || 'U').toUpperCase();
}

const formatCount = (n) => Number(n || 0).toLocaleString('en-IN');

function formatDate(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function matchesQuery(u, q) {
  return [u?.firstName, u?.lastName, fullName(u), u?.email, u?.mobile, u?.userId].some(
    (value) => value != null && String(value).toLowerCase().includes(q)
  );
}

/** Same window as before: at most five page numbers, centred on the current page. */
function pageWindow(current, total) {
  const count = Math.min(MAX_PAGE_BUTTONS, total);
  return Array.from({ length: count }, (_, i) => {
    if (total <= MAX_PAGE_BUTTONS || current <= 3) return i + 1;
    if (current >= total - 2) return total - MAX_PAGE_BUTTONS + 1 + i;
    return current - 2 + i;
  });
}

/** The API's own message first; axios' generic "status code 500" text never. */
function deleteErrorMessage(err) {
  const fromApi = err?.response?.data?.message;
  if (fromApi) return String(fromApi);
  if (typeof err === 'string' && err.trim()) return err;
  const own = err instanceof Error ? err.message : '';
  if (own && !/status code|network error/i.test(own)) return own;
  return "Couldn't delete this member. Please try again.";
}

/* ------------------------------- sub-parts -------------------------------- */

function MemberAvatar({ user }) {
  const src = typeof user?.imageUrl === 'string' ? user.imageUrl.trim() : '';
  /* Remember which URL failed, so a new photo URL gets its own chance. */
  const [brokenSrc, setBrokenSrc] = useState('');
  const box = 'flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full';

  if (src && src !== brokenSrc) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setBrokenSrc(src)}
        className={cx(box, 'bg-slate-100 object-cover ring-1 ring-slate-200')}
      />
    );
  }

  return (
    <span aria-hidden="true" className={cx(box, toneOf('orange'), 'text-xs font-semibold')}>
      {initialsOf(user)}
    </span>
  );
}

function Dash() {
  return <span className="text-slate-500">—</span>;
}

function LoadError({ message, onRetry }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-4 rounded-2xl border border-red-200 bg-red-50 p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-red-700 ring-1 ring-inset ring-red-200">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-red-800">Couldn't load members</p>
          <p className="mt-0.5 break-words text-sm text-red-700">{message}</p>
        </div>
      </div>
      {typeof onRetry === 'function' ? (
        <Button
          variant="outline"
          size="sm"
          icon={RefreshCw}
          onClick={() => onRetry()}
          className="h-8 shrink-0"
        >
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/* -------------------------------- component ------------------------------- */

export default function AdminUsersTable({
  users = [],
  loading = false,
  error = '',
  onRetry,
  onEdit,
  onDelete,
}) {
  const headingId = useId();
  const searchId = useId();
  const searchRef = useRef(null);

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const list = useMemo(() => (Array.isArray(users) ? users.filter(Boolean) : []), [users]);
  const query = search.trim().toLowerCase();

  const filtered = useMemo(
    () => (query ? list.filter((u) => matchesQuery(u, query)) : list),
    [list, query]
  );

  /* Clamped rather than reset, so deleting the last row of the last page lands
     on the new last page instead of an empty one. */
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(Math.max(page, 1), totalPages);
  const firstIndex = (currentPage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(firstIndex, firstIndex + PAGE_SIZE);
  const lastIndex = firstIndex + pageRows.length;
  const pages = pageWindow(currentPage, totalPages);

  const updateSearch = (value) => {
    setSearch(value);
    setPage(1);
  };

  const clearSearch = () => {
    updateSearch('');
    if (searchRef.current) searchRef.current.focus();
  };

  /* ------------------------------ delete flow ----------------------------- */

  const openDelete = (user) => {
    setDeleteError('');
    setPendingDelete(user);
  };

  const closeDelete = () => {
    if (deleting) return;
    setPendingDelete(null);
    setDeleteError('');
  };

  const confirmDelete = async () => {
    if (!pendingDelete || deleting) return;
    if (typeof onDelete !== 'function') {
      setDeleteError('Deleting members is not available here.');
      return;
    }
    setDeleting(true);
    setDeleteError('');
    try {
      await onDelete(pendingDelete._id);
      setPendingDelete(null);
    } catch (err) {
      setDeleteError(deleteErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  /* -------------------------------- columns ------------------------------- */

  const columns = [
    {
      key: 'member',
      header: 'Member',
      render: (u) => {
        const name = fullName(u) || 'Unnamed member';
        return (
          <div className="flex min-w-[13rem] items-center gap-3">
            <MemberAvatar user={u} />
            <div className="min-w-0">
              <p className="max-w-[16rem] truncate font-semibold text-slate-900" title={name}>
                {name}
              </p>
              {u.email ? (
                <p className="max-w-[16rem] truncate text-xs text-slate-500" title={u.email}>
                  {u.email}
                </p>
              ) : null}
            </div>
          </div>
        );
      },
    },
    {
      key: 'userId',
      header: 'User ID',
      render: (u) =>
        u.userId ? (
          <span className="whitespace-nowrap font-mono text-xs text-slate-700">{u.userId}</span>
        ) : (
          <Dash />
        ),
    },
    {
      key: 'mobile',
      header: 'Mobile',
      render: (u) =>
        u.mobile ? <span className="whitespace-nowrap tabular-nums">{u.mobile}</span> : <Dash />,
    },
    {
      key: 'mlmLevel',
      header: 'Level',
      render: (u) =>
        u.mlmLevel ? (
          <span className={cx(badge.neutral, 'whitespace-nowrap')}>{u.mlmLevel}</span>
        ) : (
          <Dash />
        ),
    },
    {
      key: 'sponsorMobile',
      header: 'Sponsor mobile',
      render: (u) =>
        u.sponsorMobile ? (
          <span className="whitespace-nowrap tabular-nums">{u.sponsorMobile}</span>
        ) : (
          <Dash />
        ),
    },
    {
      key: 'createdAt',
      header: 'Registered',
      render: (u) => {
        const date = formatDate(u.createdAt);
        return date ? <span className="whitespace-nowrap tabular-nums">{date}</span> : <Dash />;
      },
    },
    {
      key: 'activation',
      header: 'Activation',
      render: (u) => {
        if (!u.activationDate) {
          return (
            <StatusBadge
              status="inactive"
              label="Not activated"
              className="whitespace-nowrap normal-case"
            />
          );
        }
        const date = formatDate(u.activationDate);
        return (
          <div className="flex flex-col items-start gap-1">
            <StatusBadge status="active" label="Active" />
            {date ? (
              <span className="whitespace-nowrap text-xs tabular-nums text-slate-500">{date}</span>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      className: 'whitespace-nowrap',
      render: (u) => {
        const name = displayName(u);
        return (
          <div className="flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => (typeof onEdit === 'function' ? onEdit(u) : undefined)}
              aria-label={`Edit ${name}`}
              title="Edit member"
              className={editAction}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => openDelete(u)}
              aria-label={`Delete ${name}`}
              title="Delete member"
              className={deleteAction}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        );
      },
    },
  ];

  /* --------------------------------- body --------------------------------- */

  const firstLoad = loading && list.length === 0;
  const refreshing = loading && list.length > 0;

  let body;
  if (error && !loading) {
    body = <LoadError message={error} onRetry={onRetry} />;
  } else if (firstLoad) {
    body = (
      <div className={cx(surface.card, 'overflow-hidden')}>
        <DataTable
          columns={columns}
          rows={[]}
          loading
          skeletonRows={8}
          caption="Members, loading"
          className={FLAT_TABLE}
        />
      </div>
    );
  } else if (filtered.length === 0) {
    body = (
      <div className={surface.card}>
        {query ? (
          <EmptyState
            icon={SearchX}
            title={`No members match “${search.trim()}”`}
            description="Try a first or last name, email, mobile number or user ID."
            action={
              <Button variant="outline" size="sm" icon={X} onClick={clearSearch} className="h-8">
                Clear search
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={Users}
            title="No members yet"
            description="New sign-ups will appear here as soon as they register."
          />
        )}
      </div>
    );
  } else {
    body = (
      <div className={cx(surface.card, 'overflow-hidden')}>
        <DataTable
          columns={columns}
          rows={pageRows}
          rowKey={(u, i) => u?._id ?? u?.userId ?? i}
          caption={`Members, page ${currentPage} of ${totalPages}`}
          className={cx(FLAT_TABLE, transitions.base, refreshing && 'opacity-60')}
          aria-busy={refreshing || undefined}
        />

        <div className="flex flex-col gap-3 border-t border-slate-200/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="text-sm tabular-nums text-slate-600">
            Showing{' '}
            <span className="font-semibold text-slate-900">
              {formatCount(firstIndex + 1)}–{formatCount(lastIndex)}
            </span>{' '}
            of <span className="font-semibold text-slate-900">{formatCount(filtered.length)}</span>
          </p>

          {totalPages > 1 ? (
            <nav
              aria-label="Members pagination"
              className="flex items-center justify-between gap-2 sm:justify-end"
            >
              <Button
                variant="outline"
                size="sm"
                icon={ChevronLeft}
                className="h-8"
                disabled={currentPage <= 1}
                onClick={() => setPage(currentPage - 1)}
              >
                Previous
              </Button>

              <span className="text-xs tabular-nums text-slate-500 sm:hidden">
                Page {currentPage} of {totalPages}
              </span>

              <ol className="hidden items-center gap-1 sm:flex">
                {pages.map((n) => {
                  const active = n === currentPage;
                  return (
                    <li key={n}>
                      <button
                        type="button"
                        onClick={() => setPage(n)}
                        aria-label={`Page ${n}`}
                        aria-current={active ? 'page' : undefined}
                        className={cx(pageButton, active ? chip.on : chip.off)}
                      >
                        {n}
                      </button>
                    </li>
                  );
                })}
              </ol>

              <Button
                variant="outline"
                size="sm"
                iconRight={ChevronRight}
                className="h-8"
                disabled={currentPage >= totalPages}
                onClick={() => setPage(currentPage + 1)}
              >
                Next
              </Button>
            </nav>
          ) : null}
        </div>
      </div>
    );
  }

  /* ------------------------------ count line ------------------------------ */

  let countLine = null;
  if (firstLoad) {
    countLine = 'Loading members…';
  } else if (!(error && list.length === 0)) {
    countLine = `${formatCount(list.length)} ${list.length === 1 ? 'member' : 'members'}`;
    if (query) countLine += ` · ${formatCount(filtered.length)} matching`;
  }

  const pending = pendingDelete;
  const pendingName = pending ? displayName(pending) : '';

  return (
    <section id="admin-users" aria-labelledby={headingId} className="scroll-mt-24">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 id={headingId} className={type.h2}>
            Users
          </h2>
          {countLine ? (
            <p
              className={cx(type.muted, 'mt-1 flex items-center gap-1.5 tabular-nums')}
              aria-live="polite"
            >
              <span>{countLine}</span>
              {refreshing ? (
                <span className="inline-flex items-center gap-1">
                  <span aria-hidden="true">·</span>
                  <Loader2
                    className="h-3 w-3 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  Refreshing
                </span>
              ) : null}
            </p>
          ) : null}
        </div>

        <div role="search" className="relative w-full sm:w-80">
          <label htmlFor={searchId} className="sr-only">
            Search members
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <input
            ref={searchRef}
            id={searchId}
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            value={search}
            onChange={(e) => updateSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && search) {
                e.preventDefault();
                updateSearch('');
              }
            }}
            placeholder="Search name, email, mobile or ID"
            className={cx(control.input, 'pl-10 pr-10')}
          />
          {search ? (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Clear search"
              title="Clear search"
              className={cx(
                'absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900',
                transitions.fast,
                focusRing
              )}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {body}

      <ConfirmDialog
        open={Boolean(pending)}
        onClose={closeDelete}
        onConfirm={confirmDelete}
        tone="danger"
        title={`Delete ${pendingName}?`}
        description="This can't be undone."
        confirmLabel={deleting ? 'Deleting…' : 'Delete member'}
        loading={deleting}
      >
        {pending ? (
          <div className={cx(surface.inset, 'mt-4 flex items-center gap-3 px-3 py-2.5')}>
            <MemberAvatar user={pending} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">
                {fullName(pending) || 'Unnamed member'}
              </p>
              <p className="truncate text-xs text-slate-500">
                {[pending.userId, pending.mobile, pending.email].filter(Boolean).join(' · ') ||
                  'No contact details'}
              </p>
            </div>
          </div>
        ) : null}

        {deleteError ? (
          <p
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{deleteError}</span>
          </p>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
