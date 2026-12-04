import "server-only";
import { isPrivate } from "./privacy";
import { getProjects, getSettings, getTz, rows } from "./data";
import { burn, pipeline, projection, runway } from "./finance";
import { today } from "./format";
import type { QboSnapshot } from "./qbo";
import { getBank, type BankSnapshot } from "./simplefin";
import type { Overhead, Project } from "./types";

/** The finance picture worked out from the rows themselves (used by the pages and by the assistant API). */
export function financeFrom(settings: Record<string, unknown>, projects: Project[], overhead: Overhead[], thisMonth: string, bank: BankSnapshot | null = null, bankError: string | null = null) {
  const qbo = (settings.qbo_snapshot as QboSnapshot | undefined) ?? null;
  const manualCash = typeof settings.cash_on_hand === "number" ? settings.cash_on_hand : null;
  // Cash comes from the live bank balances when they are available, then QuickBooks, then the figure typed in by hand.
  const cash = bank ? bank.cash : qbo ? qbo.cash : manualCash;
  const receivables = qbo?.receivables ?? 0;
  const b = burn(overhead);
  const pipe = pipeline(projects);
  const series = projection({ cash: cash ?? 0, receivables, monthlyBurn: b.total, pipe, thisMonth });
  const booked = pipe.filter((p) => p.booked).reduce((s, p) => s + p.remaining, 0);
  const pitched = pipe.filter((p) => !p.booked).reduce((s, p) => s + p.weighted, 0);
  const known = cash != null && b.total > 0;
  return {
    qbo, bank, bankError, manualCash, cash, receivables, burn: b, overhead, pipe, series, booked, pitched, known,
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
  const [settings, projects, overhead, tz, live] = await Promise.all([getSettings(), getProjects(), rows<Overhead>("overhead", "monthly", false), getTz(), getBank()]);
  return financeFrom(settings, projects, overhead, today(tz).slice(0, 7), live.bank, live.error);
}
export const months = (n: number | null) => (isPrivate() ? "••" : n == null ? "—" : n >= 24 ? "24+" : n.toFixed(1));
