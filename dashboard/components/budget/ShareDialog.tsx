"use client";
import { useEffect, useState, useTransition } from "react";
import { listShares, shareBudget, unshareBudget, type Share } from "@/app/budget/actions";

/** Share this budget with people outside the full dashboard: view only, or view and edit. */
export default function ShareDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const [shares, setShares] = useState<Share[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const reload = () => listShares(id).then(setShares).catch((e: Error) => setError(e.message));
  useEffect(() => { reload(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = (f: FormData) => start(async () => {
    setError(null);
    const r = await shareBudget(id, String(f.get("email") ?? ""), String(f.get("name") ?? ""), f.get("perm") === "edit");
    if (!r.ok) setError(r.error ?? "Couldn't share.");
    else { (document.getElementById("pb-share-form") as HTMLFormElement | null)?.reset(); await reload(); }
  });
  const change = (s: Share, canEdit: boolean) => start(async () => { await shareBudget(id, s.email, s.name ?? "", canEdit); await reload(); });
  const remove = (s: Share) => start(async () => { await unshareBudget(id, s.email); await reload(); });

  return (
    <div className="pb-modal-bg" onClick={onClose}>
      <div className="pb-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Share this budget</h2>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>They sign in at prodbudget.paragraphfilms.com with a code sent to their email, and see only the budgets you share with them.</p>
        {shares === null ? <p className="muted">Loading…</p> : shares.length ? (
          <div className="pb-share-list">
            {shares.map((s) => (
              <div key={s.email} className="pb-share-row">
                <span className="who">{s.name ? <><b>{s.name}</b> <span className="muted">{s.email}</span></> : s.email}</span>
                <select className="pb-input" value={s.can_edit ? "edit" : "view"} disabled={pending} onChange={(e) => change(s, e.target.value === "edit")} aria-label={`Access for ${s.email}`}>
                  <option value="view">Can view</option>
                  <option value="edit">Can edit</option>
                </select>
                <button className="pb-btn sm" disabled={pending} onClick={() => remove(s)}>Remove</button>
              </div>
            ))}
          </div>
        ) : <p className="muted" style={{ margin: 0 }}>Not shared with anyone yet.</p>}
        <form id="pb-share-form" action={add} className="pb-share-add">
          <input className="pb-input" name="name" placeholder="Name" aria-label="Name" />
          <input className="pb-input" name="email" type="email" required placeholder="Email" aria-label="Email" />
          <select className="pb-input" name="perm" defaultValue="view" aria-label="Access">
            <option value="view">Can view</option>
            <option value="edit">Can edit</option>
          </select>
          <button className="pb-btn dark" disabled={pending}>Share</button>
        </form>
        {error ? <div className="pb-err">{error}</div> : null}
        <div style={{ display: "flex", justifyContent: "flex-end" }}><button className="pb-btn" onClick={onClose}>Done</button></div>
      </div>
    </div>
  );
}
