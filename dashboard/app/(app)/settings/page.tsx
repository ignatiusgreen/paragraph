import { AppearanceForm, PageHead } from "@/components/ui";
import { FoldCard } from "@/components/FoldCard";
import { loadPrivacy } from "@/lib/privacy";
import { Modal, SourcesField, Submit, TokenForm } from "@/components/client";
import { fetchSource, readSources } from "@/lib/inspiration";
import { addBudgetLogin, disconnect, removeBudgetLogin, revokeAgentToken, saveSettings, syncCalendarNow } from "@/app/(app)/actions";
import { readIcsCalendars, type IcsStatus } from "@/lib/ics";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings, getTz, rows } from "@/lib/data";
import { GLOBAL_SECTION, type Section } from "@/lib/types";
import { appUrl, hasServiceKey } from "@/lib/integrations";
import { getGoogle, googleConfigured } from "@/lib/google";
import { getQbo, qboConfigured } from "@/lib/qbo";
import { instagramConfigured, linkedinConfigured, websiteConfigured } from "@/lib/metrics";
import { DEFAULT_FEEDS } from "@/lib/feeds";
import { dropboxConfigured } from "@/lib/instagram";
import { igDisconnect, igSaveConnection } from "@/app/(app)/ig-actions";
import type { QboSnapshot } from "@/lib/qbo";

const PAGES = [
  ["dashboard", "Dashboard"], ["todos", "To-dos"], ["schedule", "Schedule"], ["clients", "Branded"], ["documentary", "Documentary"],
  ["narrative", "Narrative"], ["architecture", "Architecture"], ["ventures", "Ventures"], ["bizdev", "New Biz"], ["ops", "Ops"], ["finance", "Finance"], ["gear", "Gear"], ["notebook", "Notebook"], ["settings", "Settings"],
];
const Status = ({ ok, children }: { ok: boolean; children: React.ReactNode }) => <span className={`chip${ok ? " leaf" : ""}`}>{ok ? "✓ " : ""}{children}</span>;

export default async function Settings() {
  await loadPrivacy();
  // Reading the QuickBooks connection decrypts its tokens; if that fails (missing or wrong key), show why here.
  const qboRead = getQbo().then((auth) => ({ auth, error: null as string | null })).catch((e: Error) => ({ auth: null, error: e.message }));
  const [settings, google, { auth: qbo, error: qboError }, tz] = await Promise.all([getSettings(), getGoogle(), qboRead, getTz()]);
  const budgetLogins = hasServiceKey() ? ((await adminDb().from("members").select("email,name").eq("role", "budget").order("email")).data ?? []) as { email: string; name: string | null }[] : [];
  const tokens = hasServiceKey() ? (await adminDb().from("agent_tokens").select("id,name,last_used_at,created_at").order("created_at")).data ?? [] : [];
  const feeds = Array.isArray(settings.feeds) && settings.feeds.length ? (settings.feeds as string[]) : DEFAULT_FEEDS;
  const snap = settings.qbo_snapshot as QboSnapshot | undefined;
  const sources = readSources(settings.inspiration_sources);
  const checks = await Promise.all(sources.map(fetchSource));
  const looks = new Map((await rows<Section>("sections", "key")).map((r) => [r.key, r]));
  const url = appUrl();
  return (
    <>
      <PageHead section="settings" title="Settings" />
      {!hasServiceKey() ? <div className="notice warn">SUPABASE_SERVICE_ROLE_KEY isn’t set in Vercel yet, so connections and AI access can’t be saved. See SETUP.md.</div> : null}

      <div className="grid">
        <FoldCard className="s12" title="Google Calendar + Docs" status={<Status ok={!!google}>{google ? "Connected" : "Not connected"}</Status>}>
          <p className="small muted">To-dos and schedule sync with the Google Calendar of the account you connect, and the notebook is written to a Google Doc.</p>
          {google ? (
            <div className="row between">
              <span>{google.email ?? "Google account"}{google.last_pull ? <span className="muted small"> · last synced {new Date(google.last_pull).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span> : null}</span>
              <form action={disconnect}><input type="hidden" name="provider" value="google" /><Submit className="btn ghost sm">Disconnect</Submit></form>
            </div>
          ) : googleConfigured() ? <div><a className="btn" href="/api/google/connect">Connect Google</a></div>
            : <p className="small">Add <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in Vercel first (SETUP.md, step 3).</p>}
        </FoldCard>

        {(() => {
          const cals = readIcsCalendars(settings.ics_calendars);
          const st = settings.ics_status as IcsStatus | undefined;
          return (
            <FoldCard className="s12" title="Other calendars" status={<Status ok={!!cals.length && !st?.results.some((r) => r.error)}>{cals.length ? `${cals.length} linked` : "None"}</Status>}>
              <p className="small muted">Meetings from another account (like your cm.studio calendar) show on the dashboard and schedule. Paste the calendar&rsquo;s private iCal link, one per line, as <code>Label | link</code>. In Google Calendar it&rsquo;s Settings → the calendar → Integrate calendar → <em>Secret address in iCal format</em>. In Outlook it&rsquo;s Settings → Calendar → Shared calendars → Publish a calendar → ICS link. These events are read only and aren&rsquo;t copied to your Google Calendar.</p>
              <form action={saveSettings} className="stack">
                <div className="field">
                  <label htmlFor="ics-cals">Calendar links</label>
                  <textarea id="ics-cals" name="set:ics_calendars" rows={3} placeholder="cm.studio | https://calendar.google.com/calendar/ical/…/basic.ics" defaultValue={cals.map((c) => (c.label ? `${c.label} | ${c.url}` : c.url)).join("\n")} />
                </div>
                <div className="form-foot">
                  <span className="small muted">{st ? `Last read ${new Date(st.at).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}: ${st.results.map((r) => (r.error ? `${r.label}: ${r.error}` : `${r.label} ${r.count} events`)).join(" · ")}` : cals.length ? "Not read yet" : ""}</span>
                  <span className="row">{cals.length ? <Submit className="btn ghost" formAction={syncCalendarNow} formNoValidate>Sync now</Submit> : null}<Submit>Save</Submit></span>
                </div>
              </form>
            </FoldCard>
          );
        })()}

        <FoldCard className="s12" title="QuickBooks" status={<Status ok={!!qbo}>{qbo ? "Connected" : qboError ? "Needs attention" : "Not connected"}</Status>}>
          <p className="small muted">Pulls the client list, bank balances, open invoices and monthly profit &amp; loss. Read-only: nothing is written to QuickBooks.</p>
          {qboError ? (
            <>
              <div className="notice warn" role="alert">{qboError}</div>
              <div className="row between">
                <span className="small muted">A QuickBooks connection is stored but can’t be used.</span>
                <form action={disconnect}><input type="hidden" name="provider" value="qbo" /><Submit className="btn ghost sm">Disconnect</Submit></form>
              </div>
            </>
          ) : qbo ? (
            <div className="row between">
              <span className="small muted">{snap ? `Last synced ${new Date(snap.synced_at).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : "Not synced yet"}</span>
              <form action={disconnect}><input type="hidden" name="provider" value="qbo" /><Submit className="btn ghost sm">Disconnect</Submit></form>
            </div>
          ) : qboConfigured() ? <div><a className="btn" href="/api/qbo/connect">Connect QuickBooks</a></div>
            : <p className="small">Add <code>QBO_CLIENT_ID</code> and <code>QBO_CLIENT_SECRET</code> in Vercel first (SETUP.md, step 4).</p>}
        </FoldCard>

        <FoldCard className="s12" tone="dark" title="AI access (INSTINCT AI)">
          <p className="small muted">Give an AI assistant a token and it can do what you can do here: to-dos, schedule, projects, notebook, New Biz, finance, gear and settings. Anything it adds to the schedule or with a deadline also goes to Google Calendar. It has to confirm before deleting anything, and it can’t create tokens or change your Google or QuickBooks connections. Revoke a token to cut off access.</p>
          <div className="grid">
            <div className="s6 stack">
              <div className="eyebrow">Connect as an MCP server</div>
              <pre>{`URL:    ${url}/api/mcp\nHeader: Authorization: Bearer <token>`}</pre>
              <div className="eyebrow">Or plain REST</div>
              <pre>{`GET  ${url}/api/agent            (lists the tools)\nPOST ${url}/api/agent/add_todo\n     {"title": "Send treatment", "due_date": "2026-11-20", "urgent": true}`}</pre>
            </div>
            <div className="s6 stack">
              <TokenForm />
              {tokens.length ? (
                <table>
                  <thead><tr><th>Token</th><th>Last used</th><th /></tr></thead>
                  <tbody>
                    {tokens.map((t) => (
                      <tr key={t.id}>
                        <td>{t.name}</td>
                        <td className="muted">{t.last_used_at ? new Date(t.last_used_at).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Never"}</td>
                        <td className="num"><form action={revokeAgentToken}><input type="hidden" name="id" value={t.id} /><Submit className="btn ghost sm">Revoke</Submit></form></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="small muted">No tokens yet.</p>}
            </div>
          </div>
        </FoldCard>

        <FoldCard className="s12" id="budget-logins" title="Budget-only logins" status={<Status ok={budgetLogins.length > 0}>{budgetLogins.length ? `${budgetLogins.length} ${budgetLogins.length === 1 ? "person" : "people"}` : "None"}</Status>}>
          <p className="small muted">People here can sign in at prodbudget.paragraphfilms.com and see only the budgets you share with them (use Share on a budget), and nothing else on the dashboard. They sign in with a code emailed to them, so there&rsquo;s no password to share.</p>
          {budgetLogins.length ? (
            <div className="stack">
              {budgetLogins.map((m) => (
                <div key={m.email} className="row between">
                  <span>{m.name ? <>{m.name} <span className="muted small">{m.email}</span></> : m.email}</span>
                  <form action={removeBudgetLogin}><input type="hidden" name="email" value={m.email} /><Submit className="btn ghost sm">Remove</Submit></form>
                </div>
              ))}
            </div>
          ) : null}
          <form action={addBudgetLogin} className="row" style={{ flexWrap: "wrap", gap: 8 }}>
            <input name="name" placeholder="Name" aria-label="Name" style={{ flex: "1 1 140px" }} />
            <input name="email" type="email" required placeholder="Email" aria-label="Email" style={{ flex: "2 1 220px" }} />
            <Submit className="btn">Add</Submit>
          </form>
        </FoldCard>

        <FoldCard className="s12" id="appearance" title="Appearance">
          <div className="grid">
            <div className="s5 stack">
              <div className="eyebrow">Background for all pages</div>
              <AppearanceForm section={GLOBAL_SECTION} current={looks.get(GLOBAL_SECTION) ?? null} />
            </div>
            <div className="s7 stack">
              <div className="eyebrow">Page by page</div>
              <table>
                <thead><tr><th>Page</th><th>Header image</th><th>Background</th><th /></tr></thead>
                <tbody>
                  {PAGES.map(([key, label]) => {
                    const r = looks.get(key) ?? null;
                    return (
                      <tr key={key}>
                        <td>{label}</td>
                        <td className="muted">{r?.header_url ? "Set" : "None"}</td>
                        <td className="muted">{r?.background_url ? "Own image" : r?.background_color ? `Own color ${r.background_color}` : "Shared"}</td>
                        <td className="num">
                          <Modal label="Edit" title={`${label} — appearance`} className="btn ghost sm" ariaLabel={`Edit appearance of ${label}`}>
                            <AppearanceForm section={key} current={r} />
                          </Modal>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </FoldCard>

        <FoldCard className="s12" title="Dashboard">
          <form action={saveSettings} className="stack">
            <div className="field">
              <label htmlFor="tz">Time zone for the AI assistant and daily sync</label>
              <input id="tz" name="set:timezone" defaultValue={(settings.timezone as string) ?? tz} placeholder="America/Los_Angeles" />
              <span className="tiny muted">In the browser the dashboard follows your device’s time zone ({tz}).</span>
            </div>
            <div className="field">
              <label htmlFor="feeds">Industry news feeds (RSS, one per line)</label>
              <textarea id="feeds" name="set:feeds" rows={6} defaultValue={feeds.join("\n")} />
            </div>
            <div className="form-foot"><span /><Submit>Save</Submit></div>
          </form>
        </FoldCard>

        <FoldCard className="s12" id="inspiration" title="Visual inspiration sources">
          <p className="small muted">The dashboard panel mixes images from these places. Add any museum or gallery page that shows exhibition images, or an RSS feed. “Favor” sources fill about three times as much of the panel as “Occasionally” ones. Images refresh every six hours.</p>
          <form action={saveSettings} className="stack">
            <SourcesField key={JSON.stringify(sources)} name="set:inspiration_sources" defaultValue={sources} />
            <div className="form-foot">
              <label className="check"><input type="checkbox" name="reset_sources" />Go back to the built-in list</label>
              <Submit>Save sources</Submit>
            </div>
          </form>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Source</th><th>Right now</th><th>Example</th></tr></thead>
              <tbody>
                {checks.map((c) => (
                  <tr key={c.source.url}>
                    <td>{c.source.label}<div className="tiny muted" style={{ overflowWrap: "anywhere" }}>{c.source.url}</div></td>
                    <td>{c.items.length ? <Status ok>{c.items.length} image{c.items.length === 1 ? "" : "s"}</Status> : <span className="chip urgent">{c.error ? `Failed: ${c.error}` : "No images found"}</span>}</td>
                    <td className="muted small">{c.items[0]?.title ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="tiny muted">A source that finds no images usually builds its page in the browser or blocks automated visits; try a different page on the same site, or its RSS feed. ShotDeck needs a signed-in subscription and has no public feed, so it can’t be pulled in automatically; save stills from it and add them with “+ Pin image” on the dashboard.</p>
        </FoldCard>

        {(() => {
          const ig = settings.instagram_auth as { username?: string } | undefined;
          const dbx = settings.dropbox_auth as { account?: string } | undefined;
          const folder = typeof settings.ig_dropbox_folder === "string" ? settings.ig_dropbox_folder : "";
          const dst = settings.ig_dropbox_status as { at: string; found: number; added: number } | undefined;
          return (
            <FoldCard className="s12" id="instagram" title="Instagram posting" status={<><Status ok={!!ig?.username}>{ig?.username ? `@${ig.username}` : "Instagram not connected"}</Status><Status ok={!!dbx}>{dbx ? "Dropbox connected" : "Dropbox not connected"}</Status></>}>
              <p className="small muted">New Biz posts stories and feed posts to Instagram on your cadence. The account has to be a professional (business or creator) account. Images from a Dropbox folder show up on deck for you to approve.</p>
              <form action={igSaveConnection} className="stack">
                <div className="fgrid">
                  <div className="field">
                    <label htmlFor="ig-token">Instagram access token{ig?.username ? " (paste a new one to replace it)" : ""}</label>
                    <input id="ig-token" name="ig_token" type="password" autoComplete="off" placeholder={ig?.username ? "••••••••" : "IG…"} />
                  </div>
                  <div className="field">
                    <label htmlFor="ig-folder">Dropbox folder</label>
                    <input id="ig-folder" name="dropbox_folder" defaultValue={folder} placeholder="/Paragraph/Instagram" />
                  </div>
                </div>
                <div className="form-foot">
                  <span className="small muted">{dst ? `Dropbox checked ${new Date(dst.at).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}: ${dst.found} images in the folder, ${dst.added} new` : ""}</span>
                  <Submit>Save</Submit>
                </div>
              </form>
              <div className="row" style={{ gap: 10, marginTop: 10, flexWrap: "wrap" }}>
                {dbx ? <form action={igDisconnect}><input type="hidden" name="provider" value="dropbox" /><Submit className="btn ghost sm">Disconnect Dropbox</Submit></form>
                  : dropboxConfigured() ? <a className="btn sm" href="/api/dropbox/connect">Connect Dropbox</a>
                  : <span className="small">Add <code>DROPBOX_APP_KEY</code> and <code>DROPBOX_APP_SECRET</code> in Vercel to connect Dropbox.</span>}
                {ig?.username ? <form action={igDisconnect}><input type="hidden" name="provider" value="instagram" /><Submit className="btn ghost sm">Disconnect Instagram</Submit></form> : null}
              </div>
            </FoldCard>
          );
        })()}

        <FoldCard className="s12" title="Analytics + images">
          <div className="list">
            <div className="item"><div className="grow"><div className="rowtitle">Website</div><div className="meta">paragraphfilms.com visitors and page views from Vercel Web Analytics, daily</div></div><Status ok={websiteConfigured()}>{websiteConfigured() ? "Key set" : "Needs VERCEL_ANALYTICS_TOKEN + VERCEL_SITE_PROJECT_ID (+ VERCEL_TEAM_ID for a team)"}</Status></div>
            <div className="item"><div className="grow"><div className="rowtitle">LinkedIn</div><div className="meta">Company page followers and post impressions, daily</div></div><Status ok={linkedinConfigured()}>{linkedinConfigured() ? "Key set" : "Needs LINKEDIN_ACCESS_TOKEN + LINKEDIN_ORG_ID"}</Status></div>
            <div className="item"><div className="grow"><div className="rowtitle">Instagram</div><div className="meta">Followers and reach, daily</div></div><Status ok={instagramConfigured()}>{instagramConfigured() ? "Key set" : "Needs INSTAGRAM_ACCESS_TOKEN + INSTAGRAM_USER_ID"}</Status></div>
            <div className="item"><div className="grow"><div className="rowtitle">Film stills</div><div className="meta">Trending films on the inspiration panel (TMDB)</div></div><Status ok={!!process.env.TMDB_API_KEY}>{process.env.TMDB_API_KEY ? "Key set" : "Needs TMDB_API_KEY"}</Status></div>
            
          </div>
        </FoldCard>
      </div>
    </>
  );
}
