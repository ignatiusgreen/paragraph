import "server-only";
import { adminDb } from "./supabase/admin";
import { igSlots, type Cadence, DEFAULT_CADENCE, readCadence } from "./ig-schedule";

// Instagram posting for @paragraphfilms: a queue of stories and feed posts published on a weekly cadence.
// Publishing uses Instagram's Content Publishing API. Images must sit at a public address when they post,
// so the dashboard renders each frame to a JPEG in the browser and stores it in Supabase storage first.

export type IgFrame = { url: string; w: number; h: number };
export type IgPost = {
  id: string; kind: "story" | "feed"; status: "inbox" | "used" | "skipped" | "queued" | "posting" | "posted" | "failed";
  caption: string | null; frames: IgFrame[]; position: number; scheduled_at: string | null; posted_at: string | null;
  ig_media_ids: string[]; error: string | null; source: string; source_ref: string | null; created_at: string;
};
export type { Cadence };
export { DEFAULT_CADENCE, readCadence };

type Db = ReturnType<typeof adminDb>;
const setting = async (db: Db, key: string) => (await db.from("settings").select("value").eq("key", key).maybeSingle()).data?.value as unknown;
const put = (db: Db, key: string, value: unknown) => db.from("settings").upsert({ key, value, updated_at: new Date().toISOString() });

// ---------------- Instagram connection ----------------
/** The publishing token and account: pasted in Settings (kept fresh by the cron), else the Vercel variables. */
export async function igAuth(db: Db = adminDb()) {
  const saved = (await setting(db, "instagram_auth")) as { token?: string; user_id?: string; refreshed_at?: string } | null;
  const token = saved?.token || process.env.INSTAGRAM_ACCESS_TOKEN || "";
  const userId = saved?.user_id || process.env.INSTAGRAM_USER_ID || "";
  return token && userId ? { token, userId, refreshedAt: saved?.refreshed_at ?? null, saved: !!saved?.token } : null;
}
const hostFor = (token: string) => (token.startsWith("IG") ? "https://graph.instagram.com/v24.0" : "https://graph.facebook.com/v24.0");

async function api(token: string, path: string, params: Record<string, string>, method: "GET" | "POST" = "POST") {
  const url = new URL(`${hostFor(token)}/${path}`);
  const body = new URLSearchParams({ ...params, access_token: token });
  const res = method === "GET" ? await fetch(`${url}?${body}`, { cache: "no-store" }) : await fetch(url, { method, body, cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string } };
  if (!res.ok || json.error) throw new Error(json.error?.message || `Instagram said ${res.status}`);
  return json;
}

/** Instagram Login tokens last 60 days; refresh them weekly so posting never stops. */
export async function refreshIgToken(db: Db = adminDb()) {
  const auth = await igAuth(db);
  if (!auth?.saved || !auth.token.startsWith("IG")) return "skipped";
  if (auth.refreshedAt && Date.now() - +new Date(auth.refreshedAt) < 6 * 864e5) return "fresh";
  const res = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(auth.token)}`, { cache: "no-store" });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; error?: { message?: string } };
  if (!j.access_token) return `refresh failed: ${j.error?.message ?? res.status}`;
  const prev = ((await setting(db, "instagram_auth")) ?? {}) as Record<string, unknown>;
  await put(db, "instagram_auth", { ...prev, token: j.access_token, user_id: auth.userId, refreshed_at: new Date().toISOString() });
  return "refreshed";
}

/** Check a pasted token: returns the account it belongs to. */
export async function igWhoAmI(token: string) {
  if (!token.startsWith("IG")) {
    // Unified Login (new Meta apps): the token belongs to a system user; the Instagram account is assigned to it.
    const j = await api(token, "me/assigned_instagram_accounts", { fields: "id,username" }, "GET").catch(() => null);
    const list = (j?.data ?? []) as { id?: string; username?: string }[];
    const acct = list.find((a) => a.username?.toLowerCase() === "paragraphfilms") ?? list[0];
    if (acct?.id) return { id: String(acct.id), username: String(acct.username ?? "") };
  }
  const j = await api(token, "me", { fields: "id,username" }, "GET");
  return { id: String(j.user_id ?? j.id), username: String(j.username ?? "") };
}

async function waitReady(token: string, id: string) {
  for (let i = 0; i < 20; i++) {
    const j = await api(token, id, { fields: "status_code" }, "GET").catch(() => ({ status_code: "IN_PROGRESS" }));
    if (j.status_code === "FINISHED" || j.status_code === undefined) return;
    if (j.status_code === "ERROR" || j.status_code === "EXPIRED") throw new Error(`Instagram couldn't process the image (${j.status_code})`);
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("Instagram took too long to process the image");
}

/** Publish one post. A story posts each frame as its own story, in order; a feed post with several frames is a carousel. */
export async function publishPost(post: IgPost, db: Db = adminDb()) {
  const auth = await igAuth(db);
  if (!auth) throw new Error("Instagram isn't connected. Add the publishing token in Settings.");
  const { token, userId } = auth;
  const ids: string[] = [];
  if (!post.frames.length) throw new Error("This post has no images");
  if (post.kind === "story") {
    for (const f of post.frames) {
      const c = await api(token, `${userId}/media`, { image_url: f.url, media_type: "STORIES" });
      await waitReady(token, String(c.id));
      const p = await api(token, `${userId}/media_publish`, { creation_id: String(c.id) });
      ids.push(String(p.id));
    }
  } else if (post.frames.length === 1) {
    const c = await api(token, `${userId}/media`, { image_url: post.frames[0].url, caption: post.caption ?? "" });
    await waitReady(token, String(c.id));
    ids.push(String((await api(token, `${userId}/media_publish`, { creation_id: String(c.id) })).id));
  } else {
    const children: string[] = [];
    for (const f of post.frames.slice(0, 10)) children.push(String((await api(token, `${userId}/media`, { image_url: f.url, is_carousel_item: "true" })).id));
    for (const c of children) await waitReady(token, c);
    const c = await api(token, `${userId}/media`, { media_type: "CAROUSEL", children: children.join(","), caption: post.caption ?? "" });
    await waitReady(token, String(c.id));
    ids.push(String((await api(token, `${userId}/media_publish`, { creation_id: String(c.id) })).id));
  }
  return ids;
}

/** Post one queued item now and record the outcome. */
export async function postNow(id: string, db: Db = adminDb()) {
  const { data } = await db.from("ig_posts").update({ status: "posting", error: null }).eq("id", id).in("status", ["queued", "failed"]).select("*").maybeSingle();
  if (!data) return "not queued";
  try {
    const ids = await publishPost(data as IgPost, db);
    await db.from("ig_posts").update({ status: "posted", posted_at: new Date().toISOString(), ig_media_ids: ids, scheduled_at: null }).eq("id", id);
    return "posted";
  } catch (e) {
    await db.from("ig_posts").update({ status: "failed", error: (e as Error).message }).eq("id", id);
    return `failed: ${(e as Error).message}`;
  }
}

// ---------------- Schedule ----------------
/** Give every queued post its slot: stories take the story slots in queue order, feed posts the feed slots. */
export async function reschedule(tz: string, db: Db = adminDb()) {
  const cadence = readCadence(await setting(db, "ig_cadence"));
  const { data } = await db.from("ig_posts").select("id,kind,position,created_at").eq("status", "queued").order("position").order("created_at");
  const posts = (data ?? []) as Pick<IgPost, "id" | "kind">[];
  for (const kind of ["story", "feed"] as const) {
    const mine = posts.filter((p) => p.kind === kind);
    const slots = igSlots(cadence, kind, tz, new Date(), mine.length);
    for (let i = 0; i < mine.length; i++) await db.from("ig_posts").update({ scheduled_at: slots[i]?.toISOString() ?? null }).eq("id", mine[i].id);
  }
}

/** Every 15 minutes: publish what is due (one story and one feed post at most per run). */
export async function publishDue(tz: string, db: Db = adminDb()) {
  const cadence = readCadence(await setting(db, "ig_cadence"));
  if (cadence.paused) return "paused";
  const out: string[] = [];
  for (const kind of ["story", "feed"] as const) {
    const { data } = await db.from("ig_posts").select("id").eq("status", "queued").eq("kind", kind).lte("scheduled_at", new Date().toISOString()).order("scheduled_at").limit(1);
    if (data?.[0]) out.push(`${kind}: ${await postNow(data[0].id, db)}`);
  }
  if (out.length) await reschedule(tz, db);
  return out.length ? out.join("; ") : "nothing due";
}

// ---------------- Dropbox ----------------
// New images in a Dropbox folder land "On deck"; jG approves each before it joins the queue.
const IMAGE = /\.(jpe?g|png|webp|heic|heif|gif)$/i;
export const dropboxConfigured = () => !!process.env.DROPBOX_APP_KEY && !!process.env.DROPBOX_APP_SECRET;

export async function dropboxToken(db: Db = adminDb()) {
  const auth = (await setting(db, "dropbox_auth")) as { refresh_token?: string } | null;
  if (!auth?.refresh_token || !dropboxConfigured()) return null;
  const res = await fetch("https://api.dropboxapi.com/oauth2/token", {
    method: "POST", cache: "no-store",
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: auth.refresh_token, client_id: process.env.DROPBOX_APP_KEY!, client_secret: process.env.DROPBOX_APP_SECRET! }),
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string };
  return j.access_token ?? null;
}

export async function syncDropbox(db: Db = adminDb()) {
  const folder = String((await setting(db, "ig_dropbox_folder")) ?? "").trim();
  if (!folder) return "no folder set";
  const token = await dropboxToken(db);
  if (!token) return "Dropbox not connected";
  const call = (path: string, body: unknown) => fetch(`https://api.dropboxapi.com/2/${path}`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store",
  }).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j?.error_summary ?? `Dropbox said ${r.status}`); return j; });
  const files: { path_lower: string; name: string }[] = [];
  // On a team account, the web shows paths from the team root ("/Jonathan Green/…") while the API starts in the
  // member's own folder, so if the full path isn't found, try it without its first folder.
  const want = folder === "/" ? "" : folder.replace(/\/$/, "");
  let page;
  try { page = await call("files/list_folder", { path: want, recursive: false, limit: 500 }); }
  catch (e) {
    const inner = want.replace(/^\/[^/]+/, "");
    if (!/not_found/.test((e as Error).message) || !inner) throw e;
    page = await call("files/list_folder", { path: inner, recursive: false, limit: 500 });
  }
  for (let n = 0; ; n++) {
    for (const e of page.entries ?? []) if (e[".tag"] === "file" && IMAGE.test(e.name)) files.push(e);
    if (!page.has_more || n > 10) break;
    page = await call("files/list_folder/continue", { cursor: page.cursor });
  }
  if (!files.length) return "0 images";
  const { data: known } = await db.from("ig_posts").select("source_ref").eq("source", "dropbox").in("source_ref", files.map((f) => f.path_lower));
  const seen = new Set((known ?? []).map((k) => k.source_ref));
  const fresh = files.filter((f) => !seen.has(f.path_lower)).map((f) => ({ status: "inbox", kind: "story", source: "dropbox", source_ref: f.path_lower, caption: null }));
  if (fresh.length) await db.from("ig_posts").insert(fresh);
  await put(db, "ig_dropbox_status", { at: new Date().toISOString(), found: files.length, added: fresh.length });
  return `${fresh.length} new`;
}

// Dropbox-API-Arg must be plain ASCII: escape anything else as \uXXXX.
const arg = (v: unknown) => JSON.stringify(v).replace(/[\u007f-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));

/** The bytes of a Dropbox file (full size or a thumbnail) for the editor. */
export async function dropboxFile(path: string, thumb: boolean, db: Db = adminDb()) {
  const token = await dropboxToken(db);
  if (!token) throw new Error("Dropbox not connected");
  // HEIC (iPhone photos) can't be drawn by most browsers: ask Dropbox for a large JPEG instead.
  const heic = /\.hei[cf]$/i.test(path);
  const res = thumb || heic
    ? await fetch("https://content.dropboxapi.com/2/files/get_thumbnail_v2", { method: "POST", cache: "no-store", headers: { Authorization: `Bearer ${token}`, "Dropbox-API-Arg": arg({ resource: { ".tag": "path", path }, format: "jpeg", size: thumb ? "w480h320" : "w2048h1536", mode: "fitone_bestfit" }) } })
    : await fetch("https://content.dropboxapi.com/2/files/download", { method: "POST", cache: "no-store", headers: { Authorization: `Bearer ${token}`, "Dropbox-API-Arg": arg({ path }) } });
  if (!res.ok) throw new Error(`Dropbox said ${res.status}`);
  return res;
}
