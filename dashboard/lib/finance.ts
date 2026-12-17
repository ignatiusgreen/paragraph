import { addMonths } from "./format";
import type { Lead, Overhead, Project } from "./types";

/** How much of an amount to count, given its odds: at 70% or more it is counted in full; below that, not at all. No pro rata. */
export const COUNT_FROM = 70;
export const counted = (amount: number, probability: number) => (probability >= COUNT_FROM ? amount : 0);

export type Pipeline = { project: Project; booked: boolean; net: number; remaining: number; probability: number; weighted: number };

/** Default odds for work that isn't booked yet. */
const DEFAULT_ODDS: Record<string, number> = { bidding: 50, pitching_finance: 25, pitch_dev: 10 };
// Work that is booked (it pays): Branded from Production kickoff on, documentary from prep, architecture from construction.
const BOOKED = new Set([
  "pr_kickoff", "prep_crew_hire", "prep_location_scout", "prep_director_scout", "prep_dept_heads", "prep_prepro", "shooting", "wrap",
  "post_kickoff", "rough_cut", "fine_cut", "picture_lock", "vfx", "music_sound", "color", "output", "delivered",
  "prep", "post", "construction", "finishes",
]);

/** What each project with a budget is still expected to bring in, net of hard costs. */
export function pipeline(projects: Project[]): Pipeline[] {
  // Architecture projects are investments: their budget is money going out, so it is never counted as income to come.
  return projects.filter((p) => p.kind !== "architecture" && Number(p.budget) > 0).map((p) => {
    const budget = Number(p.budget), costs = Number(p.hard_costs ?? 0), invoiced = Math.min(Number(p.invoiced ?? 0), budget);
    const booked = BOOKED.has(p.stage);
    const net = budget - costs;
    // Invoiced money is already cash or a receivable, so only the un-invoiced share counts here.
    const remaining = net * (1 - invoiced / budget);
    const probability = booked ? 100 : p.probability ?? DEFAULT_ODDS[p.stage] ?? 0;
    return { project: p, booked, net, remaining, probability, weighted: counted(remaining, probability) };
  }).filter((x) => x.remaining > 0);
}

export function burn(overhead: Overhead[]) {
  const salary = overhead.filter((o) => o.category === "salary").reduce((s, o) => s + Number(o.monthly), 0);
  const opex = overhead.filter((o) => o.category === "opex").reduce((s, o) => s + Number(o.monthly), 0);
  return { salary, opex, total: salary + opex };
}

export type ProjectionMonth = { month: string; start: number; salary: number; opex: number; cards: number; booked: number; withPitches: number; inBooked: number; inPitches: number };
/** Money expected to arrive: `booked` is confirmed work; otherwise `amount` is already weighted by the odds of landing it. */
export type Inflow = { label: string; source: "receivables" | "uninvoiced" | "project" | "newbiz"; amount: number; month: string | null; booked: boolean; href?: string };

/** Default odds of landing a New Biz lead, by how far along it is. */
export const LEAD_ODDS: Record<string, number> = { lead: 10, contacted: 20, meeting: 35, proposal: 50 };
/** `parts` are the payments the lead would bring: half on each date when two are given, otherwise all at once. */
export type LeadForecast = { lead: Lead; probability: number; weighted: number; month: string | null; parts: { month: string; amount: number }[] };
/** When a lead's money is expected: payment one and payment two (half each), a single date, or failing both a month after the project wraps. */
export function leadPayDates(l: Lead): string[] {
  const dates = [l.paid_on, l.paid_on_2].filter((d): d is string => !!d).sort();
  return dates.length ? dates : l.project_end ? [addMonths(l.project_end.slice(0, 7), 1) + "-01"] : [];
}
/** Open leads with a value: what each is expected to bring in, weighted by its odds, and the month it would pay. */
export function leadForecast(leads: Lead[]): LeadForecast[] {
  return leads.filter((l) => !["won", "lost"].includes(l.status) && Number(l.est_value) > 0).map((l) => {
    const probability = l.probability ?? LEAD_ODDS[l.status] ?? 0;
    // Paid date first; failing that, a month after the project would wrap.
    const dates = leadPayDates(l), weighted = counted(Number(l.est_value), probability);
    return { lead: l, probability, weighted, month: dates[0]?.slice(0, 7) ?? null, parts: dates.map((d) => ({ month: d.slice(0, 7), amount: weighted / dates.length })) };
  });
}

/** The day of the month salaries go out. Each payment covers the following month, so a month's salary is paid before it starts. */
export const SALARY_DAY = 27;
export const PROJECTION_MONTHS = 6;
/** The day of the month the credit card bill is paid. */
export const CARD_DAY = 20;
/** A one-off payment going out, such as the credit card balance at its next due date. */
export type Outflow = { label: string; amount: number; month: string };
/** The month the current card balance gets paid: this month if the 20th hasn't passed, otherwise next month. */
export const cardDueMonth = (today: string) => (Number(today.slice(8, 10)) <= CARD_DAY ? today.slice(0, 7) : addMonths(today.slice(0, 7), 1));

/**
 * Month-by-month cash for the coming months: confirmed money only, and with projected work counted at its odds.
 * Each month's salary is paid in full on the 27th of the month before, so the current month's salary has already
 * gone out and is never taken off; every later month takes off its own. Money with a date already past is assumed
 * to land this month; money with no date is left out.
 */
export function projection(opts: { cash: number; salary: number; opex: number; inflows: Inflow[]; outflows?: Outflow[]; today: string; months?: number }): ProjectionMonth[] {
  const { cash, salary, opex, inflows, outflows = [], today, months = PROJECTION_MONTHS } = opts;
  const thisMonth = today.slice(0, 7);
  const out: ProjectionMonth[] = [];
  let a = cash, b = cash;
  for (let i = 0; i < months; i++) {
    const month = addMonths(thisMonth, i);
    const lands = (f: Inflow) => f.month != null && (f.month < thisMonth ? thisMonth : f.month) === month;
    const inBooked = inflows.filter((f) => f.booked && lands(f)).reduce((s, f) => s + f.amount, 0);
    const inPitches = inflows.filter((f) => !f.booked && lands(f)).reduce((s, f) => s + f.amount, 0);
    const salaryOut = i === 0 ? 0 : salary;
    const cards = outflows.filter((o) => o.month === month).reduce((s, o) => s + o.amount, 0);
    const start = a;
    a += inBooked - salaryOut - opex - cards;
    b += inBooked + inPitches - salaryOut - opex - cards;
    out.push({ month, start, salary: salaryOut, opex, cards, booked: a, withPitches: b, inBooked, inPitches });
  }
  return out;
}

/** Months until the balance first goes negative (null = beyond the window). */
export function runway(series: number[]) {
  const i = series.findIndex((v) => v < 0);
  return i === -1 ? null : i;
}
