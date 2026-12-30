"use client";
import { useEffect, useState } from "react";

const GIF = "/celebrate/old-fashioned.gif", STILL = "/celebrate/old-fashioned-end.png";
let loaded: Promise<Blob | null> | null = null;

/** Fetch the animation ahead of time (once per visit), so it plays the moment Completed is pressed. */
export function preloadCelebration() {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  loaded ??= fetch(GIF).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
}

/**
 * Full-screen celebration when a project is marked completed: the site dims, the old fashioned animation fills the
 * window (a hand drops the orange peel in), then "Nice job. Time to celebrate."
 * The animation plays once and holds on its last frame. With reduced motion, only the last frame shows.
 */
export function Celebration({ onClose }: { onClose: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null, live = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setSrc(STILL);
    else {
      preloadCelebration();
      // A new address for the same downloaded file each time, so the animation starts from its first frame.
      loaded!.then((blob) => { if (!live) return; if (blob) { url = URL.createObjectURL(blob); setSrc(url); } else setSrc(`${GIF}?t=${Date.now()}`); });
    }
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Enter") onClose(); };
    window.addEventListener("keydown", key);
    const t = window.setTimeout(onClose, 12000);
    return () => { live = false; if (url) URL.revokeObjectURL(url); window.removeEventListener("keydown", key); window.clearTimeout(t); };
  }, [onClose]);
  return (
    <div className="cel" role="dialog" aria-modal="true" aria-label="Project completed" onClick={onClose}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img className="cel-art" src={src} alt="" /> : null}
      <div className="cel-text">
        <h2>Nice job.</h2>
        <p>Time to celebrate.</p>
        <button type="button" className="btn" onClick={onClose}>Cheers</button>
      </div>
    </div>
  );
}
