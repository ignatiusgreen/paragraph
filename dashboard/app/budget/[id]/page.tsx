import { notFound } from "next/navigation";
import { db } from "@/lib/supabase/server";
import { normalize, type BudgetDoc } from "@/lib/budget/model";
import BudgetApp from "@/components/budget/BudgetApp";
import { getAccess } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function BudgetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await db();
  const { data } = await supabase.from("budgets").select("id,doc,updated_at,archived").eq("id", id).maybeSingle();
  if (!data) notFound();
  // Budget-only logins see this budget only if it's shared with them (the database checks that too), and no menu of the other portals.
  const full = (await getAccess())?.role !== "budget";
  let access: "full" | "edit" | "view" = "full";
  if (!full) {
    const { data: me } = await supabase.auth.getUser();
    const { data: share } = await supabase.from("budget_shares").select("can_edit").eq("budget_id", id).eq("email", (me.user?.email ?? "").toLowerCase()).maybeSingle();
    if (!share) notFound();
    access = share.can_edit ? "edit" : "view";
  }
  return <BudgetApp id={data.id} initial={normalize(data.doc as BudgetDoc)} savedAt={data.updated_at} archived={data.archived} portals={full} access={access} />;
}
