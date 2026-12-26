import Link from "next/link";
import { PortalMenu } from "@/components/PortalMenu";
import { db } from "@/lib/supabase/server";
import { getAccess } from "@/lib/data";
import { money } from "@/lib/budget/model";
import { Icon } from "@/components/budget/icons";
import { NewBudgetButton, RestoreButton } from "@/components/budget/ListClient";

export const dynamic = "force-dynamic";

type Row = { id: string; title: string; grand_total: number; updated_at: string; updated_by: string | null; archived: boolean; doc: { chart?: string; meta?: { subtitle?: string; company?: string } } };

export default async function BudgetList({ searchParams }: { searchParams: Promise<{ error?: string; archived?: string }> }) {
  const sp = await searchParams;
  const supabase = await db();
  // Budget-only logins don't get the menu of the other portals.
  const portals = (await getAccess())?.role !== "budget";
  const { data, error } = await supabase.from("budgets")
    .select("id,title,grand_total,updated_at,updated_by,archived,doc->chart,doc->meta")
    .order("updated_at", { ascending: false });
  const rows = ((data ?? []) as unknown as (Omit<Row, "doc"> & { chart?: string; meta?: Row["doc"]["meta"] })[]);
  const active = rows.filter((r) => !r.archived);
  const archived = rows.filter((r) => r.archived);
  const missingTable = error && /budgets/.test(error.message);
  return (
    <div className="pb">
      <aside className="pb-rail" aria-label="Sections">
        {portals ? <PortalMenu current="budgets" className="pb-pm" /> : null}
        <Link href="/budget" aria-current="page"><Icon name="home" /><span className="pb-tip">All budgets</span></Link>
        <div className="pb-rail-spacer" />
      </aside>
      <div className="pb-main">
        <header className="pb-top">
          <div className="pb-crumbs"><span>Paragraph</span><Icon name="chev" className="ic" /><b>Production budgets</b></div>
          <div className="pb-top-spacer" />
          {portals ? <NewBudgetButton /> : null}
        </header>
        <div className="pb-page">
          <div className="pb-head">
            <div>
              <h1>Production budgets</h1>
            </div>
          </div>
          {sp.error ? <div className="pb-err">{sp.error}</div> : null}
          {missingTable ? (
            <div className="pb-err">The budget tables aren&apos;t in the database yet. Run <code>dashboard/supabase/migrations/0020_budgets.sql</code> in Supabase (SQL editor) and reload.</div>
          ) : null}
          {active.length === 0 && !missingTable && !portals ? (
            <div className="pb-card pb-empty">
              <h2>Nothing shared with you yet</h2>
              <p style={{ margin: "8px 0 0" }}>Budgets show up here once Paragraph shares them with you.</p>
            </div>
          ) : active.length === 0 && !missingTable ? (
            <div className="pb-card pb-empty">
              <h2>No budgets yet</h2>
              <p style={{ margin: "8px 0 18px" }}>Start from the IDA documentary template or the studio episodic chart.</p>
              <NewBudgetButton />
            </div>
          ) : (
            <div className="pb-list">
              {active.map((b) => (
                <Link key={b.id} href={`/budget/${b.id}`} className="pb-bcard">
                  <div style={{ display: "flex", gap: 8 }}>
                    <span className={`pb-chip ${b.chart === "studio" ? "violet" : "blue"}`}>{b.chart === "studio" ? "Studio chart" : "IDA documentary"}</span>
                    {b.meta?.subtitle ? <span className="pb-chip">{b.meta.subtitle}</span> : null}
                  </div>
                  <div className="t">{b.title}</div>
                  <div className="muted" style={{ fontSize: 12 }}>Updated {new Date(b.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}{b.updated_by ? ` by ${b.updated_by.split("@")[0]}` : ""}</div>
                  <div className="g">{money(Number(b.grand_total))}</div>
                </Link>
              ))}
            </div>
          )}
          {archived.length && portals ? (
            <details className="pb-card">
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>Archived · {archived.length}</summary>
              <table className="pb-table" style={{ marginTop: 10 }}>
                <tbody>
                  {archived.map((b) => (
                    <tr key={b.id}>
                      <td>{b.title}</td>
                      <td className="num">{money(Number(b.grand_total))}</td>
                      <td className="num"><RestoreButton id={b.id} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          ) : null}
        </div>
      </div>
    </div>
  );
}
