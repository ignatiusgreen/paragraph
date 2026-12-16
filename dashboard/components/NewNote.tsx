"use client";
import { useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createNote } from "@/app/(app)/actions";
import { NoteEditor } from "./NoteEditor";

// "+ Note" opens a blank note card at the top of the notes, ready to type into, instead of a form in a window.
// The button and the card sit in different parts of the page, so they share this small store.

let open = 0; // 0 = no blank card; otherwise a number that changes each time "+ Note" is pressed
const listeners = new Set<() => void>();
const set = (v: number) => { open = v; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const useOpen = () => useSyncExternalStore(subscribe, () => open, () => 0);

/** The "+ Note" button. It also asks a tab set to show its "notes" tab, so the card is in view on a project page. */
export function NewNoteButton({ className = "btn", label = "+ Note" }: { className?: string; label?: string }) {
  return (
    <button type="button" className={className} onClick={() => {
      set(Date.now());
      window.dispatchEvent(new CustomEvent("tabs:show", { detail: "notes" }));
    }}>{label}</button>
  );
}

/** The blank note card. Put it first inside the notes grid; it shows nothing until "+ Note" is pressed. */
export function NoteDraft({ date, projectId, tag }: { date: string; projectId?: string; tag?: string }) {
  const key = useOpen();
  const router = useRouter();
  const [, start] = useTransition();
  if (!key) return null;
  return (
    <article className="note note-new" key={key}>
      <div className="body">
        <NoteEditor id="" date={date} title="" body={null} html={null} actions={null} draft={{
          save: async (title, html) => {
            const res = await createNote(title, html, { projectId, tag });
            if (!res.error) { set(0); start(() => router.refresh()); }
            return res;
          },
          cancel: () => set(0),
        }} />
        {tag ? <div className="row" style={{ gap: 6 }}><span className="chip">{tag}</span></div> : null}
      </div>
    </article>
  );
}
