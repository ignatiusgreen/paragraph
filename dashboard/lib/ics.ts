import { createHash } from "node:crypto";
import ical, { type VEvent } from "node-ical";
import { adminDb } from "./supabase/admin";
import { addDays, today } from "./format";

/** A calendar read from its private iCal link (Google: "Secret address in iCal format"; Outlook: "Publish calendar" ICS link). */
export type IcsCalendar = { label: string; url: string };

export function readIcsCalendars(v: unknown): IcsCalendar[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => ({ label: String((x as IcsCalendar)?.label ?? "").trim().slice(0, 60), url: String((x as IcsCalendar)?.url ?? "").trim().replace(/^webcal:\/\//i, "https://") }))
    .filter((x) => /^https:\/\//i.test(x.url))
    .slice(0, 6);
}

const text = (v: unknown) => (typeof v === "string" ? v : v && typeof v === "object" && "val" in v ? String((v as { val: unknown }).val) : "") || "";

/** Date and HH:MM of an instant in the dashboard's time zone. */
function local(d: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
/** All-day dates are midnight in the server's zone (UTC on Vercel), so read them as written. */
const dayOf = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

/** Read every linked calendar into the events table (30 days back, a year ahead). Events gone from a calendar are removed. */
export async function pullIcsCalendars(tz: string, list: IcsCalendar[]): Promise<{ label: string; count?: number; error?: string }[]> {
  const sb = adminDb();
  const t = today(tz), fromDay = addDays(t, -30), toDay = addDays(t, 365);
  const from = new Date(fromDay + "T00:00:00Z"), to = new Date(toDay + "T23:59:59Z");
  const out: { label: string; count?: number; error?: string }[] = [];
  for (const cal of list) {
    const key = createHash("sha1").update(cal.url).digest("hex").slice(0, 10);
    try {
      const res = await fetch(cal.url, { headers: { Accept: "text/calendar" }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`the link answered ${res.status}`);
      const body = await res.text();
      if (!/BEGIN:VCALENDAR/i.test(body)) throw new Error("that link isn't an iCal calendar");
      const data = ical.sync.parseICS(body);
      const rows: Record<string, unknown>[] = [];
      for (const c of Object.values(data)) {
        if (!c || (c as { type?: string }).type !== "VEVENT") continue;
        const e = c as VEvent;
        if (e.status === "CANCELLED" || !e.start) continue;
        const instances = e.rrule
          ? ical.expandRecurringEvent(e, { from, to, maxIterations: 5000 })
          : [{ start: e.start, end: e.end ?? e.start, isFullDay: e.datetype === "date", summary: e.summary, event: e }];
        for (const i of instances) {
          const ev = i.event ?? e;
          if (ev.status === "CANCELLED") continue;
          const s = new Date(i.start as Date), en = new Date((i.end ?? i.start) as Date);
          let date: string, end: string, st: string | null = null, et: string | null = null;
          if (i.isFullDay) { date = dayOf(s); end = addDays(dayOf(en), -1); if (end < date) end = date; }
          else { const a = local(s, tz), b = local(en, tz); date = a.date; end = b.date; st = a.time; et = b.time; }
          if (end < fromDay || date > toDay) continue;
          rows.push({
            ext_id: `ics:${key}:${createHash("sha1").update(`${e.uid}|${s.toISOString()}`).digest("hex").slice(0, 24)}`,
            title: text(i.summary ?? ev.summary) || "(No title)", date, end_date: end !== date ? end : null, start_time: st, end_time: et,
            location: text(ev.location) || null, notes: [cal.label ? `Calendar: ${cal.label}` : "", text(ev.description)].filter(Boolean).join("\n\n").slice(0, 4000) || null,
            source: "ics",
          });
        }
      }
      const unique = [...new Map(rows.map((r) => [r.ext_id as string, r])).values()];
      const { data: existing } = await sb.from("events").select("id,ext_id").like("ext_id", `ics:${key}:%`);
      const seen = new Set(unique.map((r) => r.ext_id as string));
      for (let k = 0; k < unique.length; k += 500) {
        const { error } = await sb.from("events").upsert(unique.slice(k, k + 500), { onConflict: "ext_id" });
        if (error) throw new Error(error.message);
      }
      const gone = (existing ?? []).filter((r) => !seen.has(r.ext_id as string)).map((r) => r.id as string);
      for (let k = 0; k < gone.length; k += 200) await sb.from("events").delete().in("id", gone.slice(k, k + 200));
      out.push({ label: cal.label || "Calendar", count: unique.length });
    } catch (err) {
      out.push({ label: cal.label || "Calendar", error: (err as Error).message });
    }
  }
  return out;
}

export type IcsStatus = { at: string; results: { label: string; count?: number; error?: string }[] };

/** Read the linked calendars from Settings, pull them, and record how it went. */
export async function syncIcs(tz: string): Promise<IcsStatus | null> {
  const { data } = await adminDb().from("settings").select("value").eq("key", "ics_calendars").maybeSingle();
  const list = readIcsCalendars(data?.value);
  if (!list.length) return null;
  const status: IcsStatus = { at: new Date().toISOString(), results: await pullIcsCalendars(tz, list) };
  await adminDb().from("settings").upsert({ key: "ics_status", value: status, updated_at: status.at });
  return status;
}

/** True when the linked calendars haven't been read in the last `ms`. */
export const icsStale = (status: unknown, ms = 15 * 60_000) => {
  const at = (status as IcsStatus | undefined)?.at;
  return !at || Date.now() - +new Date(at) > ms;
};
