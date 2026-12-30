"use client";
import { useEffect, useState } from "react";

/**
 * Full-screen celebration when a project is marked completed: the site dims, the old fashioned animation fills the
 * window (a hand drops the orange peel in), then "Nice job. Time to celebrate."
 * The animation plays once and holds on its last frame. With reduced motion, only the last frame shows.
 */
export function Celebration({ onClose }: { onClose: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    // A fresh copy each time, so the animation starts from the beginning. With reduced motion, only the last frame.
    setSrc(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "/celebrate/old-fashioned-end.webp" : `/celebrate/old-fashioned.webp?t=${Date.now()}`);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Enter") onClose(); };
    window.addEventListener("keydown", key);
    const t = window.setTimeout(onClose, 12000);
    return () => { window.removeEventListener("keydown", key); window.clearTimeout(t); };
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
