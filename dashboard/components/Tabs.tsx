"use client";
import { useEffect, useState } from "react";

/** A row of tabs showing one panel at a time. Only the chosen panel is on the page, so a hidden one doesn't react to anything. */
export function Tabs({ tabs, label, initial }: { tabs: { id: string; label: string; node: React.ReactNode }[]; label: string; initial?: string }) {
  const [on, setOn] = useState(initial && tabs.some((t) => t.id === initial) ? initial : tabs[0]?.id);
  const current = tabs.find((t) => t.id === on) ?? tabs[0];
  // Other parts of the page can bring a tab forward, e.g. "+ Note" shows the Notes tab.
  useEffect(() => {
    const show = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (tabs.some((t) => t.id === id)) setOn(id); };
    window.addEventListener("tabs:show", show);
    return () => window.removeEventListener("tabs:show", show);
  }, [tabs]);
  const move = (e: React.KeyboardEvent, i: number) => {
    const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const tab = tabs[(next + tabs.length) % tabs.length];
    setOn(tab.id);
    document.getElementById(`tab-${tab.id}`)?.focus();
  };
  return (
    <div className="tabset">
      <div className="seg" role="tablist" aria-label={label}>
        {tabs.map((t, i) => (
          <button key={t.id} id={`tab-${t.id}`} type="button" role="tab" aria-selected={t.id === current?.id} aria-controls={`panel-${t.id}`} tabIndex={t.id === current?.id ? 0 : -1}
            onClick={() => setOn(t.id)} onKeyDown={(e) => move(e, i)}>{t.label}</button>
        ))}
      </div>
      {current ? <div id={`panel-${current.id}`} role="tabpanel" aria-labelledby={`tab-${current.id}`} className="tabpanel">{current.node}</div> : null}
    </div>
  );
}
