// Instagram posting cadence: which days and at what time stories and feed posts go out.
// No imports on purpose: the tests load this file directly.

export type Cadence = {
  /** Days of the week, 0 = Sunday. */
  story_days: number[]; story_time: string;
  feed_days: number[]; feed_time: string;
  /** Stop posting (the queue stays as it is). */
  paused: boolean;
};

export const DEFAULT_CADENCE: Cadence = { story_days: [1, 3, 5], story_time: "09:00", feed_days: [4], feed_time: "12:00", paused: false };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const days = (v: unknown, d: number[]) => (Array.isArray(v) ? [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : d);

export function readCadence(v: unknown): Cadence {
  const o = (v && typeof v === "object" ? v : {}) as Partial<Cadence>;
  return {
    story_days: days(o.story_days, DEFAULT_CADENCE.story_days),
    story_time: TIME.test(String(o.story_time)) ? String(o.story_time) : DEFAULT_CADENCE.story_time,
    feed_days: days(o.feed_days, DEFAULT_CADENCE.feed_days),
    feed_time: TIME.test(String(o.feed_time)) ? String(o.feed_time) : DEFAULT_CADENCE.feed_time,
    paused: !!o.paused,
  };
}

/** "3 stories + 1 feed post a week" */
export function cadenceSummary(c: Cadence) {
  if (c.paused) return "Paused";
  const s = c.story_days.length, f = c.feed_days.length;
  const parts = [s ? `${s} ${s === 1 ? "story" : "stories"}` : "", f ? `${f} feed post${f === 1 ? "" : "s"}` : ""].filter(Boolean);
  return parts.length ? `${parts.join(" + ")} a week` : "No days set";
}

/** Minutes the zone is ahead of UTC at a moment. */
function offset(tz: string, at: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(at).map((x) => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(at.getTime() / 60000) * 60000) / 60000;
}

/** A wall-clock time in a zone, as a real moment. */
export function zoned(date: string, time: string, tz: string) {
  const [y, m, d] = date.split("-").map(Number), [hh, mm] = time.split(":").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const first = new Date(guess.getTime() - offset(tz, guess) * 60000);
  return new Date(guess.getTime() - offset(tz, first) * 60000);
}

/** The next `n` posting moments for a kind of post, after `from`. */
export function igSlots(c: Cadence, kind: "story" | "feed", tz: string, from: Date, n: number) {
  const ds = kind === "story" ? c.story_days : c.feed_days, time = kind === "story" ? c.story_time : c.feed_time;
  const out: Date[] = [];
  if (!ds.length || n <= 0) return out;
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(from);
  const start = new Date(`${local}T12:00:00Z`);
  for (let i = 0; out.length < n && i < 400; i++) {
    const d = new Date(start.getTime() + i * 864e5);
    if (!ds.includes(d.getUTCDay())) continue;
    const at = zoned(d.toISOString().slice(0, 10), time, tz);
    if (at > from) out.push(at);
  }
  return out;
}
