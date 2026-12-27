import { useEffect, useState } from "react";
import { History, MapPin, Plus, Search, Store } from "lucide-react";
import { Link } from "react-router-dom";
import api, { API_ENDPOINTS } from "../../config/api";
import { Modal } from "../UI";

const url = API_ENDPOINTS.franchises;
const field = "min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const button = "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50";
const primary = button + " bg-blue-700 text-white hover:bg-blue-800";
const secondary = button + " border border-slate-200 bg-white text-slate-700 hover:bg-slate-50";
const tones = { deleted: "bg-red-50 text-red-800", active: "bg-emerald-50 text-emerald-800", suspended: "bg-amber-50 text-amber-800", released: "bg-slate-100 text-slate-600" };
const actions = { deleted: "Delete", active: "Reactivate", suspended: "Suspend", released: "Release" };
const initial = { q: "", sort: "updated", status: "", page: 1 };
const displayDate = date => new Date(date).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const message = err => err.response?.data?.message || "Request failed. Check your connection and retry.";

function Assignment({ pin, mode, close, saved }) {
  const editing = mode === "edit";
  const transfer = mode === "transfer";
  const title = editing ? "Edit location" : transfer ? "Transfer franchise" : "Assign a franchise";
  const [key, setKey] = useState("");
  const [member, setMember] = useState(editing ? pin.owner || { userId: pin.userId } : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!member) {
        const { data } = await api.get(url + "/member", { params: { q: key.trim() } });
        if (transfer && data.data._id === pin.owner?._id) {
          setError("Select a different holder.");
          return;
        }
        setMember(data.data);
      } else {
        const form = new FormData(event.currentTarget);
        const location = { district: form.get("district"), state: form.get("state") };
        if (editing || transfer) {
          await api.patch(url + "/" + pin._id, { ...location, version: pin.__v, ...(transfer && { owner: member._id }) });
          saved("PIN " + pin._id + (editing ? " location updated." : " transferred to " + member.userId + "."));
          return;
        }
        const { data } = await api.post(url, { owner: member._id, pin: form.get("pin"), ...location });
        saved("PIN " + data.data._id + " assigned to " + member.userId + ".");
      }
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }

  return (
    <Modal open title={title} onClose={() => !busy && close()}>
      <form className="space-y-5" onSubmit={submit}>
        {transfer && <p className="rounded-xl bg-amber-50 p-3 text-sm">PIN {pin._id} will move from {pin.userId} to the selected user immediately. Its status will remain {pin.status}.</p>}
        {!member && <p className="text-sm text-slate-600">Choose an active, unblocked user account. Indian mobile numbers may include +91.</p>}
        {!member ? <label className="block text-sm font-semibold">User ID or mobile number
          <input required disabled={busy} value={key} maxLength={60} onChange={e => setKey(e.target.value)}
            className={field + " mt-2 w-full"} placeholder="YITM00000001 or 10-digit mobile" />
        </label> : <>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-blue-50 p-4">
            <div className="min-w-0 break-words"><b>{member.firstName} {member.lastName}</b><p className="text-sm text-slate-600">{member.userId}</p></div>
            {!editing && <button type="button" disabled={busy} className="text-sm font-semibold text-blue-700" onClick={() => { setMember(null); setError(""); }}>Change</button>}
          </div>
          <label className="block text-sm font-semibold">Indian PIN code
            <input required name="pin" inputMode="numeric" pattern="[1-9][0-9]{5}" title="Enter six digits, starting with 1–9" maxLength={6}
              className={field + " mt-2 w-full"} placeholder="411001" defaultValue={pin?._id} readOnly={!!pin} />
          </label>
          <label className="block text-sm font-semibold">District
            <input required name="district" minLength={2} maxLength={80} className={field + " mt-2 w-full"} placeholder="Pune" defaultValue={pin?.district} />
          </label>
          <label className="block text-sm font-semibold">State or union territory
            <input required name="state" minLength={2} maxLength={80} className={field + " mt-2 w-full"} placeholder="Maharashtra" defaultValue={pin?.state} />
          </label>
          <p className="text-sm text-slate-600">Each PIN can have only one holder. To change the PIN, release it and assign the correct one.</p>
        </>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={busy} className={secondary} onClick={close}>Cancel</button>
          <button disabled={busy} className={primary}>{busy ? "Please wait…" : !member ? "Find user" : editing ? "Save changes" : transfer ? "Confirm transfer" : "Assign franchise"}</button>
        </div>
      </form>
    </Modal>
  );
}

function HistoryPanel({ pin, close }) {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api.get(url + "/" + pin + "/history", { signal: c.signal })
      .then(res => setEvents(res.data.data))
      .catch(err => { if (!c.signal.aborted) setError(message(err)); });
    return () => c.abort();
  }, [pin]);
  return <Modal open title={"PIN " + pin + " history"} onClose={close}>
    {error || (!events ? "Loading history…" : <ol className="divide-y divide-slate-200">
      {events.map((event, i) => <li key={i} className="py-3 text-sm">
        <b className="capitalize">{event.action || (event.district ? "Assigned" : event.status === "active" ? "Reactivated" : event.status)}</b> · {event.userId}
        {event.district && <p>{event.district}, {event.state}</p>}
        <p className="mt-1 text-slate-500">{displayDate(event.at)} IST · {event.by}</p>
      </li>)}
    </ol>)}
  </Modal>;
}

export default function AdminFranchises() {
  const [filters, setFilters] = useState(initial);
  const [search, setSearch] = useState("");
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [changeError, setChangeError] = useState("");
  const { row, status, type } = dialog || {};
  const restoring = row?.status === "deleted";
  const action = restoring ? "Restore" : actions[status];

  useEffect(() => {
    const c = new AbortController();
    setList(null);
    setError("");
    api.get(url, { params: filters, signal: c.signal })
      .then(res => setList(res.data))
      .catch(err => { if (!c.signal.aborted) setError(message(err)); });
    return () => c.abort();
  }, [filters]);

  function saved(text) {
    setNotice(text);
    setDialog(null);
    setSearch("");
    setFilters({ ...initial });
  }
  async function change() {
    setBusy(true);
    setChangeError("");
    try {
      if (status === "deleted") {
        await api.delete(url + "/" + row._id, { data: { version: row.__v } });
      } else {
        await api.patch(url + "/" + row._id, { status, version: row.__v });
      }
      saved("PIN " + row._id + " is now " + status + ".");
    } catch (err) { setChangeError(message(err)); }
    finally { setBusy(false); }
  }
  const decide = (item, next) => { setChangeError(""); setDialog({ type: "change", row: item, status: next }); };
  return (
    <main className="min-h-screen bg-slate-50 px-4 pb-16 pt-28 text-slate-900">
      <div className="mx-auto max-w-6xl">
        <Link to="/admin" className="text-sm font-semibold text-blue-700">Back to admin</Link>
        <header className="my-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-3 text-3xl font-bold"><Store className="text-blue-700" /> Franchises</h1>
            <p className="mt-2 text-sm text-slate-600">One holder per PIN code. A user can manage several territories.</p>
          </div>
          <button className={primary} onClick={() => setDialog({ type: "assign" })}><Plus size={18} /> Assign franchise</button>
        </header>
        {notice && <p role="status" className="mb-4 rounded-xl bg-emerald-100 p-3 text-sm text-emerald-900">{notice}</p>}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <form className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-4" onSubmit={e => {
            e.preventDefault(); setNotice(""); setFilters({ ...filters, q: search.trim(), page: 1 });
          }}>
            <input aria-label="Search by PIN, user ID, mobile, district or state" placeholder="PIN, user ID, mobile, district or state" className={field + " w-full sm:w-80"}
              value={search} maxLength={60} onChange={e => setSearch(e.target.value)} />
            <select className={field} value={filters.status} aria-label="Filter status" onChange={e => {
              setNotice(""); setFilters({ ...filters, q: search.trim(), status: e.target.value, page: 1 });
            }}>
              <option value="">All except deleted</option><option value="deleted">Deleted</option><option value="active">Active</option>
              <option value="suspended">Suspended</option><option value="released">Released</option>
            </select>
            <select aria-label="Sort territories" className={field} value={filters.sort}
              onChange={e => setFilters({ ...filters, sort: e.target.value, page: 1 })}>
              <option value="updated">Recently updated</option>
              <option value="assigned">Recently assigned</option>
              <option value="pin">PIN ascending</option>
            </select>
            <button className={secondary}><Search size={16} /> Search</button>
            <button type="button" className={button + " text-blue-700"} onClick={() => saved("")}>Reset</button>
            {list && <span className="ml-auto text-sm text-slate-500">{list.total} PIN {list.total === 1 ? "code" : "codes"}</span>}
          </form>
          {error ? <p role="alert" className="p-8 text-red-700">{error} <button className="underline" onClick={() => setFilters({ ...filters })}>Retry</button></p>
            : !list ? <p className="p-8">Loading territories…</p>
            : !list.data.length ? <div className="px-4 py-16 text-center">
              <MapPin className="mx-auto mb-4 text-blue-600" size={32} />
              <h2 className="text-lg font-semibold">{filters.q || filters.status ? "No matching territories" : "No franchises assigned yet"}</h2>
              <p className="mt-1 text-sm text-slate-600">{filters.q || filters.status ? "Try another PIN, user ID or status." : "Choose Assign franchise to give a user their first PIN code."}</p>
            </div> : <ul className="divide-y divide-slate-200">
              {list.data.map(item => <li key={item._id} className="grid items-center gap-4 p-5 lg:grid-cols-3">
                <div className="break-words">
                  <b className="text-lg">{item._id}</b>
                  <span className={"ml-3 rounded-full px-2.5 py-1 text-xs font-semibold capitalize " + tones[item.status]}>{item.status}</span>
                  <p className="mt-1 text-sm text-slate-600">{item.district}, {item.state}</p>
                </div>
                <div className="break-words text-sm">
                  {item.status === "deleted" ? <b>Last holder · {item.userId}</b> : item.status === "released" ? <b>Available for assignment</b> : <>
                    <b>{item.owner ? item.owner.firstName + " " + item.owner.lastName : "Account unavailable"}</b>
                    <p>{item.userId}</p>
                    {item.owner && (!item.owner.isActive || item.owner.status === "blocked") && <p className="text-amber-800">Account unavailable</p>}
                  </>}
                  <p className="text-xs text-slate-500">{item.status === "deleted" ? "Deleted " + displayDate(item.updatedAt) : item.status === "released" ? "Released " + displayDate(item.updatedAt) : "Assigned " + displayDate(item.assignedAt)} IST</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                  <button aria-label={"History for " + item._id} title="History" className={secondary} onClick={() => setDialog({ type: "history", row: item })}><History size={17} /></button>
                  {item.status === "deleted" ? <button className={secondary} onClick={() => decide(item, "released")}>Restore</button> : item.status === "released" ? <button className={secondary} onClick={() => setDialog({ type: "assign", row: item })}>Reassign</button> : <>
                    <button className={secondary} onClick={() => setDialog({ type: "edit", row: item })}>Edit</button>
                    <button className={secondary} onClick={() => setDialog({ type: "transfer", row: item })}>Transfer</button>
                    <button className={secondary} onClick={() => decide(item, item.status === "active" ? "suspended" : "active")}>{item.status === "active" ? "Suspend" : "Reactivate"}</button>
                    <button className={button + " text-red-700 hover:bg-red-50"} onClick={() => decide(item, "released")}>Release</button>
                  </>}
                  {item.status !== "deleted" && <button className={button + " text-red-700 hover:bg-red-50"} onClick={() => decide(item, "deleted")}>Delete</button>}
                </div>
              </li>)}
            </ul>}
          {list?.total > 20 && <div className="flex items-center justify-end gap-3 border-t p-4 text-sm">
            <button className={secondary} disabled={filters.page === 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>Previous</button>
            {filters.page} / {Math.ceil(list.total / 20)}
            <button className={secondary} disabled={filters.page * 20 >= list.total} onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>Next</button>
          </div>}
        </section>
      </div>
      {["assign", "edit", "transfer"].includes(type) && <Assignment mode={type} pin={row} close={() => setDialog(null)} saved={saved} />}
      {type === "history" && <HistoryPanel pin={row._id} close={() => setDialog(null)} />}
      {type === "change" && <Modal open title={action + " PIN " + row._id + "?"} onClose={() => !busy && setDialog(null)}>
        <p>{restoring ? "This returns the PIN to the released list. It will have no current holder."
          : status === "deleted" ? "This ends any assignment and frees the PIN. History is retained. Restore it from Deleted until it is reassigned."
          : status === "released" ? "This removes the territory from " + row.userId + " and makes the PIN available for reassignment."
          : status === "active" ? "This restores the franchise for " + row.userId + "." : "The PIN stays reserved for " + row.userId + " while suspended."}</p>
        {changeError && <p role="alert" className="mt-3 text-red-700">{changeError}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button disabled={busy} className={secondary} onClick={() => setDialog(null)}>Cancel</button>
          <button disabled={busy} className={!restoring && ["released", "deleted"].includes(status) ? button + " bg-red-700 text-white" : primary} onClick={change}>{busy ? "Saving…" : action}</button>
        </div>
      </Modal>}
    </main>
  );
}
