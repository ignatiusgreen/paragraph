"use client";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { saveNoteText } from "@/app/(app)/actions";

const Pencil = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17v3z" /><path d="M14.5 7.5l3 3" />
  </svg>
);

/**
 * A note's heading row, title and body. The pencil turns the title and body into text boxes right on the card;
 * the other buttons (archive, settings) are passed in and sit beside it.
 */
export function NoteEditor({ id, date, title, body, actions }: { id: string; date: string; title: string; body: string | null; actions: React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  const [shown, setShown] = useState({ title, body: body ?? "" });
  const [draft, setDraft] = useState(shown);
  const [error, setError] = useState("");
  const [saving, start] = useTransition();
  const area = useRef<HTMLTextAreaElement>(null);
  const pencil = useRef<HTMLButtonElement>(null);

  // Follow changes saved elsewhere (the settings window, another device) when not in the middle of typing.
  useEffect(() => { if (!editing) setShown({ title, body: body ?? "" }); }, [title, body, editing]);
  // The body box grows with what is typed.
  const fit = () => { const el = area.current; if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight + 2}px`; } };
  useLayoutEffect(() => { if (editing) fit(); }, [editing, draft.body]);

  const open = () => { setDraft(shown); setError(""); setEditing(true); setTimeout(() => { const el = area.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0); };
  const cancel = () => { setEditing(false); setError(""); setTimeout(() => pencil.current?.focus(), 0); };
  const save = () => {
    const next = { title: draft.title.trim(), body: draft.body.replace(/\s+$/, "") };
    if (!next.title) return setError("A note needs a title.");
    if (next.title === shown.title && next.body === shown.body) return cancel();
    start(async () => {
      const res = await saveNoteText(id, next.title, next.body).catch((e) => ({ error: (e as Error).message }));
      if (res.error) return setError(`Couldn't save: ${res.error}`);
      setShown(next); setEditing(false); setError("");
      setTimeout(() => pencil.current?.focus(), 0);
    });
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); cancel(); }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); }
  };

  return (
    <>
      <div className="row between note-top">
        <span className="eyebrow">{date}</span>
        <span className="note-actions">
          {actions}
          <button ref={pencil} type="button" className="iconbtn" aria-label={`Edit the text of ${shown.title}`} title="Edit text" aria-pressed={editing} onClick={() => (editing ? cancel() : open())}><Pencil /></button>
        </span>
      </div>
      {editing ? (
        <div className="note-edit" onKeyDown={keys}>
          <input className="note-edit-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} aria-label="Note title" maxLength={500} />
          <textarea ref={area} className="note-edit-body" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} aria-label="Note text" rows={4} placeholder="Write here…" />
          {error ? <span className="small" role="alert" style={{ color: "var(--danger)" }}>{error}</span> : null}
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn sm" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</button>
            <button type="button" className="btn ghost sm" onClick={cancel} disabled={saving}>Cancel</button>
            <span className="tiny muted">⌘ Return saves · Esc cancels</span>
          </div>
        </div>
      ) : (
        <>
          <h3>{shown.title}</h3>
          {shown.body ? <p>{shown.body}</p> : null}
        </>
      )}
    </>
  );
}
