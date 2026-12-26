"use client";
import { useState } from "react";
import { num } from "@/lib/budget/model";

/** A schedule global's value. Totals are worked out from the schedule; the rest can be typed and change the schedule. */
export function GlobalValue({ name, value, set }: { name: string; value: number; set: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (/^TOTAL_/.test(name)) return <b title="Worked out from the schedule">{num(value)}</b>;
  const commit = () => { if (draft !== null && draft.trim() !== "" && Number.isFinite(+draft)) set(+draft); setDraft(null); };
  return (
    <input className="pb-cell num" type="number" min={0} style={{ fontWeight: 600 }} value={draft ?? String(Math.round(value * 100) / 100)}
      title="Type a new number and the schedule changes to match"
      onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setDraft(null); }} />
  );
}
