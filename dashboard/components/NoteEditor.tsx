"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { saveNoteText } from "@/app/(app)/actions";
import { noteHtmlToText, sanitizeNoteHtml, textToNoteHtml } from "@/lib/rich-text";

const Pencil = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17v3z" /><path d="M14.5 7.5l3 3" />
  </svg>
);

/** Text colours on offer: the default ink first, then the site's own colours in shades dark enough to read on white. */
const COLORS = [
  { name: "Default", value: "#041b21" }, { name: "Teal", value: "#04656b" }, { name: "Blue", value: "#256f92" }, { name: "Green", value: "#3f7d45" },
  { name: "Orange", value: "#b4560a" }, { name: "Red", value: "#b3261e" }, { name: "Purple", value: "#8b5fc7" }, { name: "Grey", value: "#55676b" },
];
const STYLES = [
  { cmd: "bold", label: "Bold", keys: "⌘B", glyph: <b>B</b> }, { cmd: "italic", label: "Italic", keys: "⌘I", glyph: <i>I</i> },
  { cmd: "underline", label: "Underline", keys: "⌘U", glyph: <u>U</u> }, { cmd: "strikeThrough", label: "Strikethrough", keys: "⌘⇧X", glyph: <s>S</s> },
];

/** A new note that isn't saved yet: it opens ready to type, title first, and `save` creates it. */
export type NoteDraftHooks = { save: (title: string, html: string) => Promise<{ error?: string }>; cancel: () => void };

/**
 * A note's heading row, title and text. The pencil makes the title and text editable right on the card, with the
 * usual shortcuts for bold, italic, underline and strikethrough, and a row of text colours. The other buttons
 * (archive, settings) are passed in and sit beside the pencil.
 */
export function NoteEditor({ id, date, title, body, html, actions, draft }: {
  id: string; date: string; title: string; body: string | null; html: string | null; actions: React.ReactNode;
  /** Set for a brand-new note: it starts in typing mode with the cursor in the title, and has no pencil. */
  draft?: NoteDraftHooks;
}) {
  const from = (b: string | null, h: string | null) => ({ title, html: h ? sanitizeNoteHtml(h) : textToNoteHtml(b ?? "") });
  const [editing, setEditing] = useState(!!draft);
  const [shown, setShown] = useState(() => from(body, html));
  const [draftTitle, setDraftTitle] = useState(title);
  const [active, setActive] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [saving, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const titleBox = useRef<HTMLInputElement>(null);
  const pencil = useRef<HTMLButtonElement>(null);

  // Follow changes saved elsewhere (the settings window, another device) when not in the middle of typing.
  useEffect(() => { if (!editing) setShown(from(body, html)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [title, body, html, editing]);

  // A new note opens ready to type: the formatting setup as for an edit, then the cursor in the title.
  useEffect(() => {
    if (!draft) return;
    try { document.execCommand("defaultParagraphSeparator", false, "div"); document.execCommand("styleWithCSS", false, "false"); } catch { /* the defaults are fine */ }
    titleBox.current?.focus();
    titleBox.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [!!draft]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = () => {
    setDraftTitle(shown.title); setError(""); setEditing(true);
    setTimeout(() => {
      const el = box.current;
      if (!el) return;
      el.innerHTML = shown.html;
      // New lines become <div> blocks in every browser, and formatting is written as plain tags.
      try { document.execCommand("defaultParagraphSeparator", false, "div"); document.execCommand("styleWithCSS", false, "false"); } catch { /* not supported: the defaults are fine */ }
      el.focus();
      const range = document.createRange(); range.selectNodeContents(el); range.collapse(false);
      const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(range);
    }, 0);
  };
  const cancel = () => {
    if (draft) return draft.cancel();
    setEditing(false); setError(""); setTimeout(() => pencil.current?.focus(), 0);
  };
  const save = () => {
    const next = { title: draftTitle.trim(), html: sanitizeNoteHtml(box.current?.innerHTML ?? "") };
    if (!next.title) { titleBox.current?.focus(); return setError("A note needs a title."); }
    if (!draft && next.title === shown.title && next.html === shown.html) return cancel();
    start(async () => {
      const res = await (draft ? draft.save(next.title, next.html) : saveNoteText(id, next.title, next.html)).catch((e) => ({ error: (e as Error).message }));
      if (draft) { if (res.error) setError(`Couldn't save: ${res.error}`); return; }
      if (res.error) return setError(`Couldn't save: ${res.error}`);
      setShown(next); setEditing(false); setError("");
      setTimeout(() => pencil.current?.focus(), 0);
    });
  };

  /** Which styles apply where the cursor is, so the toolbar buttons can show as pressed. */
  const readState = () => {
    const state: Record<string, boolean> = {};
    for (const s of STYLES) { try { state[s.cmd] = document.queryCommandState(s.cmd); } catch { state[s.cmd] = false; } }
    setActive(state);
  };
  const run = (cmd: string, value?: string) => {
    box.current?.focus();
    try { document.execCommand(cmd, false, value); } catch { /* the browser doesn't support this command */ }
    readState();
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); return cancel(); }
    const mod = e.metaKey || e.ctrlKey;
    // Return in the title moves on to the text.
    if (e.key === "Enter" && !mod && e.target === titleBox.current) { e.preventDefault(); return box.current?.focus(); }
    if (!mod) return;
    const k = e.key.toLowerCase();
    if (k === "enter") { e.preventDefault(); return save(); }
    if (e.target !== box.current) return;
    const cmd = e.shiftKey ? (k === "x" ? "strikeThrough" : null) : k === "b" ? "bold" : k === "i" ? "italic" : k === "u" ? "underline" : null;
    if (cmd) { e.preventDefault(); run(cmd); }
  };
  /** Pasted text arrives as plain text, so formatting from other sites and apps doesn't come along. */
  const paste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    if (!document.execCommand("insertText", false, text)) {
      const sel = window.getSelection();
      if (sel?.rangeCount) { sel.deleteFromDocument(); sel.getRangeAt(0).insertNode(document.createTextNode(text)); sel.collapseToEnd(); }
    }
  };
  const hold = (e: React.MouseEvent) => e.preventDefault(); // keep the text selection when a toolbar button is pressed

  return (
    <>
      <div className="row between note-top">
        <span className="eyebrow">{date}</span>
        <span className="note-actions">
          {actions}
          {draft ? null : <button ref={pencil} type="button" className="iconbtn" aria-label={`Edit the text of ${shown.title}`} title="Edit text" aria-pressed={editing} onClick={() => (editing ? cancel() : open())}><Pencil /></button>}
        </span>
      </div>
      {editing ? (
        <div className="note-edit" onKeyDown={keys}>
          <input ref={titleBox} className="note-edit-title" value={draftTitle} placeholder={draft ? "Title" : undefined} onChange={(e) => setDraftTitle(e.target.value)} aria-label="Note title" maxLength={500} />
          <div className="note-tools" role="toolbar" aria-label="Text formatting">
            {STYLES.map((s) => (
              <button key={s.cmd} type="button" className="note-tool" aria-label={s.label} title={`${s.label} (${s.keys})`} aria-pressed={!!active[s.cmd]} onMouseDown={hold} onClick={() => run(s.cmd)}>{s.glyph}</button>
            ))}
            <span className="note-tools-sep" aria-hidden="true" />
            {COLORS.map((c) => (
              <button key={c.value} type="button" className="note-swatch" aria-label={`Text colour: ${c.name}`} title={`${c.name} text`} style={{ background: c.value }} onMouseDown={hold} onClick={() => run("foreColor", c.value)} />
            ))}
            <span className="note-tools-sep" aria-hidden="true" />
            <button type="button" className="note-tool wide" title="Remove formatting from the selected text" onMouseDown={hold} onClick={() => run("removeFormat")}>Clear</button>
          </div>
          <div ref={box} className="note-edit-body note-rich" contentEditable role="textbox" aria-multiline="true" aria-label="Note text" suppressContentEditableWarning
            onPaste={paste} onKeyUp={readState} onMouseUp={readState} onFocus={readState} />
          {error ? <span className="small" role="alert" style={{ color: "var(--danger)" }}>{error}</span> : null}
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn sm" onClick={save} disabled={saving}>{saving ? "Saving…" : draft ? "Save note" : "Save"}</button>
            <button type="button" className="btn ghost sm" onClick={cancel} disabled={saving}>Cancel</button>
            <span className="tiny muted">⌘ Return saves · Esc {draft ? "discards" : "cancels"}{draft ? " · tags, links and more under the gear once saved" : ""}</span>
          </div>
        </div>
      ) : (
        <>
          <h3>{shown.title}</h3>
          {noteHtmlToText(shown.html) ? <div className="note-rich" dangerouslySetInnerHTML={{ __html: shown.html }} /> : null}
        </>
      )}
    </>
  );
}
