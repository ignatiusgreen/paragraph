"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { completeProject } from "@/app/(app)/actions";
import { Celebration, preloadCelebration } from "./Celebration";

/** "Completed" in the project banner: archives the project and celebrates. On an archived project it reopens it. */
export function CompleteButton({ id, archived }: { id: string; archived: boolean }) {
  const [party, setParty] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();
  // Load the animation in the background once the page is idle, so it plays at once.
  useEffect(() => {
    if (archived) return;
    const idle = (window as Window & { requestIdleCallback?: (f: () => void) => number }).requestIdleCallback;
    if (idle) idle(preloadCelebration); else window.setTimeout(preloadCelebration, 1500);
  }, [archived]);
  const run = (done: boolean) => {
    setError("");
    if (done) setParty(true);
    start(async () => {
      const r = await completeProject(id, done).catch((e: Error) => ({ error: e.message }));
      if (r.error) { setParty(false); setError(`Couldn't ${done ? "complete" : "reopen"} the project: ${r.error}`); }
    });
  };
  return (
    <>
      {archived && !party ? (
        <button type="button" className="btn ghost" disabled={pending} onClick={() => run(false)}>Reopen</button>
      ) : (
        <button type="button" className="btn" disabled={pending || party} onClick={() => run(true)}>Completed</button>
      )}
      {error ? <span className="notice warn" role="alert" style={{ flexBasis: "100%" }}>{error}</span> : null}
      {party ? <Celebration onClose={() => { setParty(false); router.refresh(); }} /> : null}
    </>
  );
}
