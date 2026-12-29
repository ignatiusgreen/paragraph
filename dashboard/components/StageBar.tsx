"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { moveProjectStage } from "@/app/(app)/actions";

type Step = { value: string; label: string; group?: string };

/**
 * The project's progress through its stages, at the top of the project page. Click a stage, drag the current
 * stage's tile along the bar, or use the arrows, and the project moves there, as it does on the section board.
 */
export function StageBar({ projectId, stage, steps }: { projectId: string; stage: string; steps: Step[] }) {
  const [current, setCurrent] = useState(stage);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [over, setOver] = useState<number | null>(null);
  const bar = useRef<HTMLOListElement>(null);
  const drag = useRef<{ id: number; x: number; moved: boolean } | null>(null);
  useEffect(() => setCurrent(stage), [stage]);

  const idx = Math.max(0, steps.findIndex((s) => s.value === current));
  const move = (to: number) => {
    const target = steps[to];
    if (!target || target.value === current) return;
    const before = current;
    setCurrent(target.value); setError("");
    start(async () => {
      const res = await moveProjectStage(projectId, target.value).catch((e: Error) => ({ error: e.message }));
      if (res.error) { setCurrent(before); setError(`Couldn't move to ${target.label}: ${res.error}`); }
    });
  };

  const stepAt = (x: number) => {
    const items = bar.current ? [...bar.current.querySelectorAll<HTMLElement>("[data-i]")] : [];
    for (const el of items) { const r = el.getBoundingClientRect(); if (x >= r.left && x <= r.right) return +el.dataset.i!; }
    return null;
  };
  const down = (e: React.PointerEvent) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = { id: e.pointerId, x: e.clientX, moved: false }; };
  const moveP = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    if (Math.abs(e.clientX - d.x) > 6) d.moved = true;
    if (d.moved) setOver(stepAt(e.clientX));
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null;
    const to = d?.moved ? stepAt(e.clientX) : null;
    setOver(null);
    if (to !== null) move(to);
  };

  // Where each phase (group) starts, for the small headings above the steps.
  const groupStart = steps.map((s, i) => !!s.group && (i === 0 || steps[i - 1].group !== s.group));

  return (
    <section className={`pstage${pending ? " saving" : ""}${steps.some((s) => s.group) ? "" : " flat"}`} aria-label="Project stage">
      <button type="button" className="pstage-arrow" aria-label="Previous stage" disabled={idx === 0 || pending} onClick={() => move(idx - 1)}>‹</button>
      <ol ref={bar} className="pstage-steps">
        {steps.map((s, i) => {
          const state = i < idx ? "done" : i === idx ? "now" : "next";
          return (
            <li key={s.value} data-i={i} className={`pstage-step ${state}${over === i ? " over" : ""}`}>
              {groupStart[i] ? <span className="pstage-group">{s.group}</span> : null}
              {i === idx ? (
                <span className="pstage-tile" role="button" tabIndex={0} aria-current="step" title="Drag to another stage"
                  onPointerDown={down} onPointerMove={moveP} onPointerUp={up} onPointerCancel={() => { drag.current = null; setOver(null); }}
                  onKeyDown={(e) => { if (e.key === "ArrowRight") move(idx + 1); if (e.key === "ArrowLeft") move(idx - 1); }}>
                  {s.label}
                </span>
              ) : (
                <button type="button" className="pstage-btn" disabled={pending} onClick={() => move(i)} title={`Move to ${s.label}`}>{s.label}</button>
              )}
            </li>
          );
        })}
      </ol>
      <button type="button" className="pstage-arrow" aria-label="Next stage" disabled={idx >= steps.length - 1 || pending} onClick={() => move(idx + 1)}>›</button>
      {error ? <p className="pstage-error" role="alert">{error}</p> : null}
    </section>
  );
}
