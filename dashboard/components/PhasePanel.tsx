"use client";
import { useEffect, useState } from "react";

/**
 * One phase of a process map (Branded's Creative Development, Production, Post Production): a coloured circle and the
 * phase name. Clicking either opens or closes the phase's stages. Whether each phase is open is remembered on this device.
 */
export function PhasePanel({ id, title, count, color, defaultOpen, children }: {
  id: string; title: string; count: number; color: string; defaultOpen: boolean; children: React.ReactNode;
}) {
  const key = `phase-open:${id}`;
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => { const v = localStorage.getItem(key); if (v !== null) setOpen(v === "1"); }, [key]);
  const toggle = () => setOpen((o) => { localStorage.setItem(key, o ? "0" : "1"); return !o; });
  return (
    <section className={`phase${open ? " open" : ""}`} style={{ "--phase": color } as React.CSSProperties}>
      <h2 className="phase-head">
        <button type="button" className="phase-toggle" aria-expanded={open} aria-controls={`phase-${id}`} onClick={toggle}>
          <span className="phase-dot" aria-hidden="true" />
          <span className="phase-title">{title}</span>
          <span className="phase-count">{count} project{count === 1 ? "" : "s"}</span>
          <span className="phase-caret" aria-hidden="true">{open ? "▴" : "▾"}</span>
        </button>
      </h2>
      <div id={`phase-${id}`} className="phase-body" hidden={!open}>{children}</div>
    </section>
  );
}
