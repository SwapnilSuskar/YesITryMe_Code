import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MapPin, Store } from "lucide-react";
import api, { API_ENDPOINTS } from "../../config/api";
import { useAuthStore } from "../../store/useAuthStore";

export default function MyFranchises() {
  const userId = useAuthStore(s => s.isAuthenticated && s.user?.userId);
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    setResult(null);
    api.get(API_ENDPOINTS.franchises + "/mine", { signal: controller.signal })
      .then(({ data }) => setResult({ userId, rows: data.data }))
      .catch(error => {
        if (!controller.signal.aborted) setResult({ userId, error: error.response?.data?.message || "Could not load your franchises." });
      });
    return () => controller.abort();
  }, [userId, retry]);

  return (
    <main className="min-h-screen bg-slate-50 px-4 pb-16 pt-28 text-slate-900">
      <div className="mx-auto max-w-4xl">
        <Link to="/dashboard" className="text-sm font-semibold text-blue-700">Back to dashboard</Link>
        <h1 className="mb-6 mt-4 flex items-center gap-3 text-3xl font-bold"><Store /> My franchises</h1>
        {!userId ? <Link className="text-blue-700 underline" to="/login">Sign in to view your territories</Link>
          : result?.userId !== userId ? <p>Loading territories…</p>
          : result.error ? <p role="alert">{result.error} <button className="underline" onClick={() => setRetry(n => n + 1)}>Retry</button></p>
          : !result.rows.length ? <p>No franchise PIN codes have been assigned to you.</p>
          : <div className="grid gap-4 sm:grid-cols-2">
            {result.rows.map(row => (
              <article key={row._id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-2xl font-bold"><MapPin className="text-blue-600" />{row._id}</h2>
                  <span className={row.status === "active" ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>
                    {row.status === "active" ? "Active" : "Suspended"}
                  </span>
                </div>
                <p className="mt-4 break-words">{row.district}, {row.state}</p>
                <p className="mt-1 text-sm text-slate-500">Assigned {new Date(row.assignedAt).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" })}</p>
              </article>
            ))}
          </div>}
      </div>
    </main>
  );
}
