import Link from "next/link";
import { Card, Check, Empty, F, PageHead, RowForm, LeadToInvoice } from "@/components/ui";
import { loadPrivacy } from "@/lib/privacy";
import { Modal, Submit } from "@/components/client";
import { Spark } from "@/components/charts";
import { awardLeadNow, importContacts, moveLeadToInvoice, snapshotMetricsNow } from "@/app/(app)/actions";
import { getProjects, getSettings, getTodos, getTz, rows } from "@/lib/data";
import { driveFolderUrl, getGoogle } from "@/lib/google";
import { ProjectLinks } from "@/components/ProjectLinks";
import { WidgetGrid } from "@/components/WidgetGrid";
import { InstagramPanel, type IgPostRow } from "@/components/InstagramPanel";
import { readCadence } from "@/lib/ig-schedule";
import { dropboxConfigured } from "@/lib/instagram";
import { db } from "@/lib/supabase/server";
import { AwardFields } from "@/components/AwardFields";
import { anyMetricsConfigured, instagramConfigured, linkedinConfigured, websiteConfigured } from "@/lib/metrics";
import { LEAD_ODDS } from "@/lib/finance";
import { fmtDate, label, money, num, relDay, today } from "@/lib/format";
import { KIND_LABEL, KINDS, type Contact, type Gift, type Lead, type LinkItem, type Metric, type ProjectFile } from "@/lib/types";

const STATUSES = ["lead", "contacted", "meeting", "proposal", "won", "lost"].map((v) => ({ value: v, label: label(v) }));
const CHANNELS = [
  { value: "website", label: "Website", tone: "", metrics: ["visitors", "pageviews"] },
  { value: "linkedin", label: "LinkedIn", tone: "leaf", metrics: ["followers", "impressions"] },
  { value: "instagram", label: "Instagram", tone: "sun", metrics: ["followers", "reach"] },
];
const METRICS = ["visitors", "pageviews", "followers", "impressions", "reach"].map((v) => ({ value: v, label: label(v) }));
const GIFT_STATUS = ["idea", "ordered", "sent"].map((v) => ({ value: v, label: label(v) }));

function LeadFields({ lead }: { lead?: Lead }) {
  return (
    <div className="fgrid">
      <F label="Name" name="name" defaultValue={lead?.name} required /><F label="Company" name="company" defaultValue={lead?.company} />
      <F label="Email" name="email" type="email" defaultValue={lead?.email} /><F label="Where it came from" name="source" defaultValue={lead?.source} placeholder="Referral, festival, cold outreach…" />
      <F label="Category (where the project goes if awarded)" name="kind" options={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} blank="Not set" defaultValue={lead?.kind} />
      <F label="Status" name="status" options={STATUSES} defaultValue={lead?.status ?? "lead"} /><F label="Estimated value" name="est_value" type="number" defaultValue={lead?.est_value} />
      <F label="Next step (becomes a to-do)" name="next_step" defaultValue={lead?.next_step} /><F label="By" name="next_on" type="date" defaultValue={lead?.next_on} />
      <div className="full eyebrow" style={{ marginTop: 6 }}>Projection (counts in Finance’s cash flow when the odds are 70% or more)</div>
      <F label="Project would start" name="project_start" type="date" defaultValue={lead?.project_start} /><F label="Project would end" name="project_end" type="date" defaultValue={lead?.project_end} />
      <F label="Payment one, expected by (half up front)" name="paid_on" type="date" defaultValue={lead?.paid_on} /><F label="Payment two, expected by (half on delivery)" name="paid_on_2" type="date" defaultValue={lead?.paid_on_2} />
      <F label="Odds of landing, %" name="probability" type="number" min={0} max={100} defaultValue={lead?.probability} placeholder="70 or more counts in Finance" />
      <F label="Notes" name="notes" type="textarea" defaultValue={lead?.notes} full rows={3} />
    </div>
  );
}
function GiftFields({ gift, year }: { gift?: Gift; year: number }) {
  return (
    <div className="fgrid">
      <F label="Recipient" name="recipient" defaultValue={gift?.recipient} required /><F label="Company" name="company" defaultValue={gift?.company} />
      <F label="Gift" name="gift" defaultValue={gift?.gift} /><F label="Cost" name="cost" type="number" defaultValue={gift?.cost} />
      <F label="Status" name="status" options={GIFT_STATUS} defaultValue={gift?.status ?? "idea"} /><F label="Year" name="year" type="number" step="1" defaultValue={gift?.year ?? year} required />
      <F label="Shipping address" name="address" type="textarea" defaultValue={gift?.address} full rows={2} /><F label="Notes" name="notes" defaultValue={gift?.notes} full />
    </div>
  );
}

const IG_COLS = "id,kind,status,caption,frames,scheduled_at,posted_at,error,source,created_at";
async function loadInstagram() {
  const sb = await db();
  const [inbox, queue, failed, posted] = await Promise.all([
    sb.from("ig_posts").select(IG_COLS).eq("status", "inbox").order("created_at").limit(60),
    sb.from("ig_posts").select(IG_COLS).in("status", ["queued", "posting"]).order("position"),
    sb.from("ig_posts").select(IG_COLS).eq("status", "failed").order("created_at"),
    sb.from("ig_posts").select(IG_COLS).eq("status", "posted").order("posted_at", { ascending: false }).limit(8),
  ]);
  const list = (r: { data: unknown }) => (r.data ?? []) as IgPostRow[];
  return { inbox: list(inbox), queue: list(queue), failed: list(failed), posted: list(posted) };
}

export default async function BizDev() {
  await loadPrivacy();
  const [leads, metrics, contacts, gifts, tz, todos, projects, settings, google] = await Promise.all([
    rows<Lead>("leads"), rows<Metric>("metrics", "recorded_on"), rows<Contact>("contacts", "email"), rows<Gift>("gifts", "recipient"), getTz(), getTodos(), getProjects(),
    getSettings(), getGoogle(),
  ]);
  const ig = await loadInstagram();
  // New Biz's own Links + files: kept in settings, files in a "New Biz" Drive folder.
  const bizLinks = Array.isArray(settings.bizdev_links) ? (settings.bizdev_links as LinkItem[]) : [];
  const bizFiles = Array.isArray(settings.bizdev_files) ? (settings.bizdev_files as ProjectFile[]) : [];
  const savedLayout = Array.isArray(settings.bizdev_layout) ? (settings.bizdev_layout as { id: string; span: string }[]) : null;
  const bizFolder = typeof settings.bizdev_files_folder === "string" ? settings.bizdev_files_folder : null;
  const onList = new Set(todos.filter((x) => x.lead_id && !x.done).map((x) => x.lead_id));
  const t = today(tz), year = Number(t.slice(0, 4));
  const open = leads.filter((l) => !["won", "lost"].includes(l.status));
  // Once awarded (it has a project), a lead is archived out of the table.
  const active = leads.filter((l) => !l.project_id), awarded = leads.filter((l) => l.project_id);
  const subscribed = contacts.filter((c) => c.subscribed);
  const years = [...new Set([year, ...gifts.map((g) => g.year)])].sort((a, b) => b - a);
  return (
    <>
      <PageHead section="bizdev" title="New Biz" />

      <WidgetGrid layoutKey="bizdev_layout" noun="panels" saved={savedLayout} items={[
        { id: "leads", label: "Leads", span: "s8", node: (
      <Card actions={<Modal label="+ Lead" title="New lead" className="btn sm"><RowForm table="leads" submit="Add lead"><LeadFields /></RowForm></Modal>} title={`Leads · ${open.length} open · ${money(open.reduce((s, l) => s + Number(l.est_value ?? 0), 0), { compact: true })}`}>
        {active.length ? (
          <div className="tablewrap">
            <table>
              <thead><tr><th>Lead</th><th>Status</th><th>Next step</th><th>Projected</th><th>Source</th><th className="num">Est. value</th></tr></thead>
              <tbody>
                {[...active].sort((a, b) => STATUSES.findIndex((s) => s.value === a.status) - STATUSES.findIndex((s) => s.value === b.status)).map((l) => (
                  <tr key={l.id}>
                    <td>
                      <Modal label={<span className="rowtitle"><strong>{l.name}</strong></span>} title={l.name} className="rowbtn" ariaLabel={`Edit ${l.name}`}>
                        <RowForm table="leads" id={l.id} what="this lead"><LeadFields lead={l} /></RowForm>
                      </Modal>
                      {l.project_id ? <Link className="chip leaf" href={`/projects/${l.project_id}`} style={{ marginTop: 4 }}>Awarded · open project</Link> : ["won", "lost"].includes(l.status) ? null : (
                        <Modal label="Mark awarded" title={`${l.name}: awarded`} className="lead-award-cta lead-award-btn" ariaLabel={`Mark ${l.name} as awarded`}>
                          <form action={awardLeadNow} className="stack">
                            <input type="hidden" name="lead_id" value={l.id} />
                            <p className="small muted">The lead is marked won and becomes a project in this section, starting at the phase and stage you choose.</p>
                            <AwardFields kind={l.kind ?? null} name={l.name} />
                            <div className="form-foot"><span /><Submit>Create project</Submit></div>
                          </form>
                        </Modal>
                      )}
                      {l.status === "lost" || l.project_id ? null : (
                        <Modal label="Move to Not yet invoiced" title={`${l.name}: move to Not yet invoiced`} className="linklike tiny" ariaLabel={`Move ${l.name} to Not yet invoiced`}>
                          <LeadToInvoice lead={l} projects={projects} action={moveLeadToInvoice} />
                        </Modal>
                      )}
                      <div className="tiny muted">{[l.kind ? KIND_LABEL[l.kind] : null, l.company, l.email].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td><span className={`chip${l.status === "won" ? " leaf" : l.status === "lost" ? "" : l.status === "proposal" ? " sun" : " sky"}`}>{label(l.status)}</span></td>
                    <td>{l.next_step ?? <span className="muted">—</span>}{onList.has(l.id) ? <a className="chip sun" href="/todos" style={{ marginLeft: 8 }} title="This next step is on your to-do list">To-do</a> : null}{l.next_on ? <div className={`tiny${l.next_on < t && open.includes(l) ? "" : " muted"}`}>{l.next_on < t && open.includes(l) ? "Overdue · " : ""}{relDay(l.next_on, t)}</div> : null}</td>
                    <td>
                      {l.project_start || l.project_end ? <div className="small">{[l.project_start, l.project_end].filter(Boolean).map((d) => fmtDate(d!)).join(" – ")}</div> : null}
                      {l.paid_on || l.paid_on_2 ? <div className="tiny muted">Paid {[l.paid_on, l.paid_on_2].filter(Boolean).map((d) => fmtDate(d!)).join(" + ")}</div> : null}
                      {!l.project_start && !l.project_end && !l.paid_on && !l.paid_on_2 ? <span className="muted">—</span> : null}
                    </td>
                    <td className="muted">{l.source ?? "—"}</td>
                    <td className="num">{money(l.est_value)}{["won", "lost"].includes(l.status) || !Number(l.est_value) ? null : <div className="tiny muted">{l.probability ?? LEAD_ODDS[l.status] ?? 0}% odds</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>{awarded.length ? "No leads in play. Add the next one with “+ Lead”." : "No leads yet. Add the first with “+ Lead”."}</Empty>}
        {awarded.length ? (
          // Awarded leads are archived: they leave the table and live on as their project.
          <details className="lead-archive">
            <summary className="small">Awarded · {awarded.length}</summary>
            <ul>
              {awarded.map((l) => {
                const p = projects.find((x) => x.id === l.project_id);
                return (
                  <li key={l.id}>
                    <Link href={`/projects/${l.project_id}`} className="rowtitle">{p?.title ?? l.name}</Link>
                    <span className="tiny muted">{[l.name, l.kind ? KIND_LABEL[l.kind] : null, l.est_value ? money(l.est_value) : null, p ? null : "project archived"].filter(Boolean).join(" · ")}</span>
                    <Modal label="Details" title={l.name} className="linklike tiny" ariaLabel={`Details of ${l.name}`}>
                      <RowForm table="leads" id={l.id} what="this lead"><LeadFields lead={l} /></RowForm>
                    </Modal>
                  </li>
                );
              })}
            </ul>
          </details>
        ) : null}
      </Card>
        ) },
        { id: "instagram", label: "Instagram posting", span: "s12", node: (
      <Card title="Instagram posting"><InstagramPanel {...ig} tz={tz} cadence={readCadence(settings.ig_cadence)}
        stickers={Array.isArray(settings.ig_stickers) ? (settings.ig_stickers as { id: string; url: string; name: string }[]) : []}
        connected={{
          instagram: (settings.instagram_auth as { username?: string } | undefined)?.username ?? (instagramConfigured() ? "paragraphfilms" : null),
          dropbox: !!settings.dropbox_auth && dropboxConfigured(),
          folder: typeof settings.ig_dropbox_folder === "string" ? settings.ig_dropbox_folder : "",
        }} /></Card>
        ) },
        { id: "links", label: "Links + files", span: "s4", node: (
      <Card className="side-links" title="Links + files">
        <ProjectLinks projectId="bizdev" initialLinks={bizLinks} initialFiles={bizFiles} google={!!google} folderUrl={bizFolder ? driveFolderUrl(bizFolder) : null} />
      </Card>
        ) },
        { id: "analytics", label: "Marketing analytics", span: "s12", node: (
      <div className="panel-block">
      <div className="row between">
        <h2 className="card-title">Marketing analytics</h2>
        <div className="row">
          {anyMetricsConfigured() ? <form action={snapshotMetricsNow}><Submit className="btn ghost sm">Refresh from APIs</Submit></form> : null}
          <Modal label="+ Add numbers" title="Record a number" className="btn sm">
            <RowForm table="metrics" submit="Record">
              <div className="fgrid">
                <F label="Channel" name="channel" options={CHANNELS} /><F label="What" name="metric" options={METRICS} />
                <F label="Value" name="value" type="number" required /><F label="Date" name="recorded_on" type="date" defaultValue={t} required />
              </div>
            </RowForm>
          </Modal>
        </div>
      </div>
      <div className="grid stretch">
        {CHANNELS.map((c) => {
          const mine = metrics.filter((m) => m.channel === c.value);
          const names = c.metrics;
          return (
            <Card key={c.value} tone={c.tone} className="s4" title={c.label}>
              {names.map((name) => {
                const series = mine.filter((m) => m.metric === name);
                const last = series[series.length - 1], prev = series[series.length - 2];
                const delta = last && prev ? Number(last.value) - Number(prev.value) : null;
                return (
                  <div key={name}>
                    <div className="row between" style={{ alignItems: "baseline" }}>
                      <span className="tile-label">{label(name)}</span>
                      {delta != null ? <span className="tiny">{delta >= 0 ? "▲" : "▼"} {num(Math.abs(delta))} since {fmtDate(prev.recorded_on)}</span> : null}
                    </div>
                    <div className="mid" style={{ marginTop: 4 }}>{last ? num(last.value) : "—"}</div>
                    <Spark values={series.map((m) => Number(m.value))} color="var(--dusk)" />
                    <div className="tiny muted">{last ? `As of ${fmtDate(last.recorded_on)}${last.source === "api" ? " · automatic" : ""}` : "No numbers yet"}</div>
                  </div>
                );
              })}
            </Card>
          );
        })}
      </div>
      <p className="tiny muted">{(() => {
        const auto = [websiteConfigured() && "Website", linkedinConfigured() && "LinkedIn", instagramConfigured() && "Instagram"].filter(Boolean) as string[];
        const manual = ["Website", "LinkedIn", "Instagram"].filter((x) => !auto.includes(x));
        return [auto.length ? `${auto.join(", ")} update${auto.length === 1 ? "s" : ""} automatically each morning.` : "", manual.length ? `${manual.join(", ")} ${manual.length === 1 ? "is" : "are"} entered by hand with “+ Add numbers” until ${manual.length === 1 ? "its key is" : "their keys are"} added in Vercel (see Settings).` : ""].join(" ");
      })()}</p>

      </div>
        ) },
        { id: "newsletter", label: "Email newsletter list", span: "s6", node: (
        <Card title={`Email newsletter list · ${subscribed.length}`} actions={
          <>
            <a className="btn ghost sm" href="/api/export/contacts">Export CSV</a>
            <Modal label="Import" title="Import contacts" className="btn ghost sm">
              <form action={importContacts} className="stack">
                <div className="field"><label htmlFor="csv">One per line: email, name, company</label><textarea id="csv" name="csv" rows={8} required placeholder={"jane@example.com, Jane Doe, Example Co"} /></div>
                <div className="form-foot"><span /><Submit>Import</Submit></div>
              </form>
            </Modal>
            <Modal label="+ Contact" title="New contact" className="btn sm">
              <RowForm table="contacts" submit="Add" hidden={{ _tags: "1" }}>
                <F label="Email" name="email" type="email" required /><F label="Name" name="name" /><F label="Company" name="company" /><F label="Tags (comma separated)" name="tags_extra" />
              </RowForm>
            </Modal>
          </>
        }>
          {contacts.length ? (
            <div className="tablewrap" style={{ maxHeight: 420, overflowY: "auto" }}>
              <table>
                <thead><tr><th>Email</th><th>Name</th><th>Tags</th></tr></thead>
                <tbody>
                  {contacts.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Modal label={<span className="rowtitle">{c.email}</span>} title={c.email} className="rowbtn" ariaLabel={`Edit ${c.email}`}>
                          <RowForm table="contacts" id={c.id} bools={["subscribed"]} hidden={{ _tags: "1" }} what="this contact">
                            <F label="Email" name="email" type="email" defaultValue={c.email} required /><F label="Name" name="name" defaultValue={c.name} />
                            <F label="Company" name="company" defaultValue={c.company} /><F label="Tags (comma separated)" name="tags_extra" defaultValue={c.tags.join(", ")} />
                            <Check label="Subscribed" name="subscribed" defaultChecked={c.subscribed} />
                          </RowForm>
                        </Modal>
                        {!c.subscribed ? <span className="chip">Unsubscribed</span> : null}
                      </td>
                      <td>{[c.name, c.company].filter(Boolean).join(", ") || <span className="muted">—</span>}</td>
                      <td>{c.tags.map((tag) => <span key={tag} className="chip" style={{ marginRight: 4 }}>{tag}</span>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty>No one on the list yet. Add contacts or paste a list with Import.</Empty>}
        </Card>
        ) },

        { id: "gifts", label: "Holiday gifts", span: "s6", node: (
        <Card title="Holiday gifts" actions={
          <Modal label="+ Gift" title="New gift" className="btn sm"><RowForm table="gifts" submit="Add"><GiftFields year={year} /></RowForm></Modal>
        }>
          {years.map((y) => {
            const list = gifts.filter((g) => g.year === y);
            return (
              <div key={y}>
                <div className="group-label">{y} · {list.filter((g) => g.status === "sent").length} of {list.length} sent · {money(list.reduce((s, g) => s + Number(g.cost ?? 0), 0))}</div>
                {list.length ? (
                  <table>
                    <tbody>
                      {list.map((g) => (
                        <tr key={g.id}>
                          <td>
                            <Modal label={<span className="rowtitle"><strong>{g.recipient}</strong></span>} title={g.recipient} className="rowbtn" ariaLabel={`Edit gift for ${g.recipient}`}>
                              <RowForm table="gifts" id={g.id} what="this gift"><GiftFields gift={g} year={year} /></RowForm>
                            </Modal>
                            <div className="tiny muted">{[g.company, g.gift].filter(Boolean).join(" · ")}</div>
                          </td>
                          <td><span className={`chip${g.status === "sent" ? " leaf" : g.status === "ordered" ? " sun" : ""}`}>{label(g.status)}</span></td>
                          <td className="num">{money(g.cost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : <p className="small muted">No gifts planned for {y} yet.</p>}
              </div>
            );
          })}
        </Card>
        ) },
      ]} />
    </>
  );
}
