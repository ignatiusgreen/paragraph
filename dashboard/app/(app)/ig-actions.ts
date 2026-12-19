"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getMe, getTz } from "@/lib/data";
import { adminDb } from "@/lib/supabase/admin";
import { igWhoAmI, postNow, reschedule, syncDropbox, type IgFrame } from "@/lib/instagram";
import { readCadence } from "@/lib/ig-schedule";

// Instagram posting panel on New Biz.
async function guard() {
  if (!(await getMe())) throw new Error("Not signed in");
  return adminDb();
}
const done = async () => { await reschedule(await getTz()); revalidatePath("/bizdev"); };
const put = (db: ReturnType<typeof adminDb>, key: string, value: unknown) => db.from("settings").upsert({ key, value, updated_at: new Date().toISOString() });
// Only images this app uploaded to its own storage can be posted.
const STORAGE = { test: (u: string) => !!process.env.NEXT_PUBLIC_SUPABASE_URL && u.startsWith(`${process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "")}/storage/v1/object/public/media/ig/`) };

/** A finished post from the editor: frames are JPEGs already uploaded to storage. */
export async function igCreatePost(input: { kind: "story" | "feed"; caption: string; frames: IgFrame[]; source: string; sourceRef?: string | null; inboxIds?: string[] }) {
  const db = await guard();
  const frames = input.frames.filter((f) => STORAGE.test(f.url)).slice(0, input.kind === "feed" ? 10 : 20)
    .map((f) => ({ url: f.url, w: Math.round(Number(f.w) || 1080), h: Math.round(Number(f.h) || 1920) }));
  if (!frames.length) return { error: "Add at least one image" };
  const { data: last } = await db.from("ig_posts").select("position").eq("status", "queued").order("position", { ascending: false }).limit(1);
  const { data: row, error } = await db.from("ig_posts").insert({
    kind: input.kind === "feed" ? "feed" : "story", status: "queued", caption: input.caption.slice(0, 2200) || null, frames,
    position: (last?.[0]?.position ?? 0) + 1, source: ["upload", "link", "dropbox"].includes(input.source) ? input.source : "upload", source_ref: input.sourceRef?.slice(0, 1000) ?? null,
  }).select("id").single();
  if (error) return { error: error.message };
  if (input.inboxIds?.length) await db.from("ig_posts").update({ status: "used" }).in("id", input.inboxIds).eq("status", "inbox");
  await done();
  return { ok: true, id: row!.id as string };
}

export async function igSetCaption(id: string, caption: string) {
  const db = await guard();
  await db.from("ig_posts").update({ caption: caption.slice(0, 2200) || null }).eq("id", id);
  revalidatePath("/bizdev");
}

/** New queue order (queued post ids, first to last). */
export async function igReorder(ids: string[]) {
  const db = await guard();
  for (let i = 0; i < ids.length; i++) await db.from("ig_posts").update({ position: i + 1 }).eq("id", ids[i]).eq("status", "queued");
  await done();
}

export async function igDelete(id: string) {
  const db = await guard();
  await db.from("ig_posts").delete().eq("id", id).in("status", ["queued", "failed", "posted"]);
  await done();
}

export async function igPostNow(id: string) {
  const db = await guard();
  const r = await postNow(id, db);
  await done();
  return r;
}

export async function igRetry(id: string) {
  const db = await guard();
  await db.from("ig_posts").update({ status: "queued", error: null }).eq("id", id).eq("status", "failed");
  await done();
}

export async function igSkip(id: string) {
  const db = await guard();
  await db.from("ig_posts").update({ status: "skipped" }).eq("id", id).eq("status", "inbox");
  revalidatePath("/bizdev");
}

export async function igSaveCadence(f: FormData) {
  const db = await guard();
  const days = (k: string) => f.getAll(k).map(Number);
  await put(db, "ig_cadence", readCadence({
    story_days: days("story_days"), story_time: String(f.get("story_time") ?? ""),
    feed_days: days("feed_days"), feed_time: String(f.get("feed_time") ?? ""), paused: f.get("paused") === "on",
  }));
  await done();
}

/** PNG overlays ("stickers") for the editor. */
export async function igAddSticker(url: string, name: string) {
  const db = await guard();
  if (!STORAGE.test(url)) return;
  const { data } = await db.from("settings").select("value").eq("key", "ig_stickers").maybeSingle();
  const list = Array.isArray(data?.value) ? (data!.value as { id: string; url: string; name: string }[]) : [];
  await put(db, "ig_stickers", [...list, { id: randomUUID(), url, name: name.slice(0, 60) }].slice(-40));
  revalidatePath("/bizdev");
}

export async function igRemoveSticker(id: string) {
  const db = await guard();
  const { data } = await db.from("settings").select("value").eq("key", "ig_stickers").maybeSingle();
  const list = Array.isArray(data?.value) ? (data!.value as { id: string }[]) : [];
  await put(db, "ig_stickers", list.filter((s) => s.id !== id));
  revalidatePath("/bizdev");
}

/** Settings: the Instagram publishing token and the Dropbox folder that feeds On deck. */
export async function igSaveConnection(f: FormData) {
  const db = await guard();
  const token = String(f.get("ig_token") ?? "").trim();
  const folder = String(f.get("dropbox_folder") ?? "").trim();
  const flash = async (m: string) => { const { cookies } = await import("next/headers"); (await cookies()).set("flash", m, { maxAge: 60, path: "/" }); };
  const notes: string[] = [];
  if (token) {
    try {
      const me = await igWhoAmI(token);
      await put(db, "instagram_auth", { token, user_id: me.id, username: me.username, refreshed_at: new Date().toISOString() });
      notes.push(`Instagram connected as @${me.username}`);
    } catch (e) { notes.push(`Instagram didn't accept that token: ${(e as Error).message}`); }
  }
  if (f.has("dropbox_folder")) {
    await put(db, "ig_dropbox_folder", folder ? (folder.startsWith("/") ? folder : `/${folder}`) : "");
    if (folder) notes.push(`Dropbox: ${await syncDropbox(db).catch((e) => (e as Error).message)}`);
  }
  if (notes.length) await flash(notes.join(". "));
  revalidatePath("/settings"); revalidatePath("/bizdev");
}

export async function igSyncDropboxNow() {
  const db = await guard();
  const r = await syncDropbox(db).catch((e) => (e as Error).message);
  revalidatePath("/bizdev");
  return r;
}

export async function igDisconnect(f: FormData) {
  const db = await guard();
  const which = String(f.get("provider") ?? "");
  const key = which === "instagram" ? "instagram_auth" : which === "dropbox" ? "dropbox_auth" : null;
  if (!key) return;
  await db.from("settings").delete().eq("key", key);
  revalidatePath("/settings"); revalidatePath("/bizdev");
}
