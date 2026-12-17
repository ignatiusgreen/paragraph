"use client";
// The Client menu on project forms, with "+ New client…" that opens a name box: the client is created when the form saves.
import { useId, useState } from "react";

export function ClientPicker({ clients, defaultValue }: { clients: { id: string; name: string }[]; defaultValue?: string | null }) {
  const id = useId();
  const [value, setValue] = useState(defaultValue ?? (clients.length ? "" : "__new"));
  return (
    <div className="field">
      <label htmlFor={id}>Client</label>
      <select id={id} name="client_id" value={value} onChange={(e) => setValue(e.target.value)}>
        <option value="">Choose a client</option>
        {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        <option value="__new">+ New client…</option>
      </select>
      {value === "__new" ? <input name="new_client_name" placeholder="Client name, e.g. LITTLE CO" aria-label="New client name" style={{ marginTop: 6 }} maxLength={200} /> : null}
    </div>
  );
}
