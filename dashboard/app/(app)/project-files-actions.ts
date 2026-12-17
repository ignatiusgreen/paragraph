"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { db } from "@/lib/supabase/server";
import { getMe } from "@/lib/data";
import { sameOrigin } from "@/lib/csrf";
import { removeProjectFile } from "@/lib/core";
import { bizdevFilesFolder, driveFileInfo, driveTrash, driveUploadSession, getGoogle, projectFilesFolder } from "@/lib/google";
import { addBizLink, removeBizLink, updateBizLink } from "@/lib/bizdev-links";
import type { LinkItem, ProjectFile } from "@/lib/types";

async function guard() {
  if (!(await getMe())) throw new Error("Not signed in");
  return db();
}
// The same panel also sits on the New Biz page. There the "project" is BIZDEV, and its links, its file list and its
// Drive folder are kept in settings instead of on a project row.
const BIZDEV = "bizdev";
type Db = Awaited<ReturnType<typeof guard>>;
const refresh = (projectId: string) => revalidatePath(projectId === BIZDEV ? "/bizdev" : `/projects/${projectId}`);
const isId = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const isOwner = (v: string) => v === BIZDEV || isId(v);

async function readSetting<T>(supabase: Db, key: string): Promise<T[]> {
  const { data } = await supabase.from("settings").select("value").eq("key", key).maybeSingle();
  return Array.isArray(data?.value) ? (data.value as T[]) : [];
}
const writeSetting = (supabase: Db, key: string, value: unknown) => supabase.from("settings").upsert({ key, value, updated_at: new Date().toISOString() });

async function readLinks(supabase: Db, projectId: string): Promise<LinkItem[] | null> {
  if (!isId(projectId)) return null;
  const { data } = await supabase.from("projects").select("links").eq("id", projectId).maybeSingle();
  return data ? (Array.isArray(data.links) ? (data.links as LinkItem[]) : []) : null;
}
const writeLinks = (supabase: Db, projectId: string, links: LinkItem[]) => supabase.from("projects").update({ links }).eq("id", projectId);
const filesFolder = (projectId: string) => (projectId === BIZDEV ? bizdevFilesFolder() : projectFilesFolder(projectId));

/** Add a link to a project's list. A missing "https://" is filled in; without a label the site's name is shown. */
export async function addProjectLink(projectId: string, rawUrl: string, label: string): Promise<{ links?: LinkItem[]; error?: string }> {
  const supabase = await guard();
  if (projectId === BIZDEV) { const r = await addBizLink(supabase, rawUrl, label); if (r.links) refresh(projectId); return { links: r.links, error: r.error }; }
  const text = rawUrl.trim();
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return { error: "That doesn't look like a web address." }; }
  if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) return { error: "That doesn't look like a web address." };
  const links = await readLinks(supabase, projectId);
  if (!links) return { error: "Project not found." };
  if (links.some((l) => l.url === url.href)) return { error: "That link is already on the list." };
  if (links.length >= 100) return { error: "There are already 100 links here." };
  const next = [...links, { label: label.trim().slice(0, 200), url: url.href }];
  const { error } = await writeLinks(supabase, projectId, next);
  if (error) return { error: error.message };
  refresh(projectId);
  return { links: next };
}

export async function removeProjectLink(projectId: string, url: string): Promise<{ links?: LinkItem[]; error?: string }> {
  const supabase = await guard();
  if (projectId === BIZDEV) { const r = await removeBizLink(supabase, url); if (r.links) refresh(projectId); return { links: r.links, error: r.error }; }
  const links = await readLinks(supabase, projectId);
  if (!links) return { error: "Project not found." };
  const next = links.filter((l) => l.url !== url);
  const { error } = await writeLinks(supabase, projectId, next);
  if (error) return { error: error.message };
  refresh(projectId);
  return { links: next };
}

/** Rename a link (the pen on it in Links + Files). An empty name shows the link's address instead. */
export async function renameProjectLink(projectId: string, url: string, label: string): Promise<{ links?: LinkItem[]; error?: string }> {
  const supabase = await guard();
  const name = label.trim().slice(0, 200);
  if (projectId === BIZDEV) { const r = await updateBizLink(supabase, url, { label: name }); if (r.links) refresh(projectId); return { links: r.links, error: r.error }; }
  const links = await readLinks(supabase, projectId);
  if (!links) return { error: "Project not found." };
  if (!links.some((l) => l.url === url)) return { error: "That link isn't on the list any more." };
  const next = links.map((l) => (l.url === url ? { ...l, label: name } : l));
  const { error } = await writeLinks(supabase, projectId, next);
  if (error) return { error: error.message };
  refresh(projectId);
  return { links: next };
}

/** Step 1 of an upload: make sure the project's Drive folder exists and get the address the browser sends the file to. */
export async function startProjectUpload(projectId: string, name: string, mime: string, size: number): Promise<{ uploadUrl?: string; error?: string }> {
  await guard();
  const h = await headers();
  const origin = h.get("origin");
  if (!origin || !sameOrigin(h)) return { error: "The upload didn't start from this dashboard." };
  if (!isOwner(projectId)) return { error: "Project not found." };
  const clean = name.replace(/[\\/\u0000-\u001f]+/g, " ").trim().slice(0, 200);
  if (!clean || !Number.isFinite(size) || size <= 0) return { error: "That file is empty." };
  if (size > 5 * 1024 ** 3) return { error: "Files over 5 GB can't be uploaded here. Add them to Drive directly and paste the link." };
  if (!(await getGoogle())) return { error: "Connect Google in Settings to store files in Google Drive." };
  try {
    const folder = await filesFolder(projectId);
    if (!folder) return { error: "The Drive folder couldn't be created." };
    return { uploadUrl: await driveUploadSession(folder, clean, mime, size, origin) };
  } catch (e) {
    return { error: `Google Drive: ${(e as Error).message}` };
  }
}

/** Step 2: once the browser has sent the file to Drive, check it really is in this project's folder and list it. */
export async function finishProjectUpload(projectId: string, driveFileId: string): Promise<{ file?: ProjectFile; error?: string }> {
  const supabase = await guard();
  if (!isOwner(projectId) || !/^[\w-]{10,200}$/.test(driveFileId)) return { error: "The upload couldn't be recorded." };
  try {
    const folder = await filesFolder(projectId);
    const info = await driveFileInfo(driveFileId);
    if (!folder || info.trashed || !info.parents?.includes(folder)) return { error: "That file isn't in this panel's Drive folder." };
    if (projectId === BIZDEV) {
      const file: ProjectFile = {
        id: randomUUID(), project_id: BIZDEV, name: info.name, drive_file_id: info.id, url: info.webViewLink ?? `https://drive.google.com/file/d/${info.id}/view`,
        mime: info.mimeType ?? null, size: info.size ? Number(info.size) : null, created_at: new Date().toISOString(),
      };
      const { error } = await writeSetting(supabase, "bizdev_files", [...(await readSetting<ProjectFile>(supabase, "bizdev_files")), file]);
      if (error) return { error: error.message };
      refresh(projectId);
      return { file };
    }
    const { data: rows, error } = await supabase.from("project_files").insert({
      project_id: projectId, name: info.name, drive_file_id: info.id, url: info.webViewLink ?? `https://drive.google.com/file/d/${info.id}/view`,
      mime: info.mimeType ?? null, size: info.size ? Number(info.size) : null,
    }).select();
    const file = rows?.[0] as ProjectFile | undefined;
    if (error || !file) return { error: error?.message ?? "The upload couldn't be recorded." };
    refresh(projectId);
    return { file };
  } catch (e) {
    return { error: `Google Drive: ${(e as Error).message}` };
  }
}

export async function deleteProjectFile(id: string, projectId: string): Promise<{ error?: string }> {
  const supabase = await guard();
  if (!isId(id)) return { error: "File not found." };
  if (projectId === BIZDEV) {
    const files = await readSetting<ProjectFile>(supabase, "bizdev_files");
    const gone = files.find((f) => f.id === id);
    if (!gone) return { error: "File not found." };
    const { error } = await writeSetting(supabase, "bizdev_files", files.filter((f) => f.id !== id));
    if (!error) await driveTrash(gone.drive_file_id);
    refresh(projectId);
    return error ? { error: error.message } : {};
  }
  const r = await removeProjectFile(supabase, id);
  refresh(projectId);
  return r.error ? { error: r.error } : {};
}
