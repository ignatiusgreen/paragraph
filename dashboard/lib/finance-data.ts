import "server-only";
import { isPrivate } from "./privacy";
import { getProjects, getSettings, getTz, rows } from "./data";
import { burn, cardDueMonth, leadForecast, pipeline, projection, runway, type Inflow, type Outflow } from "./finance";
import { addMonths, today } from "./format";
import type { QboSnapshot } from "./qbo";
import { getBank, type BankSnapshot } from "./simplefin";
import type { ExpectedPayment, Lead, Overhead, Project } from "./types";

/** The finance picture worked out from the rows themselves (used by the pages and by the assistant API). */
export function financeFrom(
  settings: Record<string, unknown>, projects: Project[], overhead: Overhead[], todayDate: string,
  bank: BankSnapshot | null = null, bankError: string | null = null, extra: { leads?: Lead[]; payments?: ExpectedPayment[]; bankPending?: boolean } = {},
) {
  const thisMonth = todayDate.slice(0, 7);
  const qbo = (settings.qbo_snapshot as QboSnapshot | undefined) ?? null;
  const manualCash = typeof settings.cash_on_hand === "number" ? settings.cash_on_hand : null;
  // Cash comes from the live bank balances when they are available, then QuickBooks, then the figure typed in by hand.
  const cash = bank ? bank.cash : qbo ? qbo.cash : manualCash;
  const receivables = qbo?.receivables ?? 0;
  const b = burn(overhead);
  const payments = [...(extra.payments ?? [])].sort((x, y) => x.expected_on.localeCompare(y.expected_on));
  const leads = leadForecast(extra.leads ?? []);
  // A project with its own not-yet-invoiced amounts is counted through those, not through its budget, so nothing is counted twice.
  const itemised = new Set(payments.map((p) => p.project_id).filter(Boolean));
  const pipe = pipeline(projects).filter((p) => !itemised.has(p.project.id));
  const title = (id: string | null) => projects.find((p) => p.id === id)?.title;
  const nextMonth = addMonths(thisMonth, 1);
  const inflows: Inflow[] = [
    ...(receivables > 0 ? [{ label: "Open invoices (QuickBooks)", source: "receivables" as const, amount: receivables, month: nextMonth, booked: true }] : []),
    ...payments.map((p) => ({ label: [title(p.project_id), p.label].filter(Boolean).join(": "), source: "uninvoiced" as const, amount: Number(p.amount), month: p.expected_on.slice(0, 7), booked: true, href: p.project_id ? `/projects/${p.project_id}` : undefined })),
    // A project budget with no "money expected by" date is assumed to land next month, as before.
    ...pipe.map((p) => ({ label: p.project.title, source: "project" as const, amount: p.booked ? p.remaining : p.weighted, month: p.project.expected_on?.slice(0, 7) ?? nextMonth, booked: p.booked, href: `/projects/${p.project.id}` })),
    ...leads.flatMap((l) => l.parts.map((part, i) => ({
      label: [l.lead.name, l.lead.company].filter(Boolean).join(", ") + (l.parts.length > 1 ? ` (payment ${i + 1})` : ""),
      source: "newbiz" as const, amount: part.amount, month: part.month, booked: false, href: "/bizdev",
    }))),
  ];
  // What is owed on credit cards right now (the bank link's negative balances) is paid off on the next 20th.
  const cardBalance = bank ? Math.round(-bank.accounts.filter((a) => a.balance < 0).reduce((s, a) => s + a.balance, 0) * 100) / 100 : 0;
  const outflows: Outflow[] = cardBalance > 0 ? [{ label: "Credit card bill", amount: cardBalance, month: cardDueMonth(todayDate) }] : [];
  const series = projection({ cash: cash ?? 0, salary: b.salary, opex: b.opex, inflows, outflows, today: todayDate });
  const uninvoiced = payments.reduce((s, p) => s + Number(p.amount), 0);
  const booked = pipe.filter((p) => p.booked).reduce((s, p) => s + p.remaining, 0) + uninvoiced;
  const pitched = pipe.filter((p) => !p.booked).reduce((s, p) => s + p.weighted, 0) + leads.reduce((s, l) => s + l.weighted, 0);
  const known = cash != null && b.total > 0;
  return {
    qbo, bank, bankError, bankPending: !!extra.bankPending, manualCash, cash, receivables, burn: b, overhead, pipe, series, booked, pitched, known,
    payments, uninvoiced, leads, inflows, cardBalance, cardDue: outflows[0]?.month ?? null,
    // Simple runway: what's in hand or owed, divided by monthly overhead.
    monthsCashOnly: known ? cash! / b.total : null,
    monthsBooked: known ? (cash! + receivables + booked) / b.total : null,
    monthsWithPitches: known ? (cash! + receivables + booked + pitched) / b.total : null,
    outBooked: runway(series.map((m) => m.booked)),
    outWithPitches: runway(series.map((m) => m.withPitches)),
  };
}

/** Everything the Finance page and the dashboard tile need, from QuickBooks (or the manual cash figure) plus projects and overhead. */
export async function financeSummary() {
  const [settings, projects, overhead, tz, live, leads, payments] = await Promise.all([
    getSettings(), getProjects(), rows<Overhead>("overhead", "monthly", false), getTz(), getBank(), rows<Lead>("leads"), rows<ExpectedPayment>("expected_payments", "expected_on"),
  ]);
  return financeFrom(settings, projects, overhead, today(tz), live.bank, live.error, { leads, payments, bankPending: live.pending });
}
export const months = (n: number | null) => (isPrivate() ? "••" : n == null ? "—" : n >= 24 ? "24+" : n.toFixed(1));
