"use client";
import { useEffect } from "react";

/**
 * Full-screen celebration when a project is marked completed: an old fashioned in a flat, angular poster style,
 * a hand comes in and drops the cherry, then "Nice job. Time to celebrate."
 */
export function Celebration({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Enter") onClose(); };
    window.addEventListener("keydown", key);
    const t = window.setTimeout(onClose, 12000);
    return () => { window.removeEventListener("keydown", key); window.clearTimeout(t); };
  }, [onClose]);
  return (
    <div className="cel" role="dialog" aria-modal="true" aria-label="Project completed" onClick={onClose}>
      <svg className="cel-art" viewBox="0 0 600 700" aria-hidden="true">
        <defs><clipPath id="cel-frame"><rect width="600" height="700" /></clipPath></defs>
        <g className="cel-scene">
          <g clipPath="url(#cel-frame)">
          <defs>
    <clipPath id="cel-liq"><path d="M174 300 L190 548 Q300 580 410 548 L426 300 Q300 330 174 300 Z"/></clipPath>
    <clipPath id="cel-glass"><path d="M170 230 L188 552 Q300 590 412 552 L430 230 Q300 262 170 230 Z"/></clipPath>
  </defs>
  <rect width="600" height="700" fill="#0f1b20"/>
  {/* table */}
  <polygon points="0,400 600,300 600,700 0,700" fill="#e99a45"/>
  <polygon points="0,400 600,300 600,318 0,420" fill="#f3b766"/>
  <g stroke="#f6c47c" strokeWidth="2" opacity=".55" strokeLinecap="round">
    <line x1="30" y1="470" x2="130" y2="452"/><line x1="60" y1="560" x2="190" y2="536"/><line x1="440" y1="380" x2="560" y2="360"/>
    <line x1="20" y1="640" x2="120" y2="622"/><line x1="470" y1="610" x2="590" y2="588"/><line x1="500" y1="470" x2="590" y2="455"/>
  </g>
  {/* hard shadow, down and to the right */}
  <polygon points="200,560 405,548 600,620 600,700 470,700" fill="#8d3220" opacity=".85"/>
  <polygon points="300,585 420,560 560,640 520,668" fill="#c4452a" opacity=".55"/>
  {/* liquid */}
  <g clipPath="url(#cel-liq)">
    <rect x="160" y="290" width="280" height="300" fill="#c94a2c"/>
    <polygon points="160,360 440,330 440,470 160,500" fill="#3b100d"/>
    <polygon points="230,380 330,350 380,420 290,470" fill="#7a2216"/>
    <polygon points="300,420 400,400 440,470 340,500" fill="#a5361f"/>
    <polygon points="160,470 300,440 300,520 160,540" fill="#d9603a"/>
    <polygon points="300,500 440,470 440,590 300,590" fill="#b23d24"/>
    <rect x="286" y="290" width="14" height="300" fill="#e7806a" opacity=".35"/>
    <rect x="230" y="290" width="10" height="300" fill="#2a0c0a" opacity=".35"/>
  </g>
  {/* liquid surface */}
  <ellipse cx="300" cy="302" rx="126" ry="27" fill="#e46a45"/>
  {/* ice cube */}
  <polygon points="230,300 300,262 368,288 360,350 290,380 236,350" fill="#e98a6e"/>
  <polygon points="230,300 300,262 300,320 236,350" fill="#f3ab92"/>
  <polygon points="300,262 368,288 360,350 300,320" fill="#d6643f"/>
  <polygon points="236,350 300,320 360,350 290,380" fill="#c24e30"/>
  <polygon points="246,306 286,286 288,300 252,318" fill="#fbe2d2" opacity=".8"/>
  {/* thick base */}
  <g clipPath="url(#cel-glass)">
    <rect x="160" y="512" width="280" height="80" fill="#e28a72"/>
    <rect x="190" y="512" width="40" height="80" fill="#f6e5d2"/>
    <rect x="250" y="530" width="44" height="62" fill="#1a0b09"/>
    <rect x="312" y="512" width="20" height="80" fill="#f6e5d2"/>
    <rect x="350" y="530" width="62" height="62" fill="#1a0b09"/>
    <rect x="160" y="512" width="280" height="10" fill="#f0b3a0"/>
  </g>
  {/* glass walls */}
  <path d="M170 230 L188 552 Q300 590 412 552 L430 230" fill="none" stroke="#f6dccb" strokeWidth="5" strokeLinejoin="round" opacity=".9"/>
  <rect x="190" y="250" width="10" height="290" fill="#fff3e8" opacity=".25" transform="skewX(2)"/>
  <ellipse cx="300" cy="230" rx="130" ry="30" fill="none" stroke="#f6dccb" strokeWidth="5"/>
  {/* orange wheel on the rim */}
  <g transform="translate(418 214) rotate(-28)">
    <path d="M-66 0 A66 66 0 0 1 66 0 Z" fill="#e57d22"/>
    <path d="M-58 0 A58 58 0 0 1 58 0 Z" fill="#f6a443"/>
    <g stroke="#fcd48e" strokeWidth="2.5" strokeLinecap="round">
      <line x1="0" y1="-2" x2="-54" y2="-14"/><line x1="0" y1="-2" x2="-40" y2="-40"/><line x1="0" y1="-2" x2="-12" y2="-56"/>
      <line x1="0" y1="-2" x2="18" y2="-55"/><line x1="0" y1="-2" x2="42" y2="-38"/><line x1="0" y1="-2" x2="55" y2="-12"/>
    </g>
    <circle cx="0" cy="-2" r="4" fill="#fde7bd"/>
    <rect x="-66" y="-2" width="132" height="7" fill="#d26a18"/>
  </g>

          </g>
          <rect x="0.5" y="0.5" width="599" height="699" fill="none" stroke="#f3b766" strokeOpacity=".35" />
        </g>
        {/* ripple and splash where the cherry lands */}
        <ellipse className="cel-ripple" cx="210" cy="306" rx="34" ry="8" fill="none" stroke="#f7b393" strokeWidth="3" />
        <g className="cel-splash" fill="#e46a45">
          <circle className="d1" cx="196" cy="296" r="5" /><circle className="d2" cx="226" cy="294" r="4" /><circle className="d3" cx="210" cy="290" r="3.5" />
        </g>
        {/* the cherry, held, then dropped */}
        <g className="cel-cherry" transform="translate(210 150)">
          <g className="cel-cherry-fall">
            <path d="M2 -14 C4 -34 8 -46 15 -60" fill="none" stroke="#4e2412" strokeWidth="3.5" strokeLinecap="round" />
            <circle r="17" fill="#a3102a" />
            <path d="M-17 0 A17 17 0 0 0 10 14 L0 0 Z" fill="#7c0a1f" />
            <ellipse cx="-6" cy="-6" rx="5" ry="3.5" fill="#f2697f" transform="rotate(-35 -6 -6)" />
          </g>
        </g>
        {/* the hand, from the top right */}
        <g transform="translate(210 150)">
          <g className="cel-hand">
            <polygon points="114,-218 150,-162 460,-360 420,-430" fill="#1d4d5a" />
            <polygon points="96,-206 132,-150 150,-162 114,-218" fill="#f4ede4" />
            <polygon points="26,-146 50,-190 96,-206 132,-150 84,-126" fill="#efb488" />
            <polygon points="84,-126 132,-150 128,-116 98,-110" fill="#d48f62" />
            <polygon points="9,-66 21,-55 96,-112 84,-126" fill="#efb488" />
            <polygon points="21,-55 96,-112 98,-104 24,-50" fill="#d48f62" />
            <polygon points="6,-64 19,-71 44,-140 28,-148" fill="#f7c9a2" />
            <polygon points="28,-148 44,-140 50,-190 36,-186" fill="#efb488" />
          </g>
        </g>
      </svg>
      <div className="cel-text">
        <h2>Nice job.</h2>
        <p>Time to celebrate.</p>
        <button type="button" className="btn" onClick={onClose}>Cheers</button>
      </div>
    </div>
  );
}
