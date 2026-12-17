import { type BudgetDoc, type Meta, type Schedule, uid } from "../model.ts";
import { parseChart } from "../dsl.ts";
import { IDA_CHART } from "./ida-chart.ts";
import { STUDIO_CHART } from "./studio-chart.ts";

export type TemplateId = "ida-sample" | "ida-blank" | "studio";

export const TEMPLATES: { id: TemplateId; name: string; blurb: string }[] = [
  { id: "ida-sample", name: "Documentary feature (IDA template)", blurb: "The full IDA template with its sample numbers: 24 months, 10 interview days, 53 vérité days, 40 edit weeks. Accounts 1000 to 15000." },
  { id: "ida-blank", name: "Documentary feature, blank", blurb: "Same accounts and rates as the IDA template with every quantity cleared, so nothing is counted until you fill it in." },
  { id: "studio", name: "Studio / network episodic", blurb: "The studio chart of accounts used on the Dynamite budget: 1100 SCRIPT, 2000 PRODUCTION STAFF, 5000 EDITORIAL, 7100 INSURANCE." },
];

/** The Monday on or after today. */
function nextMonday() {
  const d = new Date();
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  return d.toISOString().slice(0, 10);
}

const blankMeta = (): Meta => ({
  title: "UNTITLED DOCUMENTARY", subtitle: "", budgetDate: new Date().toISOString().slice(0, 10), company: "Paragraph Films",
  execProducers: "", director: "", producer: "", editor: "", dop: "", lineProducer: "", preparedBy: "",
  length: "", originalFootage: "", archivalFootage: "", graphics: "", shootingFormat: "", editingFormat: "", finishingFormat: "",
  locations: "", union: "Non-Union", deliveryDate: "TBD", notes: ["", "", ""], currency: "USD",
});

const range = (from: number, to: number, n = 1) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [String(from + i), n]));

function idaSchedule(): Schedule {
  return {
    start: nextMonday(),
    extraWeeks: 2,
    phases: [
      { id: uid(), name: "Fundraising", start: 0, length: 27, color: "#f3d27a", global: "", note: "Continue fundraising" },
      { id: uid(), name: "Story research", start: 0, length: 18, color: "#b9a6e8", global: "RESEARCH_WEEKS", note: "Story, investigative and legal research" },
      { id: uid(), name: "Pre-production (prep)", start: 9, length: 9, color: "#9cc7f0", global: "PREP_WEEKS", note: "" },
      { id: uid(), name: "Production (shoot)", start: 18, length: 52, color: "#88c9a1", global: "PROD_WEEKS", note: "Vérité about 1 day a week, interviews in 4 blocks" },
      { id: uid(), name: "Archival research", start: 27, length: 34, color: "#e8b4c8", global: "", note: "" },
      { id: uid(), name: "Edit", start: 48, length: 40, color: "#f0a988", global: "EDIT_WEEKS", note: "ADE guideline: 1 month per 10 min of screen time" },
      { id: uid(), name: "Music & graphics", start: 63, length: 41, color: "#c8d77d", global: "", note: "Composer and graphics kickoff" },
      { id: uid(), name: "Finishing / post", start: 88, length: 16, color: "#7fc4c4", global: "FINISH_WEEKS", note: "12 weeks post + 4 weeks deliverables" },
      { id: uid(), name: "Festivals, distribution & impact", start: 70, length: 34, color: "#d9c3a5", global: "", note: "" },
    ],
    shoot: [
      { id: uid(), name: "Interviews", letter: "i", global: "SHOOTINTW_DAYS", color: "#5b7cfa", days: { "37": 2, "42": 3, "47": 3, "52": 2 } },
      { id: uid(), name: "Visuals / vérité", letter: "v", global: "SHOOTVIS_DAYS", color: "#2fa37a", days: range(17, 69) },
      { id: uid(), name: "Camera tests", letter: "t", global: "", color: "#d78f1f", days: { "36": 1 } },
    ],
    crew: [
      { id: uid(), role: "Director/Writer/DOP", start: 0, length: 104, alloc: 1, global: "" },
      { id: uid(), role: "Producer/Writer/Sound", start: 0, length: 104, alloc: 1, global: "" },
      { id: uid(), role: "Production Manager", start: 9, length: 95, alloc: 0.6, global: "PM_WEEKS" },
      { id: uid(), role: "Office PA", start: 9, length: 95, alloc: 0.6, global: "PA_WEEKS" },
      { id: uid(), role: "Archival Researcher", start: 27, length: 9, alloc: 0.4, global: "ARCHIVAL_WEEKS" },
      { id: uid(), role: "Assistant Editor", start: 32, length: 72, alloc: 1, global: "" },
      { id: uid(), role: "Editor", start: 48, length: 40, alloc: 1, global: "" },
    ],
    milestones: [
      { id: uid(), name: "Start edit", week: 48 },
      { id: uid(), name: "1st assembly", week: 62 },
      { id: uid(), name: "Cut 1", week: 68 },
      { id: uid(), name: "Cut 2", week: 74 },
      { id: uid(), name: "Picture lock", week: 87 },
      { id: uid(), name: "Delivery", week: 103 },
    ],
  };
}

function studioSchedule(): Schedule {
  return {
    start: nextMonday(),
    extraWeeks: 2,
    phases: [
      { id: uid(), name: "Development & prep", start: 0, length: 6, color: "#9cc7f0", global: "PREP_WEEKS", note: "" },
      { id: uid(), name: "Production (shoot)", start: 6, length: 8, color: "#88c9a1", global: "PROD_WEEKS", note: "" },
      { id: uid(), name: "Wrap", start: 14, length: 2, color: "#e8b4c8", global: "WRAP_WEEKS", note: "" },
      { id: uid(), name: "Post-production", start: 14, length: 45, color: "#f0a988", global: "POST_WEEKS", note: "" },
    ],
    shoot: [
      { id: uid(), name: "Interviews", letter: "i", global: "SHOOT_INTERVIEW_DAYS", color: "#5b7cfa", days: { "6": 5, "7": 5, "9": 5 } },
      { id: uid(), name: "Recreations", letter: "r", global: "SHOOT_RECREATION_DAYS", color: "#2fa37a", days: { "11": 5, "12": 5 } },
      { id: uid(), name: "Pick ups", letter: "p", global: "PICKUP_DAYS", color: "#d78f1f", days: { "13": 2 } },
    ],
    crew: [
      { id: uid(), role: "Line Producer", start: 0, length: 16, alloc: 1, global: "LP_WEEKS" },
      { id: uid(), role: "Production Coordinator", start: 2, length: 14, alloc: 1, global: "PC_WEEKS" },
      { id: uid(), role: "Editor", start: 14, length: 40, alloc: 1, global: "EDITOR_WEEKS" },
      { id: uid(), role: "Assistant Editor", start: 12, length: 45, alloc: 1, global: "AE_WEEKS" },
    ],
    milestones: [
      { id: uid(), name: "First shoot day", week: 6 },
      { id: uid(), name: "Rough cut", week: 30 },
      { id: uid(), name: "Picture lock", week: 50 },
      { id: uid(), name: "Delivery", week: 58 },
    ],
  };
}

export function newBudget(t: TemplateId, title?: string): BudgetDoc {
  if (t === "studio") {
    const { groups, accounts } = parseChart(STUDIO_CHART);
    const meta = { ...blankMeta(), title: title || "UNTITLED SERIES", subtitle: "3 Episodes", union: "Non-Union" };
    return {
      v: 1, chart: "studio", meta, schedule: studioSchedule(), groups, accounts,
      globals: [
        { id: uid(), name: "EPISODES", value: "3", desc: "episodes" },
        { id: uid(), name: "FRINGE", value: "20.93%", desc: "FICA 6.2% + Medicare 1.45% + CA-SUI 6.2% + FUTA 0.9% + WC 4.18% + payroll fee 2%" },
        { id: uid(), name: "MISC", value: "150", desc: "Miscellaneous allowance" },
        { id: uid(), name: "CONTINGENCY", value: "0%", desc: "Contingency" },
      ],
      fees: [
        { id: uid(), code: "", label: "CONTINGENCY", pct: "CONTINGENCY", base: "subtotal", customBase: "", flat: "" },
        { id: uid(), code: "8000", label: "PRODUCTION COMPANY FEE", pct: "10%", base: "subtotal", customBase: "", flat: "" },
      ],
      finance: { secured: [], pending: [] },
    };
  }
  const { groups, accounts } = parseChart(IDA_CHART);
  if (t === "ida-blank") {
    for (const a of accounts) for (const l of a.lines) if (l.kind === "line" && !/[A-Z_]{3,}/.test(l.qty)) l.qty = "";
  }
  const sample = t === "ida-sample";
  const meta: Meta = sample
    ? {
        ...blankMeta(), title: title || "UNTITLED EXCELLENT DOCUMENTARY FILM", company: "Paragraph Films",
        director: "Excellent Director", producer: "Excellent Producer", editor: "Super Cutter", lineProducer: "OnBudget Smithee", preparedBy: "OnBudget Smithee",
        length: "95 min (approx.)", originalFootage: "90 min", archivalFootage: "3 min", graphics: "2 min (Opening title, End credits)",
        shootingFormat: "4K UHD", editingFormat: "Avid DNX36 offline", finishingFormat: "4K UHD (Quicktime, IMF, DCP)",
        locations: "New York, Los Angeles, Houston", union: "Non-Union", deliveryDate: "TBD",
      }
    : { ...blankMeta(), title: title || "UNTITLED DOCUMENTARY" };
  return {
    v: 1, chart: "ida", meta, schedule: idaSchedule(), groups, accounts,
    globals: [
      { id: uid(), name: "SOUND_DAYS", value: "SHOOTINTW_DAYS", desc: "days w/ sound recordist" },
      { id: uid(), name: "BCAM_DAYS", value: "0", desc: "days w/ additional \"B\" camera" },
      { id: uid(), name: "RUNTIME", value: "95", desc: "finished length in minutes (captions, subtitles, AD)" },
      { id: uid(), name: "CONTINGENCY", value: "7.5%", desc: "Contingency (typically 6% to 10%)" },
      { id: uid(), name: "MISC", value: "150", desc: "Miscellaneous" },
      { id: uid(), name: "FISCAL", value: "5%", desc: "Fiscal sponsor fee (USA grant funds only)" },
      { id: uid(), name: "FRINGE", value: "18.35%", desc: "FICA 6.2%, Medicare 1.45%, Workers Comp, Payroll, FUTA 0.6%, NYS SUTA 4.025% + RS 0.075%" },
    ],
    fees: [
      { id: uid(), code: "", label: "CONTINGENCY", pct: "CONTINGENCY", base: "subtotal", customBase: "", flat: "" },
      { id: uid(), code: "", label: "FISCAL SPONSOR FEE (applied to USA grants only)", pct: "FISCAL", base: "custom", customBase: sample ? "435000" : "0", flat: "" },
      { id: uid(), code: "", label: "PRODUCTION SERVICES FEE (approx 10%, if applicable)", pct: "", base: "subtotal", customBase: "", flat: "0" },
    ],
    finance: sample
      ? {
          secured: [
            ["Grant 1", "75000", "none", "none"], ["Grant 2", "150000", "none", "none"], ["Grant 3", "100000", "none", "none"],
            ["Country 1 Broadcaster", "250000", "USA Public TV", "net profit"], ["Country 2 Broadcaster", "50000", "UK Public TV", "none"],
            ["Private Investor 1", "50000", "none", "recoup+10% premium+net profit"], ["Private Investor 2", "50000", "none", "recoup+net profit"],
            ["Crowdfunding", "50000", "none", "none"], ["Producer Cash (Advance)", "25000", "none", "recoup"],
          ].map(([source, amount, rights, participation]) => ({ id: uid(), source, amount, rights, participation, date: "" })),
          pending: [
            ["Grant 1", "40000", "Applied", ""], ["Grant 2", "40000", "Applied", ""], ["Grant 3", "30000", "Will apply", ""],
            ["Country 3 Broadcaster", "50000", "In discussions", ""], ["Country 4 Broadcaster", "38000", "In discussions", ""],
          ].map(([source, amount, participation, date]) => ({ id: uid(), source, amount, rights: "", participation, date })),
        }
      : { secured: [], pending: [] },
  };
}
