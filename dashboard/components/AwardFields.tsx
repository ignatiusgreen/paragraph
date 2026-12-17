"use client";
import { useState } from "react";
import { awardStage, KIND_LABEL, KINDS, STAGES, type Kind } from "@/lib/types";

/** "Mark awarded": the section, the phase and stage the new project starts in (the stages follow the section), and its name. */
export function AwardFields({ kind: initial, name }: { kind: Kind | null; name: string }) {
  const [kind, setKind] = useState<Kind>(initial ?? "client");
  const stages = STAGES[kind];
  const groups = [...new Set(stages.map((s) => s.group ?? ""))];
  return (
    <div className="fgrid">
      <div className="field">
        <label htmlFor="award-kind">Category</label>
        <select id="award-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as Kind)} required>
          {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="award-stage">{groups.some(Boolean) ? "Phase and stage" : "Stage"}</label>
        <select id="award-stage" name="stage" key={kind} defaultValue={awardStage(kind)} required>
          {groups.map((g) => {
            const opts = stages.filter((s) => (s.group ?? "") === g).map((s) => <option key={s.value} value={s.value}>{s.label}</option>);
            return g ? <optgroup key={g} label={g}>{opts}</optgroup> : opts;
          })}
        </select>
      </div>
      {kind === "client" ? (
        <div className="field full">
          <label htmlFor="award-role">Our role</label>
          <select id="award-role" name="our_role" defaultValue="">
            <option value="">Ask me later</option>
            <option value="producing">Paragraph is producing</option>
            <option value="directing">jG is directing only</option>
          </select>
        </div>
      ) : null}
      <div className="field full">
        <label htmlFor="award-title">Project name</label>
        <input id="award-title" name="title" defaultValue={name} required maxLength={300} />
      </div>
    </div>
  );
}
