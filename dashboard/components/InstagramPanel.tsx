"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { browserDb } from "@/lib/supabase/browser";
import { Modal } from "@/components/client";
import { Glyph } from "@/components/Icon";
import { cadenceSummary, type Cadence } from "@/lib/ig-schedule";
import {
  igAddSticker, igCreatePost, igDelete, igPostNow, igRemoveSticker, igReorder, igRetry, igSaveCadence, igSetCaption, igSkip, igSyncDropboxNow,
} from "@/app/(app)/ig-actions";

// New Biz → Instagram posting: build stories and feed posts, queue them on a weekly cadence, approve Dropbox images.

type Frame = { url: string; w: number; h: number };
export type IgPostRow = {
  id: string; kind: "story" | "feed"; status: string; caption: string | null; frames: Frame[];
  scheduled_at: string | null; posted_at: string | null; error: string | null; source: string; created_at: string;
};
type Sticker = { id: string; url: string; name: string };
type Edit = {
  key: string; src: string; img: HTMLImageElement; from: "upload" | "link" | "dropbox"; inboxId?: string; link?: string;
  zoom: number; ox: number; oy: number;
  sticker: { id: string; x: number; y: number; size: number } | null;
};

const SIZE = { story: { w: 1080, h: 1920 }, feed: { w: 1080, h: 1350 } } as const;
const DAYS = ["S", "M", "T", "W", "T", "F", "S"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const loadImage = (src: string) => new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("Couldn't read that image")); i.src = src; });
async function blobImage(url: string) {
  const r = await fetch(url);
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error ?? `Couldn't load the image (${r.status})`); }
  const src = URL.createObjectURL(await r.blob());
  return { src, img: await loadImage(src) };
}

/** Where the picture sits in the frame: it always covers the frame; zoom and offset move it. */
function place(e: Edit, W: number, H: number) {
  const s = Math.max(W / e.img.naturalWidth, H / e.img.naturalHeight) * e.zoom;
  const w = e.img.naturalWidth * s, h = e.img.naturalHeight * s;
  const mx = (w - W) / 2, my = (h - H) / 2;
  const ox = Math.max(-mx, Math.min(mx, e.ox)), oy = Math.max(-my, Math.min(my, e.oy));
  return { x: (W - w) / 2 + ox, y: (H - h) / 2 + oy, w, h, ox, oy };
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const lines: string[] = [];
  for (const para of text.split(/\n/)) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const t = line ? `${line} ${word}` : word;
      if (ctx.measureText(t).width > max && line) { lines.push(line); line = word; } else line = t;
    }
    lines.push(line);
  }
  return lines;
}

/** Draw one frame at output size W×H. `k` scales it down for the on-screen preview. */
function draw(ctx: CanvasRenderingContext2D, e: Edit, W: number, H: number, k: number, stickers: Map<string, HTMLImageElement>, caption: string | null, capPos: "top" | "bottom") {
  ctx.save(); ctx.scale(k, k);
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  const p = place(e, W, H);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(e.img, p.x, p.y, p.w, p.h);
  if (e.sticker) {
    const im = stickers.get(e.sticker.id);
    if (im) { const sw = W * e.sticker.size, sh = sw * (im.naturalHeight / im.naturalWidth); ctx.drawImage(im, e.sticker.x * W - sw / 2, e.sticker.y * H - sh / 2, sw, sh); }
  }
  if (caption) {
    const fs = Math.round(W * 0.052);
    ctx.font = `600 ${fs}px Inter, "Helvetica Neue", Arial, sans-serif`;
    const lines = wrap(ctx, caption, W * 0.82).slice(0, 6), lh = fs * 1.22;
    const top = capPos === "top" ? H * 0.14 : H * 0.8 - lines.length * lh;
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = fs * 0.35; ctx.shadowOffsetY = fs * 0.04;
    lines.forEach((l, i) => ctx.fillText(l, W / 2, top + i * lh));
  }
  ctx.restore();
}

function when(iso: string | null, tz: string) {
  if (!iso) return "Not scheduled";
  return new Date(iso).toLocaleString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function InstagramPanel({ inbox, queue, posted, failed, cadence, stickers, connected, tz }: {
  inbox: IgPostRow[]; queue: IgPostRow[]; posted: IgPostRow[]; failed: IgPostRow[]; cadence: Cadence; stickers: Sticker[];
  connected: { instagram: string | null; dropbox: boolean; folder: string }; tz: string;
}) {
  const [kind, setKind] = useState<"story" | "feed">("story");
  const [edits, setEdits] = useState<Edit[]>([]);
  const [sel, setSel] = useState(0);
  const [caption, setCaption] = useState("");
  const [burn, setBurn] = useState(true);
  const [capPos, setCapPos] = useState<"top" | "bottom">("bottom");
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [order, setOrder] = useState(queue.map((q) => q.id));
  const [pending, start] = useTransition();
  const [stickerImgs, setStickerImgs] = useState(new Map<string, HTMLImageElement>());
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ mode: "pan" | "sticker"; x: number; y: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const stickerInput = useRef<HTMLInputElement>(null);
  const { w: W, h: H } = SIZE[kind];
  const PW = kind === "story" ? 252 : 288, k = PW / W;
  const cur = edits[sel];

  useEffect(() => setOrder(queue.map((q) => q.id)), [queue]);
  // Sticker PNGs are loaded as blobs so the canvas can still export.
  useEffect(() => {
    let live = true;
    Promise.all(stickers.map(async (s) => { try { return [s.id, (await blobImage(s.url)).img] as const; } catch { return null; } }))
      .then((all) => { if (live) setStickerImgs(new Map(all.filter(Boolean) as [string, HTMLImageElement][])); });
    return () => { live = false; };
  }, [stickers]);

  useEffect(() => {
    const c = canvas.current; if (!c || !cur) return;
    c.width = Math.round(W * k * 2); c.height = Math.round(H * k * 2);
    const ctx = c.getContext("2d")!; ctx.setTransform(2, 0, 0, 2, 0, 0);
    draw(ctx, cur, W, H, k, stickerImgs, kind === "story" && burn && sel === 0 ? caption.trim() || null : null, capPos);
  }, [cur, W, H, k, stickerImgs, caption, burn, capPos, kind, sel]);

  const patch = (i: number, p: Partial<Edit>) => setEdits((list) => list.map((e, j) => (j === i ? { ...e, ...p } : e)));
  const addEdit = (e: Omit<Edit, "key" | "zoom" | "ox" | "oy" | "sticker">) =>
    setEdits((list) => { const next = [...list, { ...e, key: crypto.randomUUID(), zoom: 1, ox: 0, oy: 0, sticker: null }]; setSel(next.length - 1); return next; });

  async function addFiles(files: FileList | File[]) {
    setMsg(null);
    for (const f of [...files].filter((f) => f.type.startsWith("image/"))) {
      try { const src = URL.createObjectURL(f); addEdit({ src, img: await loadImage(src), from: "upload" }); }
      catch { setMsg(`Couldn't read ${f.name}. Try a JPEG or PNG.`); }
    }
  }
  async function addLink() {
    const u = link.trim(); if (!u) return;
    setBusy(true); setMsg(null);
    try { const { src, img } = await blobImage(`/api/ig/image?url=${encodeURIComponent(u)}`); addEdit({ src, img, from: "link", link: u }); setLink(""); }
    catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }
  async function addInbox(id: string) {
    setBusy(true); setMsg(null);
    try { const { src, img } = await blobImage(`/api/ig/image?inbox=${id}`); addEdit({ src, img, from: "dropbox", inboxId: id }); }
    catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }
  const removeFrame = (i: number) => { setEdits((l) => l.filter((_, j) => j !== i)); setSel((s) => Math.max(0, Math.min(s, edits.length - 2))); };
  const moveFrame = (i: number, d: -1 | 1) => setEdits((l) => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; setSel(j); return n; });

  function pointerDown(ev: React.PointerEvent<HTMLCanvasElement>) {
    if (!cur) return;
    const r = ev.currentTarget.getBoundingClientRect(), px = (ev.clientX - r.left) / k, py = (ev.clientY - r.top) / k;
    let mode: "pan" | "sticker" = "pan";
    if (cur.sticker) {
      const im = stickerImgs.get(cur.sticker.id);
      const sw = W * cur.sticker.size, sh = im ? sw * (im.naturalHeight / im.naturalWidth) : sw;
      if (Math.abs(px - cur.sticker.x * W) < sw / 2 && Math.abs(py - cur.sticker.y * H) < sh / 2) mode = "sticker";
    }
    drag.current = { mode, x: ev.clientX, y: ev.clientY };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  }
  function pointerMove(ev: React.PointerEvent<HTMLCanvasElement>) {
    const d = drag.current; if (!d || !cur) return;
    const dx = (ev.clientX - d.x) / k, dy = (ev.clientY - d.y) / k;
    d.x = ev.clientX; d.y = ev.clientY;
    if (d.mode === "sticker" && cur.sticker) patch(sel, { sticker: { ...cur.sticker, x: Math.min(1, Math.max(0, cur.sticker.x + dx / W)), y: Math.min(1, Math.max(0, cur.sticker.y + dy / H)) } });
    else { const p = place({ ...cur, ox: cur.ox + dx, oy: cur.oy + dy }, W, H); patch(sel, { ox: p.ox, oy: p.oy }); }
  }

  async function uploadSticker(f: File) {
    if (f.type !== "image/png") { setMsg("Stickers need to be PNG files (so they can have a see-through background)."); return; }
    const sb = browserDb(), path = `ig/stickers/${crypto.randomUUID()}.png`;
    const { error } = await sb.storage.from("media").upload(path, f, { cacheControl: "31536000", contentType: "image/png" });
    if (error) { setMsg(`Couldn't upload: ${error.message}`); return; }
    await igAddSticker(sb.storage.from("media").getPublicUrl(path).data.publicUrl, f.name.replace(/\.png$/i, ""));
  }

  async function finish(now: boolean) {
    if (!edits.length) { setMsg("Add an image first."); return; }
    setBusy(true); setMsg(now ? "Posting…" : "Saving…");
    try {
      const sb = browserDb(), frames: Frame[] = [];
      for (let i = 0; i < edits.length; i++) {
        const c = document.createElement("canvas"); c.width = W; c.height = H;
        draw(c.getContext("2d")!, edits[i], W, H, 1, stickerImgs, kind === "story" && burn && i === 0 ? caption.trim() || null : null, capPos);
        const blob = await new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("Couldn't render the frame"))), "image/jpeg", 0.92));
        const path = `ig/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.jpg`;
        const { error } = await sb.storage.from("media").upload(path, blob, { cacheControl: "31536000", contentType: "image/jpeg" });
        if (error) throw new Error(`Couldn't upload: ${error.message}`);
        frames.push({ url: sb.storage.from("media").getPublicUrl(path).data.publicUrl, w: W, h: H });
      }
      const src = edits.every((e) => e.from === "dropbox") ? "dropbox" : edits.some((e) => e.from === "link") ? "link" : "upload";
      const r = await igCreatePost({
        kind, caption: caption.trim(), frames, source: src, sourceRef: edits.find((e) => e.link)?.link ?? null,
        inboxIds: edits.map((e) => e.inboxId).filter(Boolean) as string[],
      });
      if (r.error) throw new Error(r.error);
      if (now && r.id) { const out = await igPostNow(r.id); setMsg(out === "posted" ? "Posted to Instagram." : `Saved to the queue, but posting failed: ${out.replace(/^failed: /, "")}`); }
      else setMsg("Added to the queue.");
      edits.forEach((e) => URL.revokeObjectURL(e.src));
      setEdits([]); setCaption(""); setSel(0);
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }

  const reorder = (ids: string[]) => { setOrder(ids); start(() => igReorder(ids)); };
  const byId = new Map(queue.map((q) => [q.id, q]));
  const dragRow = useRef<string | null>(null);
  const thumb = (f: Frame | undefined, story: boolean, w = 34) => f
    ? <span className="ig-th" style={{ width: w, height: Math.round(w * (story ? 16 / 9 : 1.25)), backgroundImage: `url("${f.url}")` }} />
    : <span className="ig-th" style={{ width: w, height: Math.round(w * 16 / 9) }} />;

  return (
    <div className="ig">
      <div className="ig-top">
        <span className={`chip ${connected.instagram ? "ig-ok" : "ig-warn"}`}>{connected.instagram ? `● @${connected.instagram}` : "Instagram not connected"}</span>
        <span className="chip ig-cad"><Glyph name="calendar" size={14} /> {cadenceSummary(cadence)}</span>
        <Modal title="Posting cadence" className="btn ghost sm" label={<><Glyph name="setting" size={15} /> Cadence</>}>
          <form action={igSaveCadence} className="ig-cadence">
            {(["story", "feed"] as const).map((k) => (
              <fieldset key={k}>
                <legend>{k === "story" ? "Stories" : "Feed posts"}</legend>
                <div className="ig-days">
                  {DAYS.map((d, i) => (
                    <label key={i} title={DAY_NAMES[i]}><input type="checkbox" name={`${k}_days`} value={i} defaultChecked={(k === "story" ? cadence.story_days : cadence.feed_days).includes(i)} /><span>{d}</span></label>
                  ))}
                </div>
                <label className="ig-time">at <input type="time" name={`${k}_time`} defaultValue={k === "story" ? cadence.story_time : cadence.feed_time} /></label>
              </fieldset>
            ))}
            <p className="small muted">Each day you tick posts the next item of that kind from the queue, in order. Times are {tz.replace(/_/g, " ")}.</p>
            <label className="ig-check"><input type="checkbox" name="paused" defaultChecked={cadence.paused} /> Pause posting</label>
            <div className="row" style={{ justifyContent: "flex-end" }}><button className="btn" type="submit">Save cadence</button></div>
          </form>
        </Modal>
      </div>

      <div className="ig-cols">
        {/* ---- Composer ---- */}
        <div className="ig-compose">
          <div className="ig-h">New post</div>
          <div className={`ig-drop${over ? " over" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); addFiles(e.dataTransfer.files); }}>
            <div className="ig-frames">
              {edits.map((e, i) => (
                <button key={e.key} type="button" className={`ig-frame${i === sel ? " on" : ""}`} onClick={() => setSel(i)} aria-label={`Frame ${i + 1}`}>
                  <img src={e.src} alt="" style={{ aspectRatio: kind === "story" ? "9 / 16" : "4 / 5" }} />
                  <span className="ig-n">{i + 1}</span>
                </button>
              ))}
              <button type="button" className="ig-add" onClick={() => fileInput.current?.click()}>
                <Glyph name="add" size={22} /><span>Drop images<br />or click</span>
              </button>
              <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
            </div>
            <div className="ig-link">
              <input placeholder="…or paste an image link" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } }} />
              <button type="button" className="btn ghost sm" disabled={busy || !link.trim()} onClick={addLink}>Add</button>
            </div>

            {cur ? (
              <div className="ig-editor">
                <canvas ref={canvas} style={{ width: W * k, height: H * k }} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={() => { drag.current = null; }}
                  aria-label="Preview. Drag to move the picture, or drag the sticker." />
                <div className="ig-tools">
                  <div className="small muted">Frame {sel + 1} of {edits.length}. Drag the picture to frame it.</div>
                  <label>Zoom<input type="range" min={1} max={4} step={0.01} value={cur.zoom} onChange={(e) => patch(sel, { zoom: Number(e.target.value) })} /></label>
                  <label>Sticker
                    <select value={cur.sticker?.id ?? ""} onChange={(e) => patch(sel, { sticker: e.target.value ? { id: e.target.value, x: cur.sticker?.x ?? 0.5, y: cur.sticker?.y ?? 0.15, size: cur.sticker?.size ?? 0.3 } : null })}>
                      <option value="">None</option>
                      {stickers.map((s) => <option key={s.id} value={s.id}>{s.name || "Sticker"}</option>)}
                    </select>
                  </label>
                  {cur.sticker ? <label>Sticker size<input type="range" min={0.05} max={1} step={0.01} value={cur.sticker.size} onChange={(e) => patch(sel, { sticker: { ...cur.sticker!, size: Number(e.target.value) } })} /></label> : null}
                  <div className="row" style={{ gap: 6 }}>
                    <button type="button" className="btn ghost sm" onClick={() => moveFrame(sel, -1)} disabled={sel === 0} aria-label="Move frame earlier"><Glyph name="back" size={14} /></button>
                    <button type="button" className="btn ghost sm" onClick={() => moveFrame(sel, 1)} disabled={sel === edits.length - 1} aria-label="Move frame later"><Glyph name="arrow" size={14} /></button>
                    <button type="button" className="btn ghost sm" onClick={() => removeFrame(sel)}>Remove frame</button>
                  </div>
                  <details className="ig-stickers">
                    <summary>Manage stickers</summary>
                    <div className="ig-sticker-list">
                      {stickers.map((s) => (
                        <span key={s.id} className="ig-sticker"><img src={s.url} alt="" /><span>{s.name}</span>
                          <button type="button" aria-label={`Remove ${s.name}`} onClick={() => start(() => igRemoveSticker(s.id))}><Glyph name="close" size={12} /></button></span>
                      ))}
                    </div>
                    <button type="button" className="btn ghost sm" onClick={() => stickerInput.current?.click()}>+ Upload a PNG</button>
                    <input ref={stickerInput} type="file" accept="image/png" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadSticker(f); e.target.value = ""; }} />
                  </details>
                </div>
              </div>
            ) : <p className="small muted" style={{ margin: 0 }}>Several images make a cluster: a story posts them one after another, a feed post becomes a carousel (up to 10).</p>}

            <div className="seg ig-seg" role="tablist">
              {(["story", "feed"] as const).map((k2) => <button key={k2} type="button" role="tab" aria-selected={kind === k2} onClick={() => setKind(k2)}>{k2 === "story" ? "Story" : "Feed post"}</button>)}
            </div>
            <label className="ig-cap">Caption
              <textarea rows={2} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder={kind === "story" ? "Optional. Written on the first frame." : "The post's caption"} />
            </label>
            {kind === "story" ? (
              <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
                <label className="ig-check"><input type="checkbox" checked={burn} onChange={(e) => setBurn(e.target.checked)} /> Write the caption on the first frame</label>
                {burn ? <select value={capPos} onChange={(e) => setCapPos(e.target.value as "top" | "bottom")} aria-label="Caption position" style={{ width: "auto" }}><option value="bottom">Near the bottom</option><option value="top">Near the top</option></select> : null}
              </div>
            ) : null}
            <div className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <button type="button" className="btn sm" disabled={busy || !edits.length} onClick={() => finish(false)}>Add to queue</button>
              <button type="button" className="btn ghost sm" disabled={busy || !edits.length || !connected.instagram} onClick={() => finish(true)}>Post now</button>
              {msg ? <span className="small">{msg}</span> : null}
            </div>
          </div>

          <div className="row ig-h" style={{ justifyContent: "space-between", marginTop: 22 }}>
            <span>On deck · {inbox.length}</span>
            {connected.dropbox && connected.folder ? <button type="button" className="btn ghost sm" disabled={pending} onClick={() => start(async () => { setMsg(`Dropbox: ${await igSyncDropboxNow()}`); })}>Check Dropbox</button> : null}
          </div>
          {!connected.dropbox || !connected.folder
            ? <p className="small muted">Connect Dropbox and choose a folder in <a href="/settings#instagram">Settings</a>. New images there show up here for you to approve.</p>
            : inbox.length ? (
              <div className="ig-deck">
                {inbox.map((p) => (
                  <div key={p.id} className="ig-deck-item">
                    <span className="ig-th" style={{ width: "100%", aspectRatio: "3 / 2", backgroundImage: `url("/api/ig/image?inbox=${p.id}&thumb=1")` }} />
                    <div className="row" style={{ gap: 4 }}>
                      <button type="button" className="btn sm" disabled={busy || edits.some((e) => e.inboxId === p.id)} onClick={() => addInbox(p.id)}>{edits.some((e) => e.inboxId === p.id) ? "Added" : "Approve"}</button>
                      <button type="button" className="btn ghost sm" onClick={() => start(() => igSkip(p.id))}>Skip</button>
                    </div>
                  </div>
                ))}
              </div>
            ) : <p className="small muted">Nothing new in {connected.folder}.</p>}
        </div>

        {/* ---- Queue ---- */}
        <div className="ig-queue">
          <div className="row ig-h" style={{ justifyContent: "space-between" }}><span>Queue · {queue.length}</span><span className="small muted" style={{ textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>Drag or use the arrows to change the order</span></div>
          {failed.map((p) => (
            <div key={p.id} className="ig-row ig-failed">
              <div className="ig-thumbs">{p.frames.slice(0, 4).map((f, i) => <span key={i}>{thumb(f, p.kind === "story")}</span>)}</div>
              <div className="grow"><div className="rowtitle">Didn’t post</div><div className="meta">{p.error}</div></div>
              <button type="button" className="btn sm" onClick={() => start(() => igRetry(p.id))}>Retry</button>
              <button type="button" className="ig-ib" aria-label="Delete" onClick={() => start(() => igDelete(p.id))}><Glyph name="trash" size={18} /></button>
            </div>
          ))}
          {order.map((id, i) => {
            const p = byId.get(id); if (!p) return null;
            return (
              <div key={id} className="ig-row" draggable
                onDragStart={() => { dragRow.current = id; }} onDragOver={(e) => e.preventDefault()}
                onDrop={() => { const from = dragRow.current; if (!from || from === id) return; const n = order.filter((x) => x !== from); n.splice(n.indexOf(id) + (order.indexOf(from) < i ? 1 : 0), 0, from); reorder(n); }}>
                <span className="ig-grip" aria-hidden="true">⋮⋮</span>
                <div className="ig-thumbs">{p.frames.slice(0, 4).map((f, j) => <span key={j}>{thumb(f, p.kind === "story")}</span>)}{p.frames.length > 4 ? <span className="small muted">+{p.frames.length - 4}</span> : null}</div>
                <div className="grow">
                  <div className="rowtitle">{when(p.scheduled_at, tz)}</div>
                  <div className="meta">{p.kind === "story" ? `Story · ${p.frames.length} frame${p.frames.length === 1 ? "" : "s"}` : p.frames.length > 1 ? `Carousel · ${p.frames.length}` : "Feed post"}{p.caption ? <> · <span className="ig-capline">{p.caption}</span></> : null}</div>
                </div>
                <span className="ig-acts">
                  <button type="button" className="ig-ib" aria-label="Earlier" disabled={i === 0} onClick={() => { const n = [...order]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; reorder(n); }}><Glyph name="up" size={16} /></button>
                  <button type="button" className="ig-ib" aria-label="Later" disabled={i === order.length - 1} onClick={() => { const n = [...order]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; reorder(n); }}><Glyph name="down" size={16} /></button>
                  <Modal title="Edit caption" className="ig-ib" ariaLabel="Edit caption" label={<Glyph name="edit" size={18} />}>
                    <form action={async (f) => { await igSetCaption(p.id, String(f.get("caption") ?? "")); }}>
                      <textarea name="caption" rows={4} defaultValue={p.caption ?? ""} style={{ width: "100%" }} />
                      <p className="small muted">{p.kind === "story" ? "Stories can't carry a caption on Instagram. This one is only a note for you; text written on the image stays as it is." : "This is the caption Instagram shows under the post."}</p>
                      <div className="row" style={{ justifyContent: "flex-end" }}><button className="btn" type="submit">Save</button></div>
                    </form>
                  </Modal>
                  <button type="button" className="ig-ib" aria-label="Post now" title="Post now" disabled={!connected.instagram || pending} onClick={() => start(async () => { const r = await igPostNow(p.id); setMsg(r === "posted" ? "Posted to Instagram." : r); })}><Glyph name="external" size={16} /></button>
                  <button type="button" className="ig-ib" aria-label="Delete" onClick={() => start(() => igDelete(p.id))}><Glyph name="trash" size={18} /></button>
                </span>
              </div>
            );
          })}
          {!queue.length && !failed.length ? <p className="small muted">Nothing queued. Build a post on the left and add it.</p> : null}

          <div className="ig-h" style={{ marginTop: 22 }}>Posted</div>
          {posted.length ? (
            <div className="ig-posted">
              {posted.map((p) => (
                <div key={p.id} className="ig-posted-item">{thumb(p.frames[0], p.kind === "story", 30)}
                  <div><div className="ig-pd">{p.posted_at ? new Date(p.posted_at).toLocaleDateString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }) : ""}</div>
                    <div className="small muted">{p.kind === "story" ? `Story · ${p.frames.length}` : p.frames.length > 1 ? `Carousel · ${p.frames.length}` : "Feed post"}</div></div>
                </div>
              ))}
            </div>
          ) : <p className="small muted">Nothing posted from here yet.</p>}
        </div>
      </div>
    </div>
  );
}
