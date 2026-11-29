import "server-only";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminDb } from "./supabase/admin";
import { hasServiceKey } from "./integrations";
import { driveTrash, driveUploadFromUrl, moodFolder } from "./google";
import { BROWSER_UA, linkPreview, publicUrl } from "./link-preview";
import type { MoodItem } from "./types";

// Mood board logic shared by the project page and the assistant API.

export const fileName = (item: MoodItem) => {
  const ext = (item.image_url?.split("?")[0].match(/\.(jpe?g|png|gif|webp|avif|heic)$/i)?.[1] ?? "jpg").toLowerCase();
  const base = (item.title || (item.source_url ? new URL(item.source_url).hostname : "image")).replace(/[\\/:*?"<>|\n\r]+/g, " ").trim().slice(0, 80) || "image";
  return `${base}.${ext}`;
};

/** Copy a board item's image into the project's Google Drive folder, after the response has been sent. */
export function mirrorToDrive(item: MoodItem) {
  if (!item.image_url || !hasServiceKey()) return;
  after(async () => {
    try {
      const folder = await moodFolder(item.project_id);
      if (!folder) return;
      const id = await driveUploadFromUrl(folder, fileName(item), item.image_url!, item.source_url ? `From ${item.source_url}` : "Mood board image");
      await adminDb().from("mood_items").update({ drive_file_id: id }).eq("id", item.id);
    } catch (e) {
      console.warn("Mood board: Drive copy failed:", (e as Error).message);
    }
  });
}

/** Save a copy of a remote image in our own storage, so it keeps showing if the site blocks embedding or takes it down. */
export async function keepCopy(projectId: string, url: string): Promise<string> {
  if (!hasServiceKey()) return url;
  try {
    const u = new URL(url);
    if (!publicUrl(u)) return url;
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12000), headers: { "user-agent": BROWSER_UA, accept: "image/*" } });
    const type = res.headers.get("content-type")?.split(";")[0] ?? "";
    if (!res.ok || !type.startsWith("image/")) return url;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!bytes.length || bytes.length > 15_000_000) return url;
    const ext = (type.split("/")[1] || "jpg").replace("jpeg", "jpg").replace(/[^a-z0-9]/g, "").slice(0, 5) || "jpg";
    const path = `mood/${projectId}/${crypto.randomUUID()}.${ext}`;
    const store = adminDb().storage.from("media");
    const { error } = await store.upload(path, bytes, { contentType: type, cacheControl: "31536000" });
    return error ? url : store.getPublicUrl(path).data.publicUrl;
  } catch { return url; }
}

export type Place = { x: number; y: number; w?: number; z?: number };
export const num = (v: unknown, fallback: number, min: number, max: number) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : fallback);


/** A link goes on a project's board: an image address as the image itself, a web page by its preview image and title. */
export async function createMoodLink(sb: SupabaseClient, projectId: string, rawUrl: string, place: Place): Promise<{ item?: MoodItem; error?: string }> {
  let url: URL;
  try { url = new URL(rawUrl.trim()); } catch { return { error: "That doesn't look like a web address." }; }
  if (!publicUrl(url)) return { error: "That address can't be used." };

  const found = await linkPreview(url);
  const { kind, title } = found;
  let image = found.image;
  if (image) image = await keepCopy(projectId, image);
  const { data: rows, error } = await sb.from("mood_items").insert({
    project_id: projectId, kind, image_url: image, source_url: kind === "link" ? url.href : null, title: title?.slice(0, 200) ?? null,
    x: num(place.x, 40, 0, 1000), y: num(place.y, 40, 0, 20000), w: num(place.w, 260, 80, 1000), z: num(place.z, 1, 1, 100000),
  }).select();
  const data = rows?.[0] as MoodItem | undefined;
  if (error || !data) return { error: error?.message ?? "Couldn't add the link." };
  mirrorToDrive(data);
  return { item: data };
}

/** Save where an item sits, how wide it is, and its stacking order. */
export async function placeMood(sb: SupabaseClient, id: string, place: Partial<Place>) {
  return sb.from("mood_items").update({
    ...(place.x != null ? { x: num(place.x, 40, 0, 1000) } : {}), ...(place.y != null ? { y: num(place.y, 40, 0, 20000) } : {}),
    ...(place.w != null ? { w: num(place.w, 240, 80, 1000) } : {}), ...(place.z != null ? { z: num(place.z, 1, 1, 100000) } : {}),
  }).eq("id", id).select();
}

/** Take an item off its board; its copy in Google Drive goes to the trash. */
export async function removeMoodItem(sb: SupabaseClient, id: string) {
  const { data } = await sb.from("mood_items").select("drive_file_id").eq("id", id).maybeSingle();
  const { error } = await sb.from("mood_items").delete().eq("id", id);
  if (!error && data?.drive_file_id) after(() => driveTrash(data.drive_file_id));
  return { error: error?.message };
}
