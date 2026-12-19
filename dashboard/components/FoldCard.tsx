"use client";
import { useEffect, useState } from "react";

/**
 * A Settings panel that starts closed: just its title and status. Clicking the header opens it (like Branded's phases).
 * A link to #id (e.g. /settings#instagram) opens that panel and scrolls to it.
 */
export function FoldCard({ id, title, status, tone = "", className = "", children }: {
  id?: string; title: string; status?: React.ReactNode; tone?: string; className?: string; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const bodyId = `fold-${id ?? title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  useEffect(() => {
    const check = () => { if (id && location.hash === `#${id}`) { setOpen(true); document.getElementById(id)?.scrollIntoView({ block: "start" }); } };
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, [id]);
  return (
    <section id={id} className={`card fold ${tone} ${className}${open ? " open" : ""}`}>
      <div className="card-head fold-head">
        <button type="button" className="fold-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((o) => !o)}>
          <h2 className="card-title">{title}</h2>
          <span className="fold-caret" aria-hidden="true">{open ? "▴" : "▾"}</span>
        </button>
        {status ? <div className="row">{status}</div> : null}
      </div>
      <div id={bodyId} className="fold-body" hidden={!open}>{children}</div>
    </section>
  );
}
