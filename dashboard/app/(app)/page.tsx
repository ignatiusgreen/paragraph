import Link from "next/link";
import { loadPrivacy } from "@/lib/privacy";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { after } from "next/server";
import { hasServiceKey, setSetting } from "@/lib/integrations";
import { icsStale, syncIcs } from "@/lib/ics";
import { Card, Empty, eventWhen, PageHead, RowForm, TodoFields, TodoItem, F } from "@/components/ui";
import { AutoSelect, HeroClock, HeroWeather, ImageField, Modal, ScrollList, ShuffleButton } from "@/components/client";
import { setFeaturedProject } from "@/app/(app)/actions";
import { WidgetGrid } from "@/components/WidgetGrid";
import { getEvents, getProjects, getRecentNoteStamps, getSettings, getTodos, getTz, rows } from "@/lib/data";
import { scoreProjects, topPerSection } from "@/lib/activity";
import { financeSummary, months } from "@/lib/finance-data";
import { DEFAULT_FEEDS, getNews } from "@/lib/feeds";
import { getInspiration, readSources, shuffle } from "@/lib/inspiration";
import { getFeedEvents } from "@/lib/industry";
import { PortfolioGantt } from "@/components/PortfolioGantt";
import { Spark } from "@/components/charts";
import { REVIEW_PORTAL_URL, videoAnalytics } from "@/lib/video-analytics";
import { addDays, fmtDate, money, monthGrid, nowTime, relDay, today } from "@/lib/format";
import { type IndustryEvent, type TimelineItem, KIND_LABEL, KIND_PATH, KINDS, stageLabel, STAGES, type Kind, type Lead, type Pin, isClientWork } from "@/lib/types";

// The Finance panel can start a background refresh of the bank balances, which may take most of a minute.
export const maxDuration = 60;

const EVENT_KINDS = [{ value: "deadline", label: "Submission deadline" }, { value: "event", label: "Event" }];
function IndustryFields({ event }: { event?: IndustryEvent }) {
  return (
    <div className="fgrid">
      <F label="What" name="title" defaultValue={event?.title} required full placeholder="e.g. SXSW feature film — final deadline" />
      <F label="Festival or organisation" name="org" defaultValue={event?.org} />
      <F label="Type" name="kind" options={EVENT_KINDS} defaultValue={event?.kind ?? "deadline"} />
      <F label="Date" name="date" type="date" defaultValue={event?.date} />
      <F label="Last day (if it runs several days)" name="end_date" type="date" defaultValue={event?.end_date} />
      <F label="Link" name="url" type="url" defaultValue={event?.url} full placeholder="https://…" />
      <F label="Notes" name="notes" defaultValue={event?.notes} full />
    </div>
  );
}

const RAMP = ["#b0d4e4", "#7fb4c0", "#4b929b", "#04656b", "#114c5a", "#172b36", "#041b21"];
const ago = (iso: string | null) => {
  if (!iso) return "";
  const h = Math.round((Date.now() - +new Date(iso)) / 3600000);
  return h < 1 ? "just now" : h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};

export default async function Dashboard() {
  await loadPrivacy();
  const tz = await getTz();
  // Vercel tells us roughly where the request came from; the weather panel uses it until the browser shares a precise location.
  const h = await headers();
  const lat = Number(h.get("x-vercel-ip-latitude")), lon = Number(h.get("x-vercel-ip-longitude"));
  const approx = h.get("x-vercel-ip-latitude") && Number.isFinite(lat) && Number.isFinite(lon)
    ? { lat: +lat.toFixed(2), lon: +lon.toFixed(2), place: [decodeURIComponent(h.get("x-vercel-ip-city") ?? ""), h.get("x-vercel-ip-country-region")].filter(Boolean).join(", ") }
    : null;
  const t = today(tz), ym = t.slice(0, 7);
  const grid = monthGrid(ym);
  // Everything the page needs is asked for at once, not one after another.
  const [todos, projects, events, leads, pins, settings, fin, va, timelineItems, manualEvents, feedResults, noteStamps] = await Promise.all([
    getTodos(), getProjects(), getEvents(grid[0][0], addDays(t, 45)), rows<Lead>("leads"),
    rows<Pin>("pins", "created_at", false), getSettings(), financeSummary(), videoAnalytics(), rows<TimelineItem>("timeline_items", "start_date"),
    rows<IndustryEvent>("industry_events", "date"), getFeedEvents().catch(() => []), getRecentNoteStamps(addDays(t, -30)),
  ]);
  const savedLayout = Array.isArray(settings.dashboard_layout) ? (settings.dashboard_layout as { id: string; span: string }[]) : null;
  // The Projects panel: active work only. Narrative ideas still in Ideation are left out.
  const activeProjects = projects.filter((p) => (isClientWork(p.kind) ? p.stage !== "delivered" : p.kind === "narrative" ? ["in_development", "writing"].includes(p.stage) : true));
  // Most active: per section, the active project with the most going on (falls back to any open project in that section).
  const scores = scoreProjects(t, projects, todos, noteStamps, timelineItems, events);
  const autoTop = topPerSection(KINDS, [...activeProjects, ...projects.filter((p) => !activeProjects.includes(p) && !activeProjects.some((a) => a.kind === p.kind))], scores);
  // A section can be pinned to a project of jG's choice from the poster's picker.
  const featured = settings.featured_projects && typeof settings.featured_projects === "object" ? (settings.featured_projects as Record<string, string>) : {};
  const topProjects = KINDS.flatMap((kind): { kind: Kind; project: (typeof projects)[number]; activity: NonNullable<ReturnType<typeof scores.get>>; pinned: boolean; auto: (typeof projects)[number] | null }[] => {
    const auto = autoTop.find((x) => x.kind === kind);
    const pin = projects.find((p) => p.id === featured[kind] && p.kind === kind);
    if (pin) return [{ kind, project: pin, activity: scores.get(pin.id)!, pinned: true, auto: auto?.project ?? null }];
    return auto ? [{ kind, project: auto.project, activity: auto.activity, pinned: false, auto: auto.project }] : [];
  });
  // Industry events: the ones kept by hand (festival deadlines) plus anything read from event feeds.
  const known = new Set(manualEvents.map((e) => `${e.title.toLowerCase()}|${e.date}`));
  const pulled = [...new Map(feedResults.flatMap((r) => r.events).map((e) => [`${e.title.toLowerCase()}|${e.date}`, e])).values()]
    .filter((e) => !known.has(`${e.title.toLowerCase()}|${e.date}`));
  const dated = [
    ...manualEvents.filter((e) => e.date && (e.end_date ?? e.date) >= t).map((e) => ({ ...e, date: e.date!, row: e as IndustryEvent | null })),
    ...pulled.filter((e) => (e.end_date ?? e.date) >= t).map((e) => ({ id: `${e.org}-${e.title}-${e.date}`, title: e.title, org: e.org, kind: "event" as const, date: e.date, end_date: e.end_date, url: e.url, notes: null, row: null as IndustryEvent | null })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const undated = manualEvents.filter((e) => !e.date);
  const feedOrgs = [...new Set(feedResults.map((r) => r.feed.org))];
  const quietOrgs = feedOrgs.filter((org) => !pulled.some((e) => e.org === org));
  const feeds = Array.isArray(settings.feeds) && settings.feeds.length ? (settings.feeds as string[]) : DEFAULT_FEEDS;
  const sources = readSources(settings.inspiration_sources);
  // Images already shown today are left out, so a reload or Shuffle always brings new ones.
  const seenToday = settings.inspiration_seen as { date?: string; ids?: string[] } | undefined;
  const shown = new Set(seenToday?.date === t ? seenToday.ids ?? [] : []);
  const imageId = (url: string) => createHash("sha1").update(url).digest("hex").slice(0, 12);
  let startedOver = false;
  const [news, firstDraw] = await Promise.all([getNews(feeds, 4), getInspiration(sources, { skip: (url) => shown.has(imageId(url)) })]);
  let draw = firstDraw;
  // Once nearly everything has been shown, start the day's rotation again.
  if (shown.size && draw.items.length < 6) {
    shown.clear();
    startedOver = true;
    draw = await getInspiration(sources);
  }
  const { items: inspiration, status: sourceStatus } = draw;
  // Keep a record of what each source returned (at most every ten minutes), so problems can be diagnosed.
  const lastStatus = settings.inspiration_status as { at?: string } | undefined;
  if (hasServiceKey() && (!lastStatus?.at || Date.now() - +new Date(lastStatus.at) > 600_000)) {
    after(() => setSetting("inspiration_status", { at: new Date().toISOString(), sources: sourceStatus }).catch(() => {}));
    after(() => setSetting("industry_feed_status", { at: new Date().toISOString(), feeds: feedResults.map((r) => ({ url: r.feed.url, count: r.events.length, error: r.error })) }).catch(() => {}));
  }
  const silent = sourceStatus.filter((x) => !x.count);

  const open = todos.filter((x) => !x.done);
  const urgent = open.filter((x) => x.urgent);
  const dueToday = open.filter((x) => x.due_date && x.due_date <= t);
  const top = [...open].sort((a, b) => Number(b.urgent) - Number(a.urgent) || (a.due_date ?? "9").localeCompare(b.due_date ?? "9")).slice(0, 60);
  const now = nowTime(tz); // "HH:MM" in the viewer's time zone
  // Still relevant: anything today that hasn't finished yet, and everything after today.
  const upcoming = events.filter((e) => {
    const last = e.end_date ?? e.date;
    if (last !== t) return last > t;
    return !e.start_time || (e.end_time ?? e.start_time).slice(0, 5) > now;
  });
  // "Next up": the next two meetings (timed events) that haven't started yet, from every linked calendar.
  const nextTwo = events
    .filter((e) => !!e.start_time && (e.date > t || (e.date === t && e.start_time.slice(0, 5) > now)))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.start_time ?? "").localeCompare(b.start_time ?? ""))
    .slice(0, 2);
  // Keep other linked calendars (iCal links in Settings) fresh, after the page has been sent.
  if (hasServiceKey() && icsStale(settings.ics_status)) after(() => syncIcs(tz).then(() => {}).catch(() => {}));
  const busy = new Set([...events.map((e) => e.date), ...open.map((x) => x.due_date).filter(Boolean)]);
  const openLeads = leads.filter((l) => !["won", "lost"].includes(l.status));
  const hour = Number(now.slice(0, 2));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  // A different mix on every load: up to four of your pins plus images from the sources, in random order.
  const freshPins = pins.filter((p) => !shown.has(imageId(p.image_url)));
  const pool = [
    ...shuffle(freshPins).slice(0, 4).map((p) => ({ image: p.image_url, title: p.caption ?? "", credit: "Pinned", url: p.source_url, pin: p })),
    ...inspiration.map((i) => ({ ...i, pin: null as Pin | null })),
  ];
  // The grid is built from blocks of five (one large image and four small), so show a whole number of blocks: no empty corner.
  const images = shuffle(pool.slice(0, pool.length >= 5 ? Math.min(15, Math.floor(pool.length / 5) * 5) : pool.length));
  // Remember what this load showed so the next load doesn't repeat it. Saved after the page has been sent, so it never holds the page up.
  if (hasServiceKey() && images.length) {
    const ids = [...new Set([...shown, ...images.map((i) => imageId(i.image))])].slice(-4000);
    after(() => setSetting("inspiration_seen", { date: t, ids }).catch(() => {}));
  }

  return (
    <>
      <PageHead section="dashboard" title={greeting} eyebrow={fmtDate(t, "long")}>
        <div className="hero-strip">
          <HeroClock />
          <HeroWeather approx={approx} />
          <Link href="/schedule" className="hs hs-next">
            <div className="hs-label">Next up</div>
            {nextTwo.length ? nextTwo.map((e) => (
              <div key={e.id} className="hs-meet">
                <b>{e.title}</b>
                <span>{relDay(e.date, t)} · {eventWhen(e)}</span>
              </div>
            )) : <div className="hs-sub">Nothing on the schedule.</div>}
          </Link>
        </div>
      </PageHead>

      <WidgetGrid saved={savedLayout} items={[
        { id: "calendar", href: "/schedule", label: "Calendar", span: "s4", node: (
        <Card title={fmtDate(ym, "month")} more="/schedule">
          <div className="minical" role="img" aria-label={`Calendar for ${fmtDate(ym, "month")}; ${upcoming.length} upcoming events`}>
            {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <div key={i} className="dow">{d}</div>)}
            {grid.flat().map((d) => (
              <div key={d} className={`d${d.slice(0, 7) !== ym ? " out" : ""}${d === t ? " today" : ""}${busy.has(d) ? " has" : ""}`}>{Number(d.slice(8))}</div>
            ))}
          </div>
        </Card>
        ) },

        { id: "todos", href: "/todos", label: "To-dos", span: "s4", node: (
        <Card tone="sun" title="To-dos" more="/todos">
          <div className="row" style={{ gap: 18 }}>
            <div><div className="big">{open.length}</div><div className="small">open</div></div>
            <div><div className="mid">{urgent.length}</div><div className="small">urgent</div></div>
            <div><div className="mid">{dueToday.length}</div><div className="small">due or overdue</div></div>
          </div>
          {/* Three to-dos are visible; the rest scroll inside the card. */}
          <ScrollList show={3} label="Open to-dos">
            {top.map((x) => <TodoItem key={x.id} todo={x} projects={projects} today={t} />)}
          </ScrollList>
          {!top.length ? <p className="small">Nothing open. Add one on the To-dos page.</p> : null}
          {top.length > 3 ? <p className="tiny" style={{ marginTop: -6 }}>Scroll for {top.length - 3} more</p> : null}
        </Card>
        ) },

        { id: "projects", label: "Projects", span: "s8", node: (
        <Card title={`Active projects · ${activeProjects.filter((p) => timelineItems.some((i) => i.project_id === p.id)).length}`}>
          {/* Branded work not yet delivered, every documentary, and narrative projects in development or being written. */}
          <PortfolioGantt projects={activeProjects} items={timelineItems} today={t} />
          <div className="legend">
            <span><i style={{ background: "var(--branded)" }} />Branded</span>
            <span><i style={{ background: "var(--leaf)" }} />Documentary</span>
            <span><i style={{ background: "var(--dusk)" }} />Narrative</span>
            <span><i style={{ background: "var(--arch)" }} />Architecture</span>
            <span><i style={{ background: "#8b5fc7" }} />Ventures</span>
            <span><i style={{ background: "var(--dusk)", transform: "rotate(45deg) scale(.8)" }} />Milestone</span>
            <span className="muted">Each bar spans the project’s own timeline. Click one to open the project.</span>
          </div>
        </Card>
        ) },

        { id: "mostactive", label: "Most active", span: "s12", node: (
        <Card title="Most active">
          <div className="posters">
            {topProjects.map(({ kind, project: p, activity: a, pinned, auto }) => (
              <div className="poster-wrap" key={kind}>
              <Link className="poster" href={`/projects/${p.id}`} tabIndex={-1} aria-hidden>
                <span className={`poster-art k-${kind}`} style={p.image_url ? { backgroundImage: `url("${p.image_url}")` } : undefined}>
                  {p.image_url ? null : <b>{p.title.slice(0, 1)}</b>}
                  <span className="poster-kind">{KIND_LABEL[kind as Kind]}{pinned ? " · Pinned" : ""}</span>
                </span>
              </Link>
              <Link className="rowtitle poster-title" href={`/projects/${p.id}`}>{p.title}</Link>
              <div className="poster-foot">
                <span className="meta">
                  {stageLabel(p.kind, p.stage)}{a.openTodos ? ` · ${a.openTodos} open to-do${a.openTodos === 1 ? "" : "s"}` : ""}
                  {a.next ? <><br />Next: {a.next.title}, {relDay(a.next.date, t)}</> : null}
                </span>
                <form action={setFeaturedProject} className="poster-pick" title="Choose the project featured here">
                  <input type="hidden" name="kind" value={kind} />
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
                  <AutoSelect name="project_id" defaultValue={pinned ? p.id : ""} aria-label={`Choose the project featured for ${KIND_LABEL[kind as Kind]}`}>
                    <option value="">{pinned ? "Automatic" : "Automatic (most active)"}{auto && pinned ? `: ${auto.title}` : ""}</option>
                    {projects.filter((x) => x.kind === kind).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
                  </AutoSelect>
                </form>
              </div>
              </div>
            ))}
          </div>
          {!topProjects.length ? <p className="small">No open projects yet.</p> : null}
        </Card>
        ) },

        { id: "bizdev", href: "/bizdev", label: "New Biz", span: "s4", node: (
        <Card tone="pearl" title="New Biz" more="/bizdev">
          <div className="row" style={{ gap: 18 }}>
            <div><div className="big">{openLeads.length}</div><div className="small muted">open leads</div></div>
            <div><div className="mid">{money(openLeads.reduce((s, l) => s + Number(l.est_value ?? 0), 0), { compact: true })}</div><div className="small muted">estimated value</div></div>
          </div>
          <div className="list">
            {openLeads.filter((l) => l.next_step).slice(0, 3).map((l) => (
              <div className="item" key={l.id}><div className="grow"><div className="rowtitle">{l.next_step}</div><div className="meta">{l.name}{l.company ? `, ${l.company}` : ""}{l.next_on ? ` · ${relDay(l.next_on, t)}` : ""}</div></div></div>
            ))}
          </div>
        </Card>
        ) },

        { id: "video", label: "Video analytics", span: "s4", node: (
        <Card tone="pearl" title="Video analytics" actions={<a className="chip sun" href={REVIEW_PORTAL_URL} target="_blank" rel="noreferrer">Open Review Portal ↗</a>}>
          {!va.ok ? <Empty>{va.reason ?? "No data yet."}</Empty> : (
            <>
              <div className="row" style={{ gap: 18, alignItems: "flex-end" }}>
                <div><div className="big">{va.views}</div><div className="small muted">views, last 30 days</div></div>
                <div style={{ flex: 1, minWidth: 80 }}><Spark values={va.daily} color="var(--teal)" /></div>
              </div>
              <div className="tiles">
                <div className="tile"><span className="tile-label">Plays</span><span className="tile-value">{va.plays}</span></div>
                <div className="tile"><span className="tile-label">Downloads</span><span className="tile-value">{va.downloads}</span></div>
                <div className="tile"><span className="tile-label">Open notes</span><span className="tile-value">{va.openNotes}</span></div>
                <div className="tile"><span className="tile-label">Note requests</span><span className="tile-value">{va.pending}</span><span className="tile-note">waiting on you</span></div>
              </div>
              <div className="list">
                {va.rows.length ? va.rows.map((r) => (
                  <a className="item" key={r.id} href={REVIEW_PORTAL_URL} target="_blank" rel="noreferrer">
                    <div className="grow"><div className="rowtitle">{r.title}{r.label ? ` · ${r.label}` : ""}</div>
                      <div className="meta">{[r.project, r.kind === "presentation" ? "Presentation" : "Review"].filter(Boolean).join(" · ")}{r.pending ? " · wants to leave notes" : ""}</div></div>
                    <div className="meta">{r.views} views · {r.plays} plays{r.openNotes ? ` · ${r.openNotes} open` : ""}</div>
                  </a>
                )) : <div className="small muted">{va.videos ? "No views yet. Counts start with the next visit to a review or presentation link." : "No videos in the Review Portal yet."}</div>}
              </div>
            </>
          )}
        </Card>
        ) },

        { id: "finance", href: "/finance", label: "Finance", span: "s4", node: (
        <Card tone="teal" title="Finance" more="/finance">
          <div>
            <div className="big">{months(fin.monthsBooked)}<small>months of runway</small></div>
            <div className="small muted" style={{ marginTop: 8 }}>
              {fin.known ? `Cash, receivables and booked work against ${money(fin.burn.total)} a month.` : "Add your cash position and monthly overhead in Finance to see runway."}
            </div>
          </div>
          <div className="tiles">
            <div className="tile"><span className="tile-label">Overhead</span><span className="tile-value">{money(fin.burn.total, { compact: true })}</span><span className="tile-note">a month</span></div>
            <div className="tile"><span className="tile-label">Cash</span><span className="tile-value">{money(fin.cash, { compact: true })}</span></div>
            <div className="tile"><span className="tile-label">Booked</span><span className="tile-value">{money(fin.booked, { compact: true })}</span></div>
            <div className="tile"><span className="tile-label">Pitched</span><span className="tile-value">{money(fin.pitched, { compact: true })}</span><span className="tile-note">weighted by odds</span></div>
          </div>
        </Card>
        ) },

        { id: "news", label: "Industry news + events", span: "s4", node: (
        <div className="stack-cards">
        <Card className="news" title="Industry news">
          <div className="list">
            {news.map((a) => (
              <a className="item" key={a.url} href={a.url} target="_blank" rel="noreferrer">
                <div className="grow"><div className="rowtitle">{a.title}</div><div className="meta">{a.source}{a.date ? ` · ${ago(a.date)}` : ""}</div></div>
              </a>
            ))}
            {!news.length ? <Empty>Headlines couldn’t be loaded just now. They refresh every half hour.</Empty> : null}
          </div>
        </Card>
        <Card title="Industry events" actions={
          <Modal label="+ Add" title="New industry event or deadline" className="btn sm">
            <RowForm table="industry_events" submit="Add"><IndustryFields /></RowForm>
          </Modal>
        }>
          <ScrollList show={4} label="Industry events and deadlines">
            {dated.map((e) => (
              <div className="item" key={e.id}>
                <div className="grow">
                  {e.row ? (
                    <Modal label={<span className="rowtitle">{e.title}</span>} title="Edit industry event" className="rowbtn" ariaLabel={`Edit ${e.title}`}>
                      <RowForm table="industry_events" id={e.row.id} what="this entry"><IndustryFields event={e.row} /></RowForm>
                    </Modal>
                  ) : <div className="rowtitle">{e.title}</div>}
                  <div className="meta">
                    <span className={`chip${e.kind === "deadline" ? " urgent" : " sky"}`}>{e.kind === "deadline" ? "Deadline" : "Event"}</span>
                    <span className="chip">{relDay(e.date, t)}{e.end_date && e.end_date !== e.date ? ` – ${fmtDate(e.end_date)}` : ""}</span>
                    {e.org ? <span>{e.org}</span> : null}
                    {e.url ? <a href={e.url} target="_blank" rel="noreferrer">Details ↗</a> : null}
                  </div>
                </div>
              </div>
            ))}
            {undated.map((e) => (
              <div className="item" key={e.id}>
                <div className="grow">
                  <Modal label={<span className="rowtitle">{e.title}</span>} title="Edit industry event" className="rowbtn" ariaLabel={`Edit ${e.title}`}>
                    <RowForm table="industry_events" id={e.id} what="this entry"><IndustryFields event={e} /></RowForm>
                  </Modal>
                  <div className="meta">
                    <span className="chip outline">Date to confirm</span>
                    {e.notes ? <span>{e.notes}</span> : null}
                    {e.url ? <a href={e.url} target="_blank" rel="noreferrer">Check site ↗</a> : null}
                  </div>
                </div>
              </div>
            ))}
          </ScrollList>
          {!dated.length && !undated.length ? <p className="small muted">Nothing listed. Add a deadline or event with “+ Add”.</p> : null}
          {quietOrgs.length ? (
            <p className="tiny muted">
              No upcoming events could be read from {quietOrgs.join(", ")}.{" "}
              {feedResults.filter((r) => quietOrgs.includes(r.feed.org)).slice(0, 1).map((r) => <a key={r.feed.url} href={r.feed.url} target="_blank" rel="noreferrer">Open their events page ↗</a>)}
            </p>
          ) : null}
        </Card>
        </div>
        ) },

        { id: "inspiration", label: "Visual inspiration", span: "s8", node: (
        <Card tone="dark" title="Visual inspiration" actions={
          <Modal label="+ Pin image" title="Pin an image" className="btn sm">
            <RowForm table="pins" submit="Pin">
              <ImageField name="image_url" label="Image" folder="pins" />
              <F label="Caption" name="caption" placeholder="Film, artist, where it's from" />
              <F label="Link (optional)" name="source_url" type="url" placeholder="https://…" />
            </RowForm>
          </Modal>
        }>
          {images.length ? (
            <div className="mosaic">
              {images.map((i, n) => i.pin ? (
                <Modal key={i.pin.id} className="tileimg rowbtn" title="Pinned image" ariaLabel={`Pinned image: ${i.title || "untitled"}`} label={
                  // eslint-disable-next-line @next/next/no-img-element
                  <><img src={i.image} alt={i.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} /><span className="cap">{i.title || "Pinned"}</span></>
                }>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={i.image} alt={i.title} />
                  <RowForm table="pins" id={i.pin.id} what="this pin">
                    <F label="Caption" name="caption" defaultValue={i.pin.caption} />
                    <F label="Link" name="source_url" type="url" defaultValue={i.pin.source_url} />
                  </RowForm>
                </Modal>
              ) : (
                <a key={n} href={i.url ?? i.image} target="_blank" rel="noreferrer" style={{ backgroundImage: `url("${i.image}")` }} aria-label={`${i.title} — ${i.credit}`}>
                  <span className="cap"><strong>{i.title}</strong><br />{i.credit}</span>
                </a>
              ))}
            </div>
          ) : <p className="small muted">None of the image sources returned anything just now. Check them in Settings, or pin your own with “+ Pin image”.</p>}
          <div className="row between" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
            <p className="tiny muted grow">
              Now showing: {[...new Set(inspiration.map((i) => i.credit.split(" · ").pop()))].slice(0, 6).join(", ") || "your pins"}.{startedOver ? " Everything has been shown once today, so the rotation started over." : ""}{silent.length ? ` ${silent.length} of ${sourceStatus.length} sources returned nothing (see Settings).` : ""} <Link href="/settings#inspiration">Choose sources</Link> · <a href="https://shotdeck.com/shots" target="_blank" rel="noreferrer">Open ShotDeck ↗</a>
            </p>
            <ShuffleButton />
          </div>
        </Card>
        ) },
      ]} />
    </>
  );
}
