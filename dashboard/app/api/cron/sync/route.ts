import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/cron";
import { adminDb } from "@/lib/supabase/admin";
import { pullCalendar, syncNotebook } from "@/lib/google";
import { syncQbo } from "@/lib/qbo";
import { snapshotMetrics } from "@/lib/metrics";
import { refreshBank } from "@/lib/simplefin";
import { DEFAULT_TZ, today } from "@/lib/format";
import { syncWorkback } from "@/lib/workback";
import { syncIcs } from "@/lib/ics";

// Daily: pull Google Calendar, refresh QuickBooks, record analytics, rewrite the notebook doc, reread workback sheets.
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data } = await adminDb().from("settings").select("value").eq("key", "timezone").maybeSingle();
  const tz = typeof data?.value === "string" && data.value ? data.value : DEFAULT_TZ;
  const out: Record<string, unknown> = {};
  const step = async (name: string, fn: () => Promise<unknown>) => {
    try { out[name] = await fn(); } catch (e) { out[name] = { error: (e as Error).message }; }
  };
  await step("calendar", () => pullCalendar(tz));
  await step("other calendars", () => syncIcs(tz));
  await step("quickbooks", () => syncQbo());
  await step("metrics", () => snapshotMetrics());
  await step("bank", async () => { const r = await refreshBank(); return r.error ? { error: r.error } : { accounts: r.bank?.accounts.length ?? 0 }; });
  await step("notebook", () => syncNotebook());
  await step("workbacks", async () => {
    const { data: linked } = await adminDb().from("projects").select("id").not("workback_url", "is", null).eq("archived", false);
    const results: string[] = [];
    for (const p of linked ?? []) results.push((await syncWorkback(adminDb(), p.id, { today: today(tz) })).status);
    return results;
  });
  return NextResponse.json(out);
}
