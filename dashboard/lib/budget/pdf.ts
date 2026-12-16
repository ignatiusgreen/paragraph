// PDF export laid out like a studio budget report: a top sheet page, then account detail
// ("Account | Description | Amt | Unit | X | Rate | Subtotal"), with a footer naming the production company.
import { jsPDF } from "jspdf";
import autoTable, { type CellInput, type RowInput } from "jspdf-autotable";
import { type BudgetCalc, type BudgetDoc, evalExpr, feeBase, fmtDate, scheduleGlobals, shootTotal, weekDate } from "./model.ts";

export interface PdfOptions {
  topsheet: boolean;
  detail: boolean;
  schedule: boolean;
  finance: boolean;
  hideZero: boolean;
  notes: boolean;
}

const $ = (n: number, cents = false) =>
  (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
const n2 = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
const pct = (n: number) => `${Math.round(n * 10000) / 100}%`;

type Kind = "acct" | "sub" | "label" | "line" | "note" | "subtotal" | "accttotal" | "grouptotal" | "grand";
type Row = { kind: Kind; cells: CellInput[] };

const MARGIN = 40;
const SHADE: Record<string, [number, number, number]> = { subtotal: [232, 232, 232], accttotal: [214, 214, 214], grouptotal: [200, 200, 200], grand: [30, 30, 30] };

export function basedOn(doc: BudgetDoc): string[] {
  const out: string[] = [];
  for (const t of doc.schedule.shoot) { const d = shootTotal(t); if (d) out.push(`${d} Days Shooting ${t.name}`); }
  const g = Object.fromEntries(scheduleGlobals(doc.schedule).map((x) => [x.name, x.value]));
  const post = g.POST_WEEKS ?? ((g.EDIT_WEEKS ?? 0) + (g.FINISH_WEEKS ?? 0));
  if (post) out.push(`${post} Week Post Schedule`);
  if (g.TOTAL_WEEKS) out.push(`${g.TOTAL_WEEKS} Week Total Schedule`);
  return out;
}

export function buildPdf(doc: BudgetDoc, calc: BudgetCalc, o: PdfOptions): jsPDF {
  const pdf = new jsPDF({ unit: "pt", format: "letter" });
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const m = doc.meta;
  const footer = `Production Company: ${m.company || "–"}`;

  const decorate = () => {
    const page = pdf.getNumberOfPages();
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.setTextColor(0);
    pdf.text(String(page), W / 2, 22, { align: "center" });
    pdf.text(footer, W / 2, H - 20, { align: "center" });
  };

  let first = true;
  const newPage = () => { if (!first) pdf.addPage(); first = false; };

  // ---------- Top sheet ----------
  if (o.topsheet) {
    newPage();
    let y = 48;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
    const center = [`"${m.title || "Untitled"}"`, ...(m.subtitle ? [m.subtitle] : [])];
    const based = basedOn(doc);
    if (based.length) center.push("BASED ON:", ...based);
    for (const line of center) { pdf.text(line, W / 2, y, { align: "center" }); y += 12; }
    y += 14;
    pdf.setFontSize(8.5);
    const left = [
      ["Production Company", m.company], ["EP", m.execProducers], ["Producer", m.producer], ["Director", m.director],
      ["Director of Photography", m.dop], ["Editor", m.editor], ["Line Producer", m.lineProducer],
    ].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
    const right = [m.union, ...(m.locations ? ["Locations:", ...m.locations.split(/[;,]\s*(?=[A-Z])/).map((s) => s.trim())] : [])].filter(Boolean) as string[];
    const y0 = y;
    for (const l of left) { pdf.text(l, MARGIN, y); y += 11; }
    let yr = y0;
    for (const r of right) { pdf.text(r, W - MARGIN, yr, { align: "right" }); yr += 11; }
    y = Math.max(y, yr) + 8;
    const extra = [m.length && `Length: ${m.length}`, m.shootingFormat && `Shooting: ${m.shootingFormat}`, m.finishingFormat && `Finishing: ${m.finishingFormat}`, m.deliveryDate && m.deliveryDate !== "TBD" && `Delivery: ${m.deliveryDate}`].filter(Boolean) as string[];
    if (extra.length) { pdf.text(extra.join("   ·   "), MARGIN, y); y += 14; }
    if (o.notes) for (const nt of m.notes.filter(Boolean)) { pdf.text(nt, MARGIN, y); y += 11; }
    pdf.text(`As of ${m.budgetDate ? fmtDate(new Date(m.budgetDate + "T12:00:00"), { month: "short", day: "numeric", year: "numeric" }) : "–"}`, MARGIN, y + 6);
    y += 14;

    const body: Row[] = [];
    const btlGroups = doc.groups.filter((g) => g.line === "btl");
    const lastBtl = btlGroups[btlGroups.length - 1]?.id;
    for (const g of doc.groups) {
      // Like a studio top sheet, every account is listed, $0 ones too; "leave out $0" applies to the detail.
      for (const a of doc.accounts.filter((x) => x.group === g.id)) {
        body.push({ kind: "line", cells: [a.code, a.name, $(calc.accounts[a.id].total)] });
      }
      body.push({ kind: "grouptotal", cells: ["", g.totalLabel, $(calc.groups[g.id] ?? 0)] });
      if (g.id === lastBtl && doc.chart !== "studio") body.push({ kind: "grouptotal", cells: ["", "SUBTOTAL BELOW-THE-LINE (BTL)", $(calc.btl)] });
    }
    if (doc.chart === "studio") {
      for (const f of doc.fees) if (calc.fees[f.id] || !o.hideZero) body.push({ kind: "line", cells: [f.code, feeLabel(f, calc), $(calc.fees[f.id])] });
      body.push({ kind: "line", cells: ["", "Total Above-The-Line", $(calc.atl)] });
      body.push({ kind: "line", cells: ["", "Total Below-The-Line", $(calc.btl + calc.other)] });
      body.push({ kind: "line", cells: ["", "Total Above and Below-The-Line", $(calc.subtotal)] });
    } else {
      body.push({ kind: "grouptotal", cells: ["", "SUBTOTAL", $(calc.subtotal)] });
      for (const f of doc.fees) if (calc.fees[f.id] || !o.hideZero) body.push({ kind: "line", cells: [f.code, feeLabel(f, calc), $(calc.fees[f.id])] });
    }
    body.push({ kind: "grand", cells: ["", "Grand Total", $(calc.grand)] });

    autoTable(pdf, {
      startY: y,
      margin: { left: MARGIN, right: MARGIN, top: 40, bottom: 40 },
      head: [["Account", "Description", "Total"]],
      body: body.map((r) => r.cells) as RowInput[],
      theme: "plain",
      styles: { fontSize: 7.5, cellPadding: { top: 2, bottom: 2, left: 4, right: 4 }, textColor: 0, font: "helvetica" },
      headStyles: { fontStyle: "bold", lineWidth: { bottom: 0.6 }, lineColor: 0 },
      columnStyles: { 0: { cellWidth: 70 }, 2: { halign: "right", cellWidth: 90 } },
      tableLineWidth: 0.6, tableLineColor: 0,
      didParseCell: (d) => {
        if (d.section === "head" && d.column.index === 2) d.cell.styles.halign = "right";
        if (d.section !== "body") return;
        const r = kindOf(body, d.row);
        if (!r) return;
        if (r.kind === "grouptotal") { d.cell.styles.fillColor = SHADE.grouptotal; d.cell.styles.fontStyle = "bold"; }
        else if (r.kind === "grand") { d.cell.styles.fillColor = SHADE.grand; d.cell.styles.textColor = 255; d.cell.styles.fontStyle = "bold"; }
        else if (d.row.index % 2 === 1) d.cell.styles.fillColor = [244, 244, 244];
      },
      didDrawCell: (d) => { if (d.column.index === 1) { pdf.setDrawColor(0); pdf.setLineWidth(0.4); pdf.line(d.cell.x, d.cell.y, d.cell.x, d.cell.y + d.cell.height); } },
      didDrawPage: decorate,
    });
  }

  // ---------- Detail ----------
  if (o.detail) {
    newPage();
    const body: Row[] = [];
    for (const g of doc.groups) {
      const accts = doc.accounts.filter((x) => x.group === g.id);
      let any = false;
      for (const a of accts) {
        const ac = calc.accounts[a.id];
        if (o.hideZero && !ac.total) continue;
        any = true;
        body.push({ kind: "acct", cells: [{ content: `${a.code} - ${a.name}`, colSpan: 7 }] });
        // Walk rows; close each subaccount with its Total.
        let openSub: string | null = null;
        let subHasRows = false;
        const closeSub = () => {
          if (openSub && subHasRows) body.push({ kind: "subtotal", cells: ["", "Total", "", "", "", "", $(ac.subs[openSub] ?? 0)] });
          openSub = null; subHasRows = false;
        };
        // Pre-compute which subs are empty (all zero) so they can be skipped.
        let skipSub = false;
        const pendingLabels: Row[] = [];
        let pendingHidden = false; // a line under the pending label was left out
        for (const l of a.lines) {
          if (l.kind === "sub") {
            closeSub();
            skipSub = o.hideZero && !ac.subs[l.id];
            if (skipSub) continue;
            openSub = l.id;
            body.push({ kind: "sub", cells: [l.code, { content: l.desc, colSpan: 6 }] });
            continue;
          }
          if (skipSub) continue;
          const lc = ac.lines[l.id];
          if (l.kind === "group") {
            if (pendingHidden) { pendingLabels.length = 0; pendingHidden = false; }
            pendingLabels.push({ kind: "label", cells: [l.code, { content: l.desc, colSpan: 6 }] });
            continue;
          }
          if (l.kind === "note") { if (o.notes) body.push({ kind: "note", cells: [l.code, { content: l.desc, colSpan: 6 }] }); continue; }
          if (o.hideZero && !lc?.total) { if (pendingLabels.length) pendingHidden = true; continue; }
          if (pendingLabels.length) { body.push(...pendingLabels); pendingLabels.length = 0; pendingHidden = false; }
          subHasRows = true;
          if (l.kind === "fringe") {
            body.push({ kind: "line", cells: [l.code, l.desc, pct(lc.rate), "", "", $(lc.base ?? 0), $(lc.total)] });
          } else {
            body.push({ kind: "line", cells: [l.code, l.desc, n2(lc.qty), l.unit, n2(lc.x), n2(lc.rate), $(lc.total)] });
          }
        }
        closeSub();
        body.push({ kind: "accttotal", cells: ["", "Total", "", "", "", "", $(ac.total, true)] });
      }
      if (any || !o.hideZero) body.push({ kind: "grouptotal", cells: [{ content: g.totalLabel, colSpan: 6 }, $(calc.groups[g.id] ?? 0)] });
    }
    for (const f of doc.fees) if (calc.fees[f.id] || !o.hideZero) body.push({ kind: "grouptotal", cells: [{ content: `${f.code ? f.code + " - " : ""}${feeLabel(f, calc)}`, colSpan: 6 }, $(calc.fees[f.id])] });
    body.push({ kind: "line", cells: [{ content: "Total Above-The-Line", colSpan: 6 }, $(calc.atl)] });
    body.push({ kind: "line", cells: [{ content: "Total Below-The-Line", colSpan: 6 }, $(calc.btl)] });
    if (calc.other) body.push({ kind: "line", cells: [{ content: "Total Other", colSpan: 6 }, $(calc.other)] });
    body.push({ kind: "line", cells: [{ content: "Total Above and Below-The-Line", colSpan: 6 }, $(calc.subtotal)] });
    body.push({ kind: "grand", cells: [{ content: "Grand Total", colSpan: 6 }, $(calc.grand)] });

    pdf.setFont("helvetica", "normal"); pdf.setFontSize(9);
    pdf.text("Details", MARGIN, 52);
    autoTable(pdf, {
      startY: 58,
      margin: { left: MARGIN, right: MARGIN, top: 40, bottom: 40 },
      head: [["Account", "Description", "Amt", "Unit", "X", "Rate", "Subtotal"]],
      body: body.map((r) => r.cells) as RowInput[],
      theme: "plain",
      showHead: "everyPage",
      styles: { fontSize: 7.2, cellPadding: { top: 1.6, bottom: 1.6, left: 4, right: 4 }, textColor: 0, font: "helvetica", overflow: "linebreak" },
      headStyles: { fontStyle: "bold", lineWidth: { bottom: 0.6 }, lineColor: 0 },
      columnStyles: {
        0: { cellWidth: 52 }, 1: { cellWidth: "auto" }, 2: { halign: "right", cellWidth: 40 }, 3: { cellWidth: 46 },
        4: { halign: "right", cellWidth: 28 }, 5: { halign: "right", cellWidth: 54 }, 6: { halign: "right", cellWidth: 64 },
      },
      tableLineWidth: 0.6, tableLineColor: 0,
      didParseCell: (d) => {
        if (d.section === "head" && [2, 4, 5, 6].includes(d.column.index)) d.cell.styles.halign = "right";
        if (d.section !== "body") return;
        const r = kindOf(body, d.row);
        if (!r) return;
        const s = d.cell.styles;
        if (r.kind === "acct") { s.fontStyle = "bold"; s.fillColor = [255, 255, 255]; }
        else if (r.kind === "sub") s.fontStyle = "bold";
        else if (r.kind === "label") s.fontStyle = "bold";
        else if (r.kind === "note") { s.fontStyle = "italic"; s.textColor = 90; }
        else if (r.kind === "subtotal") { s.fillColor = SHADE.subtotal; s.fontStyle = "bold"; }
        else if (r.kind === "accttotal") { s.fillColor = SHADE.accttotal; s.fontStyle = "bold"; }
        else if (r.kind === "grouptotal") { s.fillColor = SHADE.grouptotal; s.fontStyle = "bold"; }
        else if (r.kind === "grand") { s.fillColor = SHADE.grand; s.textColor = 255; s.fontStyle = "bold"; }
      },
      didDrawCell: (d) => {
        if (d.section !== "body") return;
        const r = kindOf(body, d.row);
        if (!r) return;
        pdf.setDrawColor(0);
        if (d.column.index === 0 && (r.kind === "acct" || r.kind === "grouptotal" || r.kind === "grand")) {
          pdf.setLineWidth(0.5); pdf.line(MARGIN, d.cell.y, W - MARGIN, d.cell.y);
        } else if (d.column.index === 1) {
          // Rule between Account and Description, drawn with the Description cell so its shading can't cover it.
          pdf.setLineWidth(0.4); pdf.line(d.cell.x, d.cell.y, d.cell.x, d.cell.y + d.cell.height);
        }
      },
      didDrawPage: decorate,
    });
  }

  // ---------- Schedule summary ----------
  if (o.schedule) {
    newPage();
    const s = doc.schedule;
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(11);
    pdf.text(`${m.title || "Untitled"}: Production schedule`, MARGIN, 52);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5);
    pdf.text(`Week 1 begins ${fmtDate(weekDate(s.start, 0))}`, MARGIN, 66);
    const end = (w: number) => { const d = weekDate(s.start, w); d.setDate(d.getDate() + 6); return d; };
    const rows: RowInput[] = [
      ...s.phases.map((p) => [p.name, `Wk ${p.start + 1}–${p.start + p.length}`, `${p.length} weeks`, `${fmtDate(weekDate(s.start, p.start))} – ${fmtDate(end(p.start + p.length - 1))}`, p.note]),
      ...s.shoot.map((t) => [`Shoot: ${t.name}`, weeksSpan(t.days), `${shootTotal(t)} days`, "", ""]),
      ...s.crew.map((c) => [`Crew: ${c.role}`, `Wk ${c.start + 1}–${c.start + c.length}`, `${c.length} weeks${c.alloc < 1 ? ` @ ${Math.round(c.alloc * 100)}%` : ""}`, `${fmtDate(weekDate(s.start, c.start))} – ${fmtDate(end(c.start + c.length - 1))}`, ""]),
      ...[...s.milestones].sort((a, b) => a.week - b.week).map((ms) => [`Milestone: ${ms.name}`, `Wk ${ms.week + 1}`, "", fmtDate(weekDate(s.start, ms.week)), ""]),
    ];
    autoTable(pdf, {
      startY: 76, margin: { left: MARGIN, right: MARGIN, top: 40, bottom: 40 },
      head: [["Item", "Weeks", "Length", "Dates", "Note"]], body: rows, theme: "grid",
      styles: { fontSize: 7.5, cellPadding: 3, textColor: 0, lineColor: 180, lineWidth: 0.3 },
      headStyles: { fillColor: [230, 230, 230], textColor: 0, fontStyle: "bold" },
      didDrawPage: decorate,
    });
  }

  // ---------- Finance plan ----------
  if (o.finance) {
    newPage();
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(11);
    pdf.text(`${m.title || "Untitled"}: Finance plan`, MARGIN, 52);
    const amt = (s: string) => evalExpr(s, {}).value;
    const g = calc.grand || 1;
    const sec = doc.finance.secured.reduce((a, r) => a + amt(r.amount), 0);
    const pen = doc.finance.pending.reduce((a, r) => a + amt(r.amount), 0);
    const p = (n: number) => `${Math.round((n / g) * 100)}%`;
    autoTable(pdf, {
      startY: 64, margin: { left: MARGIN, right: MARGIN, top: 40, bottom: 40 },
      head: [["FUNDS SECURED", "AMOUNT", "%", "RIGHTS GRANTED", "REVENUE PARTICIPATION"]],
      body: [...doc.finance.secured.map((r) => [r.source, $(amt(r.amount)), p(amt(r.amount)), r.rights, r.participation]), [{ content: "TOTAL FUNDS SECURED", styles: { fontStyle: "bold" } }, $(sec), p(sec), "", ""]],
      theme: "grid", styles: { fontSize: 8, cellPadding: 3, textColor: 0, lineColor: 180, lineWidth: 0.3 }, headStyles: { fillColor: [230, 230, 230], textColor: 0 },
      columnStyles: { 1: { halign: "right" }, 2: { halign: "right" } }, didDrawPage: decorate,
    });
    const y2 = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 16;
    const gap = calc.grand - sec - pen;
    autoTable(pdf, {
      startY: y2, margin: { left: MARGIN, right: MARGIN, top: 40, bottom: 40 },
      head: [["FUNDS PENDING / STILL TO BE RAISED", "AMOUNT", "%", "STATUS", "EXPECTED NOTIFICATION"]],
      body: [
        ...doc.finance.pending.map((r) => [r.source, $(amt(r.amount)), p(amt(r.amount)), r.participation, r.date]),
        ...(gap > 0 ? [["TBD / additional funding to be sought", $(gap), p(gap), "", ""]] : []),
        [{ content: "TOTAL FUNDS PENDING", styles: { fontStyle: "bold" } }, $(pen + Math.max(0, gap)), p(pen + Math.max(0, gap)), "", ""],
        [{ content: "TOTAL BUDGET", styles: { fontStyle: "bold" } }, $(calc.grand), "100%", "", ""],
      ],
      theme: "grid", styles: { fontSize: 8, cellPadding: 3, textColor: 0, lineColor: 180, lineWidth: 0.3 }, headStyles: { fillColor: [230, 230, 230], textColor: 0 },
      columnStyles: { 1: { halign: "right" }, 2: { halign: "right" } }, didDrawPage: decorate,
    });
  }
  return pdf;
}

/** The row's kind, also for the continuation of a row that splits across pages. */
function kindOf(body: Row[], row: { index: number; raw: unknown }): Row | undefined {
  return body[row.index] ?? body.find((r) => r.cells === row.raw);
}

function feeLabel(f: BudgetDoc["fees"][number], calc: BudgetCalc) {
  if (!f.pct.trim()) return f.label;
  const r = evalExpr(f.pct, calc.env).value;
  return `${f.label} (${pct(r)} of ${$(feeBase(f, calc))})`;
}

function weeksSpan(days: Record<string, number>) {
  const ws = Object.keys(days).filter((k) => days[k]).map(Number).sort((a, b) => a - b);
  if (!ws.length) return "";
  return `Wk ${ws[0] + 1}–${ws[ws.length - 1] + 1}`;
}
