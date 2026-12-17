"use client";
import { useRef, useState } from "react";
import { addProjectLink, deleteProjectFile, finishProjectUpload, removeProjectLink, renameProjectLink, startProjectUpload } from "@/app/(app)/project-files-actions";
import type { LinkItem, ProjectFile } from "@/lib/types";

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
const sizeText = (n: number | null) => (n == null ? "" : n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${Math.round(n / 1024)} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`);
const kindOf = (f: ProjectFile) => (f.name.includes(".") ? f.name.split(".").pop()!.slice(0, 4).toUpperCase() : "FILE");

type Upload = { key: string; name: string; pct: number; error?: string };

/** Send a file's bytes straight to Google Drive, reporting progress. Resolves with the new Drive file's id. */
function sendToDrive(uploadUrl: string, file: File, onProgress: (pct: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { try { resolve(JSON.parse(xhr.responseText).id); } catch { reject(new Error("Google Drive sent back something unexpected.")); } }
      else reject(new Error(`Google Drive refused the upload (${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error("The upload was interrupted. Check your connection and try again."));
    xhr.send(file);
  });
}

/** A project's important links and its files. Links are pasted in; files are uploaded to the project's Google Drive folder. */
export function ProjectLinks({ projectId, initialLinks, initialFiles, google, folderUrl }: {
  projectId: string; initialLinks: LinkItem[]; initialFiles: ProjectFile[]; google: boolean; folderUrl: string | null;
}) {
  const [links, setLinks] = useState(initialLinks);
  const [files, setFiles] = useState(initialFiles);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const picker = useRef<HTMLInputElement>(null);

  const add = async (address: string, name = "") => {
    if (!address.trim()) return;
    setBusy(true); setMsg("");
    const res = await addProjectLink(projectId, address, name).catch((e) => ({ error: (e as Error).message, links: undefined }));
    if (res.links) { setLinks(res.links); setUrl(""); setLabel(""); } else setMsg(res.error ?? "Couldn't add the link.");
    setBusy(false);
  };
  const removeLink = async (l: LinkItem) => {
    if (!confirm(`Remove the link "${l.label || host(l.url)}"?`)) return;
    const res = await removeProjectLink(projectId, l.url).catch((e) => ({ error: (e as Error).message, links: undefined }));
    if (res.links) setLinks(res.links); else setMsg(res.error ?? "Couldn't remove the link.");
  };
  const rename = async (l: LinkItem) => {
    setEditing(null);
    if (draft.trim() === (l.label ?? "").trim()) return;
    const res = await renameProjectLink(projectId, l.url, draft).catch((e) => ({ error: (e as Error).message, links: undefined }));
    if (res.links) setLinks(res.links); else setMsg(res.error ?? "Couldn't rename the link.");
  };
  const removeFile = async (f: ProjectFile) => {
    if (!confirm(`Delete "${f.name}"? It will be moved to the trash in Google Drive.`)) return;
    const res = await deleteProjectFile(f.id, projectId).catch((e) => ({ error: (e as Error).message }));
    if (res.error) setMsg(res.error); else setFiles((list) => list.filter((x) => x.id !== f.id));
  };

  const upload = (picked: File[]) => {
    setMsg("");
    if (!google) return setMsg("Connect Google in Settings to store files in Google Drive.");
    for (const file of picked) {
      const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`;
      const set = (patch: Partial<Upload>) => setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...patch } : u)));
      setUploads((list) => [...list, { key, name: file.name, pct: 0 }]);
      (async () => {
        try {
          const start = await startProjectUpload(projectId, file.name, file.type, file.size);
          if (!start.uploadUrl) throw new Error(start.error ?? "Couldn't start the upload.");
          const id = await sendToDrive(start.uploadUrl, file, (pct) => set({ pct }));
          const done = await finishProjectUpload(projectId, id);
          if (!done.file) throw new Error(done.error ?? "The upload couldn't be recorded.");
          setFiles((list) => [...list, done.file!]);
          setUploads((list) => list.filter((u) => u.key !== key));
        } catch (e) { set({ error: (e as Error).message }); }
      })();
    }
  };

  const drop = (e: React.DragEvent) => {
    e.preventDefault(); setOver(false);
    const dropped = [...e.dataTransfer.files];
    const address = (e.dataTransfer.getData("text/uri-list").split("\n").find((l) => l && !l.startsWith("#")) || e.dataTransfer.getData("text/plain")).trim();
    if (dropped.length) upload(dropped); else if (/^https?:\/\/\S+$/i.test(address)) add(address);
  };

  return (
    <div className={`plinks${over ? " over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <form className="plinks-add" onSubmit={(e) => { e.preventDefault(); add(url, label); }}>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste a link…" aria-label="Link to add" inputMode="url" autoComplete="off" />
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name (optional)" aria-label="Name for the link" maxLength={200} />
        <button type="submit" className="btn sm" disabled={busy || !url.trim()}>{busy ? "Adding…" : "Add link"}</button>
        <button type="button" className="btn ghost sm" onClick={() => picker.current?.click()} disabled={!google} title={google ? undefined : "Connect Google in Settings first"}>Upload files</button>
        <input ref={picker} type="file" multiple hidden aria-label="Files to upload to Google Drive" onChange={(e) => { upload([...(e.target.files ?? [])]); e.target.value = ""; }} />
        {folderUrl ? <a className="btn ghost sm" href={folderUrl} target="_blank" rel="noreferrer">Drive folder ↗</a> : null}
      </form>
      {msg ? <p className="small" role="alert" style={{ color: "var(--danger)", margin: 0 }}>{msg}</p> : null}

      {links.length || files.length || uploads.length ? (
        <ul className="plinks-list">
          {links.map((l) => (
            <li key={l.url}>
              <span className="plinks-kind link" aria-hidden="true">Link</span>
              {editing === l.url ? (
                <form className="plinks-edit" onSubmit={(e) => { e.preventDefault(); rename(l); }}>
                  <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => rename(l)}
                    onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); }} placeholder={host(l.url)} aria-label="Link name" maxLength={200} />
                  <span>{host(l.url)}</span>
                </form>
              ) : (
                <a href={l.url} target="_blank" rel="noreferrer"><strong>{l.label || host(l.url)}</strong><span>{host(l.url)}</span></a>
              )}
              <button type="button" className="plinks-pen" onMouseDown={(e) => e.preventDefault()} onClick={() => { if (editing === l.url) return rename(l); setDraft(l.label ?? ""); setEditing(l.url); }}
                aria-label={`Rename the link ${l.label || host(l.url)}`} title="Rename">
                <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><path d="M14 6l4 4" stroke="currentColor" strokeWidth="1.8" /></svg>
              </button>
              <button type="button" onClick={() => removeLink(l)} aria-label={`Remove the link ${l.label || host(l.url)}`} title="Remove">×</button>
            </li>
          ))}
          {files.map((f) => (
            <li key={f.id}>
              <span className="plinks-kind file" aria-hidden="true">{kindOf(f)}</span>
              <a href={f.url} target="_blank" rel="noreferrer"><strong>{f.name}</strong><span>{["Google Drive", sizeText(f.size)].filter(Boolean).join(" · ")}</span></a>
              <button type="button" onClick={() => removeFile(f)} aria-label={`Delete the file ${f.name}`} title="Delete">×</button>
            </li>
          ))}
          {uploads.map((u) => (
            <li key={u.key} className={u.error ? "failed" : "uploading"}>
              <span className="plinks-kind file" aria-hidden="true">{u.error ? "!" : `${u.pct}%`}</span>
              <span className="plinks-pending"><strong>{u.name}</strong><span role={u.error ? "alert" : "status"}>{u.error ?? "Uploading to Google Drive…"}</span>
                {u.error ? null : <i style={{ width: `${u.pct}%` }} />}</span>
              {u.error ? <button type="button" onClick={() => setUploads((list) => list.filter((x) => x.key !== u.key))} aria-label={`Dismiss ${u.name}`} title="Dismiss">×</button> : null}
            </li>
          ))}
        </ul>
      ) : <p className="small muted" style={{ margin: 0 }}>Nothing here yet. Paste a link above, or drop files anywhere in this panel.</p>}
      <p className="tiny muted" style={{ margin: 0 }}>
        {google ? "Files go into this project's folder in your Google Drive (Paragraph Project Files). You can also drop files or links onto this panel." : "Links are saved here. To upload files, connect Google in Settings; they are stored in your Google Drive."}
      </p>
    </div>
  );
}
