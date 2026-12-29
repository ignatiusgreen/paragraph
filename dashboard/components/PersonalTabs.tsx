"use client";
import { useLayoutEffect, useRef, useState } from "react";

/** Work or personal project, at the top of the project form. A personal project has no client and no job number. */
export function PersonalTabs({ defaultPersonal = false }: { defaultPersonal?: boolean }) {
  const [personal, setPersonal] = useState(defaultPersonal);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const form = ref.current?.closest("form");
    if (form) form.dataset.personal = personal ? "1" : "0";
  }, [personal]);
  return (
    <div ref={ref} className="full ptabs" role="tablist" aria-label="Kind of project">
      <input type="hidden" name="personal" value={personal ? "true" : "false"} />
      <button type="button" role="tab" aria-selected={!personal} className={!personal ? "on" : ""} onClick={() => setPersonal(false)}>Work project</button>
      <button type="button" role="tab" aria-selected={personal} className={personal ? "on" : ""} onClick={() => setPersonal(true)}>Personal project</button>
    </div>
  );
}
