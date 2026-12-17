"use client";
import { useState } from "react";
import type { BudgetCalc, BudgetDoc } from "@/lib/budget/model";
import type { PdfOptions } from "@/lib/budget/pdf";

export default function ExportDialog({ doc, calc, onClose }: { doc: BudgetDoc; calc: BudgetCalc; onClose: () => void }) {
  const [o, setO] = useState<PdfOptions>({ topsheet: true, detail: true, schedule: false, finance: false, hideZero: true, notes: false });
  const [busy, setBusy] = useState(false);
  const opts: [keyof PdfOptions, string][] = [
    ["topsheet", "Top sheet (with the title block and assumptions)"], ["detail", "Account detail"], ["schedule", "Schedule summary"], ["finance", "Finance plan"],
    ["hideZero", "Leave out accounts and lines that are $0"], ["notes", "Include notes"],
  ];
  const run = async (preview: boolean) => {
    setBusy(true);
    try {
      const { buildPdf } = await import("@/lib/budget/pdf");
      const pdf = buildPdf(doc, calc, o);
      const name = `${(doc.meta.title || "Budget").replace(/[^\w\s.-]+/g, "").trim()} - Budget ${doc.meta.budgetDate || ""}.pdf`.replace(/\s+/g, " ");
      if (preview) window.open(pdf.output("bloburl").toString(), "_blank");
      else pdf.save(name);
    } finally { setBusy(false); }
  };
  return (
    <div className="pb-modal-bg" onClick={onClose}>
      <div className="pb-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Export PDF</h2>
        <p className="muted">Laid out like a studio budget report: a top sheet, then each account&apos;s detail with subaccount totals.</p>
        <div style={{ display: "grid", gap: 8 }}>
          {opts.map(([k, label]) => (
            <label key={k} className="pb-toggle" style={{ color: "var(--ink)" }}>
              <input type="checkbox" checked={o[k]} onChange={(e) => setO({ ...o, [k]: e.target.checked })} /> {label}
            </label>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button className="pb-btn" onClick={onClose}>Cancel</button>
          <button className="pb-btn" disabled={busy} onClick={() => run(true)}>Preview</button>
          <button className="pb-btn dark" disabled={busy} onClick={() => run(false)}>{busy ? "Building…" : "Download PDF"}</button>
        </div>
      </div>
    </div>
  );
}
