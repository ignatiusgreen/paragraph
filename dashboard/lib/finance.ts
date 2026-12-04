import { addMonths } from "./format";
import type { Lead, Overhead, Project } from "./types";

export type Pipeline = { project: Project; booked: boolean; net: number; remaining: number; probability: number; weighted: number };

/** Default odds for work that isn't booked yet. */
const DEFAULT_ODDS: Record<string, number> = { bidding: 50, pitching_finance: 25, pitch_dev: 10 };
const BOOKED = new Set(["in_production", "post_production", "finishing", "delivered", "prep", "shooting", "post"]);

/** What each project with a budget is still expected to bring in, net of hard costs. */
export function pipeline(projects: Project[]): Pipeline[] {
  return projects.filter((p) => Number(p.budget) > 0).map((p) => {
    const budget = Number(p.budget), costs = Number(p.hard_costs ?? 0), invoiced = Math.min(Number(p.invoiced ?? 0), budget);
    const booked = BOOKED.has(p.stage);
    const net = budget - costs;
    // Invoiced money is already cash or a receivable, so only the un-invoiced share counts here.
    const remaining = net * (1 - invoiced / budget);
    const probability = booked ? 100 : p.probability ?? DEFAULT_ODDS[p.stage] ?? 0;
    return { project: p, booked, net, remaining, probability, weighted: remaining * (probability / 100) };
  }).filter((x) => x.remaining > 0);
}

export function burn(overhead: Overhead[]) {
  const salary = overhead.filter((o) => o.category === "salary").reduce((s, o) => s + Number(o.monthly), 0);
  const opex = overhead.filter((o) => o.category === "opex").reduce((s, o) => s + Number(o.monthly), 0);
  return { salary, opex, total: salary + opex };
}

export type ProjectionMonth = { month: string; start: number; booked: number; withPitches: number; inBooked: number; inPitches: number };
/** Money expected to arrive: `booked` is confirmed work; otherwise `amount` is already weighted by the odds of landing it. */
export type Inflow = { label: string; source: "receivables" | "uninvoiced" | "project" | "newbiz"; amount: number; month: string | null; booked: boolean; href?: string };

/** Default odds of landing a New Biz lead, by how far along it is. */
export const LEAD_ODDS: Record<string, number> = { lead: 10, contacted: 20, meeting: 35, proposal: 50 };
export type LeadForecast = { lead: Lead; probability: number; weighted: number; month: string | null };
/** Open leads with a value: what each is expected to bring in, weighted by its odds, and the month it would pay. */
export function leadForecast(leads: Lead[]): LeadForecast[] {
  return leads.filter((l) => !["won", "lost"].includes(l.status) && Number(l.est_value) > 0).map((l) => {
    const probability = l.probability ?? LEAD_ODDS[l.status] ?? 0;
    // Paid date first; failing that, a month after the project would wrap.
    const month = l.paid_on?.slice(0, 7) ?? (l.project_end ? addMonths(l.project_end.slice(0, 7), 1) : null);
    return { lead: l, probability, weighted: Number(l.est_value) * (probability / 100), month };
  });
}

/**
 * Month-by-month cash for the coming months: confirmed money only, and with projected work weighted by its odds.
 * Money with a date already past is assumed to land this month; money with no date at all is left out
 * unless `undatedNextMonth` says to count it next month (used for project budgets, as before).
 */
export function projection(opts: { cash: number; monthlyBurn: number; inflows: Inflow[]; thisMonth: string; months?: number }): ProjectionMonth[] {
  const { cash, monthlyBurn, inflows, thisMonth, months = 12 } = opts;
  const out: ProjectionMonth[] = [];
  let a = cash, b = cash;
  for (let i = 0; i < months; i++) {
    const month = addMonths(thisMonth, i);
    const lands = (f: Inflow) => f.month != null && (f.month < thisMonth ? thisMonth : f.month) === month;
    const inBooked = inflows.filter((f) => f.booked && lands(f)).reduce((s, f) => s + f.amount, 0);
    const inPitches = inflows.filter((f) => !f.booked && lands(f)).reduce((s, f) => s + f.amount, 0);
    const start = a;
    a += inBooked - monthlyBurn;
    b += inBooked + inPitches - monthlyBurn;
    out.push({ month, start, booked: a, withPitches: b, inBooked, inPitches });
  }
  return out;
}

/** Months until the balance first goes negative (null = beyond the window). */
export function runway(series: number[]) {
  const i = series.findIndex((v) => v < 0);
  return i === -1 ? null : i;
}
