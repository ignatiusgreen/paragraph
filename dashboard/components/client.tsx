"use client";
import { useActionState, useEffect, useLayoutEffect, useOptimistic, useRef, useState, useTransition, useId } from "react";
import { useFormStatus } from "react-dom";
import { Glyph } from "@/components/Icon";
import type { IconName } from "@/lib/icons";
import { useRouter } from "next/navigation";
import { browserDb } from "@/lib/supabase/browser";
import { createAgentToken, moveProjectStage, toggleTodo } from "@/app/(app)/actions";
import type { LinkItem } from "@/lib/types";

/**
 * A button that opens a dialog. A form inside it keeps the dialog open (its button reads "Working…") until the
 * save has finished and the page shows the new values, then closes it. Forms without a Submit button close at once.
 */
export function Modal({ label, title, className = "btn", children, ariaLabel }: {
  label: React.ReactNode; title: string; className?: string; children: React.ReactNode; ariaLabel?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={className} aria-label={ariaLabel} onClick={() => ref.current?.showModal()}>{label}</button>
      <dialog
        ref={ref}
        onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
        onSubmit={(e) => {
          const form = e.target as HTMLElement;
          if (form.hasAttribute("data-stay") || form.querySelector("[data-submit]")) return;
          setTimeout(() => ref.current?.close(), 0);
        }}
      >
        <div className="dialog-head">
          <h2>{title}</h2>
          <button type="button" aria-label="Close" onClick={() => ref.current?.close()}>×</button>
        </div>
        <div className="dialog-body">{children}</div>
      </dialog>
    </>
  );
}

/** The marker the app layout renders afresh on every server render. */
const renderMark = () => document.getElementById("rendered-at")?.dataset.t ?? "";

/**
 * A form that runs a server action and makes sure the page then shows the result. On busy pages the router
 * sometimes never applies the action's refresh (the save lands but the page keeps the old values, and the button
 * stays on "Working…"). So once the save is done this asks for fresh data again, waits for it to arrive, and
 * reloads the page if it hasn't after a few seconds. A dialog around the form closes once the page is up to date.
 */
export function ActionForm({ action, children, ...rest }: Omit<React.FormHTMLAttributes<HTMLFormElement>, "action"> & { action: (f: FormData) => Promise<unknown> }) {
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form ref={ref} {...rest} action={async (f) => {
      const before = renderMark();
      await action(f);
      const form = ref.current;
      const close = () => { if (form && !form.hasAttribute("data-stay")) form.closest("dialog")?.close(); };
      if (renderMark() !== before) return close();
      setTimeout(() => router.refresh(), 0);
      const started = Date.now();
      const check = () => {
        if (renderMark() !== before) return close();
        if (Date.now() - started > 4000) { close(); window.location.reload(); return; }
        setTimeout(check, 150);
      };
      setTimeout(check, 150);
    }}>{children}</form>
  );
}

/** Submit button that disables itself while the form is saving. In a dialog, it closes the dialog once the save is done. */
export function Submit({ children, className = "btn", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending } = useFormStatus();
  const btn = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !pending) {
      const form = btn.current?.form;
      if (form && !form.hasAttribute("data-stay")) btn.current?.closest("dialog")?.close();
    }
    was.current = pending;
  }, [pending]);
  return <button ref={btn} type="submit" data-submit className={className} disabled={pending} {...rest}>{pending ? "Working…" : children}</button>;
}

/** Delete button that asks first. */
export function Delete({ action, what = "this" }: { action: (f: FormData) => void; what?: string }) {
  return (
    <button type="submit" className="btn danger" formAction={action} formNoValidate
      onClick={(e) => { if (!confirm(`Delete ${what}? This can't be undone.`)) e.preventDefault(); }}>
      Delete
    </button>
  );
}

export function TodoCheck({ id, done, title }: { id: string; done: boolean; title: string }) {
  const [optimistic, set] = useOptimistic(done);
  const [, start] = useTransition();
  return (
    <input type="checkbox" aria-label={`Mark "${title}" ${optimistic ? "not done" : "done"}`} checked={optimistic}
      onChange={(e) => { const v = e.target.checked; start(async () => { set(v); await toggleTodo(id, v); }); }} />
  );
}

/** A <select> that submits its form as soon as it changes. */
export function AutoSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}

/** Upload an image to storage; the form gets its public URL in a hidden field. */
export function ImageField({ name, label, defaultValue, folder = "uploads" }: { name: string; label: string; defaultValue?: string | null; folder?: string }) {
  const [url, setUrl] = useState(defaultValue ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  async function upload(file: File) {
    setBusy(true); setError("");
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    const sb = browserDb();
    const { error } = await sb.storage.from("media").upload(path, file, { cacheControl: "31536000", contentType: file.type });
    if (error) setError(`Upload failed: ${error.message}`);
    else setUrl(sb.storage.from("media").getPublicUrl(path).data.publicUrl);
    setBusy(false);
  }
  return (
    <div className="field">
      <span className="label">{label}</span>
      <input type="hidden" name={name} value={url} />
      <div className="imgfield">
        <div className="thumb" style={url ? { backgroundImage: `url("${url}")` } : undefined} />
        <div className="row">
          <button type="button" className="btn ghost sm" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? "Uploading…" : url ? "Replace image" : "Upload image"}
          </button>
          {url ? <button type="button" className="linklike small" onClick={() => setUrl("")}>Remove</button> : null}
        </div>
        <input ref={input} type="file" accept="image/*" hidden aria-label={label}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
      </div>
      {error ? <span className="small" role="alert" style={{ color: "var(--danger)" }}>{error}</span> : null}
    </div>
  );
}

/** Editable list of labelled links, sent as JSON in a hidden field. */
export function LinksField({ name = "links", label = "Links", defaultValue, placeholder = "Label (e.g. Budget)" }: {
  name?: string; label?: string; defaultValue?: LinkItem[] | null; placeholder?: string;
}) {
  const [links, setLinks] = useState<LinkItem[]>(defaultValue?.length ? defaultValue : []);
  const update = (i: number, patch: Partial<LinkItem>) => setLinks(links.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <div className="field linksfield">
      <span className="label">{label}</span>
      <input type="hidden" name={name} value={JSON.stringify(links.filter((l) => l.url.trim()))} />
      {links.map((l, i) => (
        <div className="linkrow" key={i}>
          <input aria-label={`Link ${i + 1} label`} placeholder={placeholder} value={l.label} onChange={(e) => update(i, { label: e.target.value })} />
          <input aria-label={`Link ${i + 1} address`} type="url" placeholder="https://…" value={l.url} onChange={(e) => update(i, { url: e.target.value })} />
          <button type="button" className="btn ghost sm" aria-label={`Remove link ${i + 1}`} onClick={() => setLinks(links.filter((_, j) => j !== i))}>×</button>
        </div>
      ))}
      <div><button type="button" className="btn ghost sm" onClick={() => setLinks([...links, { label: "", url: "" }])}>+ Add link</button></div>
    </div>
  );
}

/** Tells the server which time zone the browser is in, so "today" and calendar times are right. */
export function TzCookie({ current }: { current: string }) {
  const router = useRouter();
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz !== current) {
      document.cookie = `tz=${tz}; path=/; max-age=31536000; samesite=lax`;
      router.refresh();
    }
  }, [current, router]);
  return null;
}

export function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const parts = now ? new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(now) : [];
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return (
    <div>
      <div className="clock" aria-live="off">{now ? <>{get("hour")}:{get("minute")}<small>{get("dayPeriod")}</small></> : "–:––"}</div>
      <div className="muted small" style={{ marginTop: 12 }}>
        {now ? new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" }).format(now) : " "}
        {now ? ` · ${Intl.DateTimeFormat().resolvedOptions().timeZone.split("/").pop()?.replace(/_/g, " ")}` : ""}
      </div>
    </div>
  );
}

const WMO: [number[], IconName, string][] = [
  [[0], "clear", "Clear"], [[1, 2], "partly-cloudy", "Partly cloudy"], [[3], "cloudy", "Cloudy"], [[45, 48], "fog", "Fog"],
  [[51, 53, 55, 56, 57], "rain", "Drizzle"], [[61, 63, 65, 66, 67, 80, 81, 82], "rain", "Rain"],
  [[71, 73, 75, 77, 85, 86], "snow", "Snow"], [[95, 96, 99], "storms", "Storms"],
];
const wmo = (code: number) => WMO.find(([codes]) => codes.includes(code)) ?? ([[], "cloudy", "—"] as [number[], IconName, string]);
const WxIcon = ({ code, size = "1em" }: { code: number; size?: number | string }) => <Glyph name={wmo(code)[1]} size={size} className="wx-ic" />;
type Wx = { place: string; days: { date: string; code: number; hi: number; lo: number }[] };

/** The week's forecast for wherever the browser is (Open-Meteo, no key needed). */
function useWeather(approx?: { lat: number; lon: number; place: string } | null) {
  const [wx, setWx] = useState<Wx | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "denied" | "error">("loading");
  useEffect(() => {
    let live = true, precise = false;
    async function load(lat: number, lon: number, known?: string) {
      try {
        const f = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=weather_code,temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&timezone=auto&forecast_days=7`)).json();
        let place = known || "Current location";
        if (!known) {
          try {
            const g = await (await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`)).json();
            place = [g.city || g.locality, g.principalSubdivisionCode?.split("-").pop()].filter(Boolean).join(", ") || place;
          } catch { /* name is optional */ }
        }
        const days = (f.daily.time as string[]).map((date, i) => ({
          date, code: f.daily.weather_code[i], hi: Math.round(f.daily.temperature_2m_max[i]), lo: Math.round(f.daily.temperature_2m_min[i]),
        }));
        if (!live) return;
        setWx({ place, days }); setState("ready");
      } catch { if (live) setState((s) => (s === "ready" ? s : "error")); }
    }
    // Show something straight away: the last precise location, else the approximate one from the network.
    let saved: { lat: number; lon: number } | null = null;
    try { saved = JSON.parse(localStorage.getItem("wx-loc") ?? "null"); } catch { /* fine */ }
    if (saved) load(saved.lat, saved.lon);
    else if (approx) load(approx.lat, approx.lon, approx.place);
    // Then refine with the device's location if the browser gives it. Failing here is fine.
    if (!navigator.geolocation) { if (!saved && !approx) setState("denied"); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        precise = true;
        const lat = +p.coords.latitude.toFixed(2), lon = +p.coords.longitude.toFixed(2);
        try { localStorage.setItem("wx-loc", JSON.stringify({ lat, lon })); } catch { /* fine */ }
        if (!saved || saved.lat !== lat || saved.lon !== lon) load(lat, lon);
      },
      () => { if (!saved && !approx && !precise && live) setState("denied"); },
      { maximumAge: 3600000, timeout: 20000 },
    );
    return () => { live = false; };
  }, [approx?.lat, approx?.lon, approx?.place]);
  return { wx, state };
}

/** This week's forecast, as a panel. */
export function Weather({ approx }: { approx?: { lat: number; lon: number; place: string } | null }) {
  const { wx, state } = useWeather(approx);
  if (state !== "ready" || !wx) {
    return <p className="small muted">{state === "loading" ? "Finding the forecast…" : state === "denied" ? "Your location couldn't be read. On a Mac, check System Settings → Privacy & Security → Location Services and make sure Safari is switched on." : "The forecast isn't available right now."}</p>;
  }
  const t = wx.days[0];
  return (
    <>
      <div className="row between" style={{ alignItems: "flex-end" }}>
        <div>
          <div className="big">{t.hi}°<small>/ {t.lo}°</small></div>
          <div className="small" style={{ marginTop: 8 }}>{wmo(t.code)[2]} today</div>
        </div>
        <div className="small muted">{wx.place}</div>
      </div>
      <div className="wx">
        {wx.days.map((d, i) => (
          <div key={d.date} className={`d${i === 0 ? " now" : ""}`} title={wmo(d.code)[2] as string}>
            <span>{new Date(d.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short" })}</span>
            <span className="icon" aria-hidden="true"><WxIcon code={d.code} /></span>
            <span className="hi">{d.hi}°</span>
            <span>{d.lo}°</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** The time, for the dashboard's greeting bar. */
export function HeroClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const parts = now ? new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(now) : [];
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return (
    <div className="hs hs-time">
      <div className="hs-big" aria-live="off">{now ? <>{get("hour")}:{get("minute")}<small>{get("dayPeriod")}</small></> : "–:––"}</div>
      <div className="hs-sub">{now ? Intl.DateTimeFormat().resolvedOptions().timeZone.split("/").pop()?.replace(/_/g, " ") : " "}</div>
    </div>
  );
}

/** Today's weather and the next few days, for the dashboard's greeting bar. */
export function HeroWeather({ approx }: { approx?: { lat: number; lon: number; place: string } | null }) {
  const { wx, state } = useWeather(approx);
  if (state !== "ready" || !wx) {
    return <div className="hs hs-wx"><div className="hs-sub">{state === "loading" ? "Finding the forecast…" : "Forecast unavailable"}</div></div>;
  }
  const t = wx.days[0];
  return (
    <div className="hs hs-wx" title={`${wmo(t.code)[2]} today · ${wx.place}`}>
      <div className="hs-big"><span className="hs-icon" aria-hidden="true"><WxIcon code={t.code} /></span>{t.hi}°<small>/ {t.lo}°</small></div>
      <div className="hs-sub">{wmo(t.code)[2]} · {wx.place}</div>
      <div className="hs-days" aria-label="Next three days">
        {wx.days.slice(1, 4).map((d) => (
          <span key={d.date} title={wmo(d.code)[2] as string}>{new Date(d.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short" })} <i aria-hidden="true"><WxIcon code={d.code} /></i> {d.hi}°</span>
        ))}
      </div>
    </div>
  );
}

/** Creates an AI access token and shows it once. */
export function TokenForm() {
  const [state, action] = useActionState(createAgentToken, {});
  return (
    <form action={action} className="stack" data-stay>
      <div className="quick">
        <div className="field wide">
          <label htmlFor="token-name">Name for this connection</label>
          <input id="token-name" name="name" defaultValue="INSTINCT AI" required />
        </div>
        <Submit>Create access token</Submit>
      </div>
      {state.error ? <div className="notice warn" role="alert">{state.error}</div> : null}
      {state.token ? (
        <div className="stack">
          <div className="notice">Copy this token now. It is shown only once.</div>
          <pre>{state.token}</pre>
        </div>
      ) : null}
    </form>
  );
}

const SWATCHES = [
  ["#d9e8e3", "Mint (default)"], ["#f0eeec", "Pearl"], ["#f1f6f4", "Arctic"], ["#b0d4e4", "Sky"], ["#88b98c", "Leaf"],
  ["#ffc801", "Forsythia"], ["#d78f1f", "Sun"], ["#04656b", "Teal"], ["#114c5a", "Deep teal"], ["#172b36", "Noir"], ["#041b21", "Dusk"],
];

/** Pick a page background colour: a palette swatch, any custom colour, or back to the default. */
export function ColorField({ name, label, defaultValue, mintLabel }: { name: string; label: string; defaultValue?: string | null; mintLabel?: string }) {
  const [color, setColor] = useState(defaultValue ?? "");
  return (
    <div className="field">
      <span className="label">{label}</span>
      <input type="hidden" name={name} value={color} />
      <div className="swatches">
        {SWATCHES.map(([hex, title]) => (
          <button key={hex} type="button" title={hex === SWATCHES[0][0] && mintLabel ? mintLabel : title} aria-label={hex === SWATCHES[0][0] && mintLabel ? mintLabel : title} aria-pressed={color === hex || (!color && hex === SWATCHES[0][0])}
            style={{ background: hex }} onClick={() => setColor(hex === SWATCHES[0][0] ? "" : hex)} />
        ))}
        <label className="custom">
          Custom
          <input type="color" aria-label="Custom background color" value={color || SWATCHES[0][0]} onChange={(e) => setColor(e.target.value)} />
        </label>
      </div>
      <span className="tiny muted">{color ? `Using ${color}.` : mintLabel ? `${mintLabel}.` : "Using the default mint."} A background image, if set, shows on top of the color.</span>
    </div>
  );
}

type SourceRow = { label: string; url: string; weight: number };

/** Editable list of image sources (name, page or feed address, how much to favour it), sent as JSON. */
export function SourcesField({ name, defaultValue }: { name: string; defaultValue: SourceRow[] }) {
  const [rows, setRows] = useState<SourceRow[]>(defaultValue);
  const update = (i: number, patch: Partial<SourceRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="field">
      <input type="hidden" name={name} value={JSON.stringify(rows.filter((r) => r.url.trim()))} />
      {rows.map((r, i) => (
        <div className="sourcerow" key={i}>
          <input aria-label={`Source ${i + 1} name`} placeholder="Name" value={r.label} onChange={(e) => update(i, { label: e.target.value })} />
          <input aria-label={`Source ${i + 1} address`} type="url" placeholder="https://… (exhibitions page or RSS feed)" value={r.url} onChange={(e) => update(i, { url: e.target.value })} />
          <select aria-label={`How often to show source ${i + 1}`} value={r.weight} onChange={(e) => update(i, { weight: Number(e.target.value) })}>
            <option value={3}>Favor</option><option value={2}>Normal</option><option value={1}>Occasionally</option>
          </select>
          <button type="button" className="btn ghost sm" aria-label={`Remove source ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</button>
        </div>
      ))}
      <div><button type="button" className="btn ghost sm" onClick={() => setRows([...rows, { label: "", url: "", weight: 2 }])}>+ Add source</button></div>
    </div>
  );
}

/** Eye button: hides every money figure (for working in public), remembered on this device. */
export function PrivacyToggle({ hidden }: { hidden: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const toggle = () => {
    document.cookie = `hide_money=${hidden ? 0 : 1}; path=/; max-age=31536000; samesite=lax`;
    start(() => router.refresh());
  };
  return (
    <button type="button" className="eye" onClick={toggle} disabled={pending} aria-pressed={hidden}
      aria-label={hidden ? "Financial data is hidden. Show it" : "Hide financial data"} title={hidden ? "Financial data is hidden — click to show" : "Hide financial data"}>
      <Glyph name={hidden ? "hide" : "show"} size={22} />
    </button>
  );
}

/** Re-renders the dashboard, which draws a fresh random set of inspiration images. */
export function ShuffleButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" className="btn sm" style={{ flex: "none" }} disabled={pending} onClick={() => start(() => router.refresh())}>
      <span aria-hidden="true">⤨</span> {pending ? "Shuffling…" : "Shuffle"}
    </button>
  );
}

/** A list that shows its first `show` items and scrolls for the rest. The height is measured, since items vary. */
export function ScrollList({ show, label, children }: { show: number; label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const item = el.children[show - 1] as HTMLElement | undefined;
      setHeight(el.children.length > show && item ? item.offsetTop + item.offsetHeight : null);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [show, children]);
  return (
    <div ref={ref} className="list scroll-list" role="group" aria-label={label} tabIndex={height ? 0 : undefined}
      style={{ maxHeight: height ?? undefined, position: "relative" }}>
      {children}
    </div>
  );
}

const PROJECT_KINDS = [{ value: "client", label: "Branded" }, { value: "documentary", label: "Documentary" }, { value: "narrative", label: "Narrative" }, { value: "architecture", label: "Architecture" }, { value: "venture", label: "Ventures" }];

/**
 * Project pull-down used wherever something can be tagged to a project. Its first choice, "+ Create Project",
 * reveals a name and type, and the project is created when the form is saved.
 */
export function ProjectPicker({ options, defaultValue, label = "Project", blank = "No project", newName = "", newKind = "narrative" }: {
  options: { value: string; label: string; group?: string }[]; defaultValue?: string | null; label?: string; blank?: string;
  /** Name and type suggested when "+ Create Project" is chosen. */
  newName?: string; newKind?: string;
}) {
  const NEW = "__new";
  const id = useId();
  const [value, setValue] = useState(defaultValue ?? "");
  const select = useRef<HTMLSelectElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const chosen = useRef(false);
  const groups = [...new Set(options.map((o) => o.group))];
  // The form clears itself after saving; go back to the starting choice when it does.
  useEffect(() => {
    const form = select.current?.form;
    const reset = () => setValue(defaultValue ?? "");
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [defaultValue]);
  // Move to the name box only when the person picked "+ Create Project" themselves, not when a form opens with it.
  useEffect(() => { if (value === NEW && chosen.current) name.current?.focus(); }, [value]);
  return (
    <>
      <div className="field">
        <label htmlFor={`${id}-project`}>{label}</label>
        <select ref={select} id={`${id}-project`} name="project_id" value={value} onChange={(e) => { chosen.current = true; setValue(e.target.value); }}>
          <option value={NEW}>+ Create Project</option>
          <option value="">{blank}</option>
          {groups.map((g) => {
            const opts = options.filter((o) => o.group === g).map((o) => <option key={o.value} value={o.value}>{o.label}</option>);
            return g ? <optgroup key={g} label={g}>{opts}</optgroup> : opts;
          })}
        </select>
      </div>
      {value === NEW ? (
        <>
          <div className="field">
            <label htmlFor={`${id}-name`}>New project name</label>
            <input ref={name} id={`${id}-name`} name="new_project_title" required placeholder="Project name" defaultValue={newName} />
          </div>
          <div className="field">
            <label htmlFor={`${id}-kind`}>Type</label>
            <select id={`${id}-kind`} name="new_project_kind" defaultValue={newKind}>{PROJECT_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select>
          </div>
        </>
      ) : null}
    </>
  );
}

/**
 * The columns of a project board. Drag a project card onto another column to move the project to that stage.
 * Cards and columns are drawn by the server; this follows the pointer itself (mouse, trackpad or finger) rather
 * than using the browser's built-in drag-and-drop, which behaves differently from one browser to the next.
 * With a mouse the drag starts once the card has moved a little; by touch, after a short press-and-hold.
 */
export function StageBoard({ kind, className, style, children }: { kind: string; className: string; style?: React.CSSProperties; children: React.ReactNode }) {
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const board = useRef<HTMLDivElement>(null);
  // Cards shown in their new column straight away, while the move is being saved: a stand-in copy sits in the new
  // column and the real card is hidden. Both are put right once the saved page comes back.
  const standIns = useRef<{ copy: HTMLElement; card: HTMLElement; col: HTMLElement }[]>([]);
  useEffect(() => {
    if (pending) return;
    for (const s of standIns.current.splice(0)) { s.copy.remove(); s.card.classList.remove("moved-away"); s.col.classList.remove("has-stand-in"); }
  }, [pending]);

  useEffect(() => {
    const root = board.current;
    if (!root) return;
    type Drag = { card: HTMLElement; id: string; x: number; y: number; dx: number; dy: number; active: boolean; touch: boolean; ghost?: HTMLElement; over?: HTMLElement | null; hold?: number; pointer: number };
    let d: Drag | null = null;
    const columns = () => document.querySelectorAll<HTMLElement>(`[data-board-kind="${kind}"] [data-stage]`);
    const unmark = () => columns().forEach((c) => c.classList.remove("drop"));

    const save = (card: HTMLElement, id: string, col: HTMLElement) => {
      if (card.dataset.stageNow === col.dataset.stage) return;
      const title = card.dataset.title ?? "The project", label = col.dataset.stageLabel;
      // Show it in the new column at once.
      const copy = card.cloneNode(true) as HTMLElement;
      copy.removeAttribute("data-project");
      copy.classList.remove("dragging");
      copy.classList.add("stand-in");
      col.appendChild(copy);
      col.classList.add("has-stand-in");
      card.classList.add("moved-away");
      const entry = { copy, card, col };
      standIns.current.push(entry);
      setNote("");
      start(async () => {
        // Saving also brings back the refreshed page, so no second fetch is needed.
        const res = await moveProjectStage(id, col.dataset.stage!).catch((err) => ({ error: (err as Error).message }));
        if (res.error) {
          // Put it back where it was.
          copy.remove(); card.classList.remove("moved-away"); col.classList.remove("has-stand-in");
          standIns.current = standIns.current.filter((x) => x !== entry);
          setNote(`Couldn't move ${title} to ${label}: ${res.error}`);
        }
      });
    };

    const begin = () => {
      if (!d || d.active) return;
      d.active = true;
      const r = d.card.getBoundingClientRect();
      d.dx = d.x - r.left; d.dy = d.y - r.top;
      const ghost = d.card.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-project");
      ghost.className = "pcard-wrap pcard-ghost";
      Object.assign(ghost.style, { width: `${r.width}px`, left: `${r.left}px`, top: `${r.top}px` });
      document.body.appendChild(ghost);
      d.ghost = ghost;
      d.card.classList.add("dragging");
      document.documentElement.classList.add("card-dragging");
    };
    const follow = (x: number, y: number) => {
      if (!d?.ghost) return;
      d.ghost.style.left = `${x - d.dx}px`; d.ghost.style.top = `${y - d.dy}px`;
      const under = document.elementFromPoint(x, y);
      const col = under?.closest<HTMLElement>("[data-stage]") ?? null;
      const ok = col && col.closest(`[data-board-kind="${kind}"]`) ? col : null;
      if (ok !== d.over) { unmark(); ok?.classList.add("drop"); d.over = ok; }
      // Near the side edges of a board that scrolls sideways (phones), keep it moving.
      const b = (ok ?? d.card).closest<HTMLElement>("[data-board-kind]");
      if (b && b.scrollWidth > b.clientWidth) {
        const br = b.getBoundingClientRect();
        if (x > br.right - 44) b.scrollLeft += 14; else if (x < br.left + 44) b.scrollLeft -= 14;
      }
    };
    const finish = (drop: boolean) => {
      if (!d) return;
      window.clearTimeout(d.hold);
      const { card, id, over, active } = d;
      d.ghost?.remove();
      card.classList.remove("dragging");
      document.documentElement.classList.remove("card-dragging");
      unmark();
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel);
      d = null;
      if (active) {
        // The click that follows a drag must not open the project.
        const swallow = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); };
        window.addEventListener("click", swallow, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 80);
        if (drop && over) save(card, id, over);
      }
    };
    const move = (e: PointerEvent) => {
      if (!d || e.pointerId !== d.pointer) return;
      const far = Math.hypot(e.clientX - d.x, e.clientY - d.y);
      if (!d.active) {
        if (d.touch) { if (far > 10) finish(false); return; } // a swipe: let the page scroll
        if (far < 6) return;
        begin();
      }
      e.preventDefault();
      follow(e.clientX, e.clientY);
    };
    const up = (e: PointerEvent) => { if (d && e.pointerId === d.pointer) finish(true); };
    const cancel = (e: PointerEvent) => { if (d && e.pointerId === d.pointer && !d.active) finish(false); };

    const down = (e: PointerEvent) => {
      if (e.button !== 0 || d) return;
      const card = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-project]") : null;
      if (!card || card.classList.contains("moving")) return;
      const touch = e.pointerType !== "mouse";
      d = { card, id: card.dataset.project!, x: e.clientX, y: e.clientY, dx: 0, dy: 0, active: false, touch, pointer: e.pointerId };
      if (touch) d.hold = window.setTimeout(() => { begin(); if (d) follow(d.x, d.y); navigator.vibrate?.(8); }, 380);
      window.addEventListener("pointermove", move, { passive: false }); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel);
    };
    // While a card is being dragged by touch, the finger moves the card, not the page.
    const touchMove = (e: TouchEvent) => {
      if (!d?.active) return;
      e.preventDefault();
      const t = e.touches[0];
      if (t) follow(t.clientX, t.clientY);
    };
    const touchEnd = () => { if (d?.active && d.touch) finish(true); };
    const noNativeDrag = (e: DragEvent) => e.preventDefault();
    const noMenu = (e: Event) => { if (d?.touch) e.preventDefault(); };

    root.addEventListener("pointerdown", down);
    root.addEventListener("dragstart", noNativeDrag);
    root.addEventListener("contextmenu", noMenu);
    document.addEventListener("touchmove", touchMove, { passive: false });
    document.addEventListener("touchend", touchEnd);
    document.addEventListener("touchcancel", touchEnd);
    return () => {
      finish(false);
      root.removeEventListener("pointerdown", down); root.removeEventListener("dragstart", noNativeDrag); root.removeEventListener("contextmenu", noMenu);
      document.removeEventListener("touchmove", touchMove); document.removeEventListener("touchend", touchEnd); document.removeEventListener("touchcancel", touchEnd);
    };
  }, [kind]);

  return (
    <>
      <div ref={board} className={className} style={style} data-board-kind={kind}>{children}</div>
      <p className={`tiny board-note${note.startsWith("Couldn't") ? " bad" : ""}`} role="status">{note}</p>
    </>
  );
}
