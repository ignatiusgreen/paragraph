import Link from "next/link";
import { loadPrivacy } from "@/lib/privacy";
import { Card, Empty, F, LeadToInvoice, PageHead, RowForm } from "@/components/ui";
import { Modal, ProjectPicker, Submit } from "@/components/client";
import { LineChart } from "@/components/charts";
import { moveLeadToInvoice, refreshBankNow, saveSettings, syncQboNow } from "@/app/(app)/actions";
import { financeSummary, months } from "@/lib/finance-data";
import { getProjects, getTz } from "@/lib/data";
import { qboConfigured } from "@/lib/qbo";
import { simplefinConfigured } from "@/lib/simplefin";
import { fmtDate, money, today } from "@/lib/format";
import { KIND_LABEL, KIND_PATH, stageLabel, type ExpectedPayment, type Overhead, type Project } from "@/lib/types";

const CATS = [{ value: "salary", label: "Salary" }, { value: "opex", label: "Operating expense" }];

function PaymentFields({ payment, projects, today }: { payment?: ExpectedPayment; projects: Project[]; today: string }) {
  return (
    <div className="fgrid">
      <F label="What it's for" name="label" defaultValue={payment?.label} required full placeholder="e.g. Second half on delivery" />
      <ProjectPicker options={projects.map((p) => ({ value: p.id, label: p.title, group: KIND_LABEL[p.kind] }))} defaultValue={payment?.project_id} newKind="client" />
      <F label="Amount" name="amount" type="number" min={0} defaultValue={payment?.amount} required />
      <F label="Expect to be paid by" name="expected_on" type="date" defaultValue={payment?.expected_on ?? today} required />
      <F label="Notes" name="notes" defaultValue={payment?.notes} full />
    </div>
  );
}

function OverheadFields({ item, category }: { item?: Overhead; category?: string }) {
  return (
    <>
      <F label="Name" name="name" defaultValue={item?.name} required placeholder="e.g. Studio rent" /><F label="Type" name="category" options={CATS} defaultValue={item?.category ?? category} />
      <F label="Monthly amount" name="monthly" type="number" defaultValue={item?.monthly} required /><F label="Notes" name="notes" defaultValue={item?.notes} />
    </>
  );
}
const AddOverhead = ({ category, label = "+ Add item", className = "btn sm" }: { category?: string; label?: string; className?: string }) => (
  <Modal label={label} title="New overhead item" className={className}>
    <RowForm table="overhead" submit="Add"><OverheadFields category={category} /></RowForm>
  </Modal>
);

/** One half of the Overhead panel: salary or operating costs, with its own subtotal and add button. */
function OverheadList({ title, category, items, total }: { title: string; category: string; items: Overhead[]; total: number }) {
  return (
    <div className="s6 stack overhead-list">
      <div className="row between" style={{ alignItems: "baseline" }}>
        <h3 className="eyebrow" style={{ margin: 0 }}>{title}</h3>
        <span><strong>{money(total)}</strong><span className="small muted"> / mo</span></span>
      </div>
      {items.length ? (
        <table>
          <tbody>
            {items.map((o) => (
              <tr key={o.id}>
                <td>
                  <Modal label={<span className="rowtitle">{o.name}</span>} title="Edit overhead" className="rowbtn" ariaLabel={`Edit ${o.name}`}>
                    <RowForm table="overhead" id={o.id} what="this item"><OverheadFields item={o} /></RowForm>
                  </Modal>
                  {o.notes ? <div className="tiny muted">{o.notes}</div> : null}
                </td>
                <td className="num">{money(o.monthly)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="small muted" style={{ margin: 0 }}>Nothing listed yet.</p>}
      <div><AddOverhead category={category} label={`+ Add ${title.toLowerCase()}`} className="btn ghost sm" /></div>
    </div>
  );
}

// Refreshing bank balances can take most of a minute.
export const maxDuration = 60;

export default async function Finance() {
  const hidden = await loadPrivacy();
  const [f, tz, projects] = await Promise.all([financeSummary(), getTz(), getProjects()]);
  const t = today(tz), thisMonth = t.slice(0, 7);
  const outLabel = (i: number | null) => (i == null ? "Positive through the next 6 months" : `Runs out in ${fmtDate(f.series[i].month, "month")}`);
  return (
    <>
      <PageHead section="finance" title="Finance" sub="Cash, overhead, projected revenue and how many months the studio can run.">
        {f.qbo ? <form action={syncQboNow}><Submit className="btn ghost">Sync QuickBooks</Submit></form> : null}
      </PageHead>

      {!f.qbo ? (
        <div className="notice">
          <span className="grow">{qboConfigured()
            ? <>QuickBooks isn’t connected yet. <Link href="/settings">Connect it in Settings</Link> to pull bank balances, receivables and profit &amp; loss. Until then, enter cash by hand.</>
            : <>QuickBooks keys aren’t set up yet (see Settings), so cash is entered by hand for now.</>}</span>
        </div>
      ) : null}

      <div className="grid stretch">
        <Card tone="dark" className="s4" title="Current cash flow">
          <div>
            <div className="big">{money(f.cash, { compact: true })}</div>
            <div className="small muted" style={{ marginTop: 8 }}>
              {f.bank ? `Live bank balances · updated ${new Date(f.bank.fetched_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz })}`
                : f.qbo ? `Bank balances from QuickBooks · synced ${new Date(f.qbo.synced_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : f.cash == null ? "No cash figure yet" : "Cash on hand, entered by hand"}
            </div>
          </div>
          {f.bankError ? <div className="notice warn" role="alert">Bank balances couldn’t be read: {f.bankError}{f.bank ? " Showing the last balances that were read." : ` Showing ${f.qbo ? "QuickBooks" : "the figure entered by hand"} instead.`}</div> : null}
          {f.bankPending ? <div className="notice">Reading your bank balances for the first time. This can take a minute: reload the page shortly.</div> : null}
          {simplefinConfigured() ? <form action={refreshBankNow}><Submit className="btn ghost sm">Refresh bank balances</Submit></form> : null}
          {f.bank ? (
            <>
              <table>
                <tbody>
                  {f.bank.accounts.map((a) => (
                    <tr key={a.id || a.name} className={a.counted ? undefined : "muted"}>
                      <td>{a.name}{a.org ? <span className="tiny muted"> · {a.org}</span> : null}{a.counted ? null : <span className="tiny muted"> · not counted</span>}</td>
                      <td className="num">{money(a.balance)}</td>
                    </tr>
                  ))}
                  {f.qbo ? <tr><td>Receivables (open invoices, QuickBooks)</td><td className="num">{money(f.receivables)}</td></tr> : null}
                </tbody>
              </table>
              <p className="tiny muted">Cash is the total of accounts with money in them. Cards and loans (negative balances) are listed but not counted in cash; what is owed on them is taken off in the cash flow projection on the 20th, when the card bill is paid. Balances refresh about once an hour, in the background.</p>
              {f.bank.warnings.map((w, i) => <p key={i} className="tiny muted">Note from the bank link: {w}</p>)}
            </>
          ) : f.qbo ? (
            <table>
              <tbody>
                {f.qbo.accounts.map((a) => <tr key={a.name}><td>{a.name}</td><td className="num">{money(a.balance)}</td></tr>)}
                <tr><td>Receivables (open invoices)</td><td className="num">{money(f.receivables)}</td></tr>
                {f.qbo.credit_cards ? <tr><td>Credit cards owed</td><td className="num">{money(f.qbo.credit_cards)}</td></tr> : null}
              </tbody>
            </table>
          ) : (
            <form action={saveSettings} className="quick">
              <div className="field wide"><label htmlFor="cash">Cash on hand</label><input id="cash" name="set:cash_on_hand" inputMode="decimal" defaultValue={hidden ? "" : f.manualCash ?? ""} disabled={hidden} placeholder="0" /></div>
              <Submit>Save</Submit>
            </form>
          )}
        </Card>

        <Card tone="sun" className="s4" title="Burn rate">
          <div>
            <div className="big">{money(f.burn.total, { compact: true })}<small>/ month</small></div>
            <div className="small" style={{ marginTop: 8 }}>Salary {money(f.burn.salary)} · Op ex {money(f.burn.opex)}</div>
          </div>
          {f.qbo?.months.length ? (
            <p className="small">QuickBooks shows average expenses of {money(f.qbo.months.reduce((s, m) => s + m.expenses, 0) / f.qbo.months.length)} a month over the last {f.qbo.months.length} months.</p>
          ) : null}
        </Card>

        <Card tone="teal" className="s4" title="Runway">
          <div>
            <div className="big">{months(f.monthsBooked)}<small>months</small></div>
            <div className="small muted" style={{ marginTop: 8 }}>Cash + receivables + booked work not yet invoiced, at the current burn.</div>
          </div>
          <div className="tiles">
            <div className="tile"><span className="tile-label">Cash only</span><span className="tile-value">{months(f.monthsCashOnly)}</span><span className="tile-note">months</span></div>
            <div className="tile"><span className="tile-label">With pitches</span><span className="tile-value">{months(f.monthsWithPitches)}</span><span className="tile-note">months, odds 70%+</span></div>
          </div>
        </Card>

        <Card className="s12" title="Cash flow projection, next 6 months">
          {hidden ? <Empty>Hidden while private mode is on. Click the eye in the top bar to show financial data.</Empty> : f.known ? (
            <>
              <LineChart label="Projected month-end cash for the next 6 months" months={f.series.map((m) => m.month + "-01")}
                series={[
                  { name: "Confirmed only", color: "#00919b", values: f.series.map((m) => m.booked) },
                  { name: "With New Biz", color: "#c47e10", values: f.series.map((m) => m.withPitches), dashed: true },
                ]} />
              <div className="legend">
                <span><i style={{ background: "#00919b" }} />Confirmed only: {outLabel(f.outBooked)}</span>
                <span><i style={{ background: "#c47e10" }} />With New Biz and pitches (odds of 70% or more): {outLabel(f.outWithPitches)}</span>
              </div>
              <div className="tablewrap">
                <table className="cashflow">
                  <thead><tr><th>Month</th><th className="num">Starting cash</th><th className="num">Confirmed in</th><th className="num">Projected in</th><th className="num">Salary</th><th className="num">Op ex</th>{f.cardBalance ? <th className="num">Card bill</th> : null}<th className="num">Ending cash</th><th className="num">Ending, with projected</th></tr></thead>
                  <tbody>
                    {f.series.map((m) => {
                      const landing = f.inflows.filter((x) => x.month != null && (x.month < thisMonth ? thisMonth : x.month) === m.month);
                      return (
                        <tr key={m.month}>
                          <td><strong>{fmtDate(m.month, "month")}</strong>
                            {landing.length ? <div className="tiny muted">{landing.map((x) => `${x.label} ${money(x.amount, { compact: true })}`).join(" · ")}</div> : null}</td>
                          <td className="num">{money(m.start)}</td>
                          <td className="num">{m.inBooked ? money(m.inBooked) : <span className="muted">—</span>}</td>
                          <td className="num">{m.inPitches ? money(m.inPitches) : <span className="muted">—</span>}</td>
                          <td className="num">{m.salary ? money(-m.salary) : <span className="muted" title="Already paid this month">paid</span>}</td>
                          <td className="num">{money(-m.opex)}</td>
                          {f.cardBalance ? <td className="num">{m.cards ? money(-m.cards) : <span className="muted">—</span>}</td> : null}
                          <td className={`num${m.booked < 0 ? " neg" : ""}`}><strong>{money(m.booked)}</strong></td>
                          <td className={`num${m.withPitches < 0 ? " neg" : ""}`}>{money(m.withPitches)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="tiny muted">Each month starts with the cash left from the month before, adds the money expected that month, and takes off salary and operating costs. The credit card balance owed today is paid on the next 20th. Salary goes out in full on the 27th of each month and pays for the month after, so each row’s salary is the payment that leaves on its 27th (the current month shows “paid” once the 27th has passed). <strong>Confirmed</strong> is open invoices (assumed to arrive next month), the not-yet-invoiced amounts below, and booked project budgets. <strong>Projected</strong> is New Biz leads and pitched projects, counted in full when the odds of landing are 70% or more, and not at all below that. Money with a date already past is counted this month.</p>
            </>
          ) : <Empty>Enter a cash figure and at least one overhead line to see the projection.</Empty>}
        </Card>

        <Card className="s6" title="Current projects, not yet invoiced" actions={
          <Modal label="+ Amount" title="Money still to invoice" className="btn sm">
            <RowForm table="expected_payments" submit="Add"><PaymentFields projects={projects} today={t} /></RowForm>
          </Modal>
        }>
          <p className="small muted">Work that is under way or agreed but not invoiced yet, with the date you expect to be paid. These count as confirmed money in the projection.</p>
          {f.payments.length ? (
            <div className="tablewrap">
              <table>
                <thead><tr><th>For</th><th>Paid by</th><th className="num">Amount</th></tr></thead>
                <tbody>
                  {f.payments.map((p) => {
                    const project = projects.find((x) => x.id === p.project_id);
                    return (
                      <tr key={p.id}>
                        <td>
                          <Modal label={<span className="rowtitle"><strong>{p.label}</strong></span>} title="Money still to invoice" className="rowbtn" ariaLabel={`Edit ${p.label}`}>
                            <RowForm table="expected_payments" id={p.id} what="this amount"><PaymentFields payment={p} projects={projects} today={t} /></RowForm>
                          </Modal>
                          {project ? <div className="tiny muted"><Link href={`/projects/${project.id}`}>{project.title}</Link></div> : null}
                        </td>
                        <td className={p.expected_on < t ? "" : "muted"}>{fmtDate(p.expected_on)}{p.expected_on < t ? <div className="tiny">Date has passed</div> : null}</td>
                        <td className="num">{money(p.amount)}</td>
                      </tr>
                    );
                  })}
                  <tr><td><strong>Total</strong></td><td /><td className="num"><strong>{money(f.uninvoiced)}</strong></td></tr>
                </tbody>
              </table>
            </div>
          ) : <Empty>Nothing listed. Add an amount with “+ Amount”.</Empty>}
          <p className="tiny muted">Once you send the invoice, delete the line here: QuickBooks then counts it as an open invoice. A project listed here is counted through these lines, not through its budget.</p>
        </Card>

        <Card className="s6" title="Projected from New Biz" more="/bizdev">
          <p className="small muted">Open leads with an estimated value, in the month you expect to be paid. A lead counts in full when its odds of landing are 70% or more, and not at all below that. With two payment dates, half lands on each. Set the dates and odds on each lead in New Biz.</p>
          {f.leads.length ? (
            <div className="tablewrap">
              <table>
                <thead><tr><th>Lead</th><th>Project dates</th><th>Payments</th><th className="num">Value</th><th className="num">Odds</th><th className="num">Counted</th></tr></thead>
                <tbody>
                  {[...f.leads].sort((a, b) => (a.month ?? "9999").localeCompare(b.month ?? "9999")).map(({ lead: l, probability, weighted, month }) => (
                    <tr key={l.id}>
                      <td><Link href="/bizdev"><strong>{l.name}</strong></Link>{l.company ? <div className="tiny muted">{l.company}</div> : null}
                        <Modal label="Move to Not yet invoiced" title={`${l.name}: move to Not yet invoiced`} className="linklike tiny" ariaLabel={`Move ${l.name} to Not yet invoiced`}>
                          <LeadToInvoice lead={l} projects={projects} action={moveLeadToInvoice} />
                        </Modal></td>
                      <td className="small">{l.project_start || l.project_end ? [l.project_start, l.project_end].filter(Boolean).map((d) => fmtDate(d!)).join(" – ") : <span className="muted">Not set</span>}</td>
                      <td>{l.paid_on || l.paid_on_2 ? [l.paid_on, l.paid_on_2].filter(Boolean).map((d) => fmtDate(d!)).join(" + ") : month ? <span className="muted">{fmtDate(month, "month")} (est.)</span> : <span className="chip sun">Not set</span>}{l.paid_on && l.paid_on_2 ? <div className="tiny muted">half each</div> : null}</td>
                      <td className="num">{money(l.est_value)}</td>
                      <td className="num">{hidden ? "••" : `${probability}%`}</td>
                      <td className="num">{month ? money(weighted) : <span className="muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty>No open leads with an estimated value yet.</Empty>}
          {f.leads.some((l) => !l.month) ? <p className="tiny muted">Leads with no payment or project end date aren’t in the projection yet.</p> : null}
        </Card>

        <Card className="s12" title="Overhead" actions={
          <div className="row" style={{ gap: 14, flexWrap: "nowrap", alignItems: "center" }}>
            <span className="mid">{money(f.burn.total)}<span className="small muted"> / mo</span></span>
            <AddOverhead />
          </div>
        }>
          <div className="grid">
            <OverheadList title="Salary" category="salary" items={f.overhead.filter((o) => o.category === "salary")} total={f.burn.salary} />
            <OverheadList title="Op ex" category="opex" items={f.overhead.filter((o) => o.category === "opex")} total={f.burn.opex} />
          </div>
        </Card>

        <Card className="s12" title="Projected revenue">
          {f.pipe.length ? (
            <div className="tablewrap">
              <table>
                <thead><tr><th>Project</th><th>Stage</th><th>Expected</th><th className="num">Budget</th><th className="num">Hard costs</th><th className="num">Still to come, net</th><th className="num">Odds</th><th className="num">Counted</th></tr></thead>
                <tbody>
                  {[...f.pipe].sort((a, b) => Number(b.booked) - Number(a.booked) || b.weighted - a.weighted).map((p) => (
                    <tr key={p.project.id}>
                      <td><Link href={`/projects/${p.project.id}`}><strong>{p.project.title}</strong></Link><div className="tiny muted">{KIND_LABEL[p.project.kind]}</div></td>
                      <td><span className={`chip${p.booked ? " leaf" : " sun"}`}>{p.booked ? "Booked" : "Pitched"}</span> <span className="small muted">{stageLabel(p.project.kind, p.project.stage)}</span></td>
                      <td>{p.project.expected_on ? fmtDate(p.project.expected_on.slice(0, 7), "month") : <span className="muted">Not set</span>}</td>
                      <td className="num">{money(p.project.budget)}</td>
                      <td className="num">{money(p.project.hard_costs ?? 0)}</td>
                      <td className="num">{money(p.remaining)}</td>
                      <td className="num">{hidden ? "••" : `${p.probability}%`}</td>
                      <td className="num"><strong>{money(p.weighted)}</strong></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr><td colSpan={7}>Booked, not yet invoiced</td><td className="num">{money(f.booked)}</td></tr>
                  <tr><td colSpan={7}>Pitched, at odds of 70% or more</td><td className="num">{money(f.pitched)}</td></tr>
                </tfoot>
              </table>
            </div>
          ) : <Empty>Projects with a budget show up here. Add budgets on the Branded, Documentary and Narrative pages.</Empty>}
          <p className="tiny muted">Booked means past bidding or pitching. Pitched work counts at its odds of landing (set on the project; bids default to 50%, pitches in finance to 25%). Amounts already invoiced are left out because they are in cash or receivables.</p>
        </Card>

        {f.qbo?.months.length ? (
          <Card className="s6" title="Profit + loss by month (QuickBooks)">
            <table>
              <thead><tr><th>Month</th><th className="num">Income</th><th className="num">Expenses</th><th className="num">Net</th></tr></thead>
              <tbody>{f.qbo.months.map((m) => <tr key={m.label}><td>{m.label}</td><td className="num">{money(m.income)}</td><td className="num">{money(m.expenses)}</td><td className="num">{money(m.income - m.expenses)}</td></tr>)}</tbody>
            </table>
          </Card>
        ) : null}
        {f.qbo?.invoices.length ? (
          <Card className="s6" title="Open invoices (QuickBooks)">
            <table>
              <thead><tr><th>Client</th><th>Due</th><th className="num">Balance</th></tr></thead>
              <tbody>{f.qbo.invoices.slice(0, 12).map((i, n) => <tr key={n}><td>{i.customer}</td><td>{i.due ? fmtDate(i.due) : "—"}</td><td className="num">{money(i.balance)}</td></tr>)}</tbody>
            </table>
          </Card>
        ) : null}
      </div>
    </>
  );
}
