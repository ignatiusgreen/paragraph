import { notFound } from "next/navigation";
import { db } from "@/lib/supabase/server";
import { normalize, type BudgetDoc } from "@/lib/budget/model";
import BudgetApp from "@/components/budget/BudgetApp";

export const dynamic = "force-dynamic";

export default async function BudgetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await db();
  const { data } = await supabase.from("budgets").select("id,doc,updated_at,archived").eq("id", id).maybeSingle();
  if (!data) notFound();
  return <BudgetApp id={data.id} initial={normalize(data.doc as BudgetDoc)} savedAt={data.updated_at} archived={data.archived} />;
}
