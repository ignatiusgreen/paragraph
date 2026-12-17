"use client";
import { useState, useTransition } from "react";
import { archiveBudget, createBudget, deleteBudgetForever } from "@/app/budget/actions";
import { TEMPLATES } from "@/lib/budget/templates";
import { Icon } from "./icons";

export function NewBudgetButton() {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <button className="pb-btn dark" onClick={() => setOpen(true)}><Icon name="plus" /> New budget</button>
      {open ? (
        <div className="pb-modal-bg" onClick={() => setOpen(false)}>
          <form className="pb-modal" onClick={(e) => e.stopPropagation()} action={(f) => start(() => createBudget(f))}>
            <h2>New budget</h2>
            <label className="pb-field">Film or series title
              <input className="pb-input" name="title" placeholder="UNTITLED DOCUMENTARY" autoFocus />
            </label>
            <div style={{ display: "grid", gap: 8 }}>
              {TEMPLATES.map((t, i) => (
                <label key={t.id} className="pb-tpl">
                  <input type="radio" name="template" value={t.id} defaultChecked={i === 0} />
                  <span><b>{t.name}</b><br /><span className="muted" style={{ fontSize: 13 }}>{t.blurb}</span></span>
                </label>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="pb-btn" onClick={() => setOpen(false)}>Cancel</button>
              <button className="pb-btn dark" disabled={pending}>{pending ? "Creating…" : "Create budget"}</button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}

export function RestoreButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <span style={{ display: "inline-flex", gap: 6 }}>
      <button className="pb-btn sm" disabled={pending} onClick={() => start(() => archiveBudget(id, false))}>Restore</button>
      <button className="pb-btn sm danger" disabled={pending} onClick={() => { if (confirm("Delete this budget for good? Its saved versions go too.")) start(() => deleteBudgetForever(id)); }}>Delete</button>
    </span>
  );
}
