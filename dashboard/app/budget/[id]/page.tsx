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
  // Budget-only logins don't get the menu of the other portals.
  const portals = (await getAccess())?.role !== "budget";
  return <BudgetApp id={data.id} initial={normalize(data.doc as BudgetDoc)} savedAt={data.updated_at} archived={data.archived} portals={portals} />;
}
