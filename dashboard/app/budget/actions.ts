"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/server";
import { calcBudget, normalize, type BudgetDoc } from "@/lib/budget/model";
import { newBudget, type TemplateId } from "@/lib/budget/templates";

async function who() {
  const supabase = await db();
  const { data } = await supabase.auth.getUser();
  return { supabase, email: data.user?.email ?? null };
}

const total = (doc: BudgetDoc) => Math.round(calcBudget(normalize(doc)).grand * 100) / 100;

export async function createBudget(form: FormData) {
  const tpl = String(form.get("template") ?? "ida-sample") as TemplateId;
  const title = String(form.get("title") ?? "").trim();
  const doc = newBudget(tpl, title || undefined);
  const { supabase, email } = await who();
  const { data, error } = await supabase.from("budgets")
    .insert({ title: doc.meta.title, doc, grand_total: total(doc), updated_by: email }).select("id").single();
  if (error) redirect(`/budget?error=${encodeURIComponent(error.message)}`);
  redirect(`/budget/${data!.id}`);
}

export async function saveBudget(id: string, doc: BudgetDoc): Promise<{ ok: boolean; error?: string; at?: string }> {
  const { supabase, email } = await who();
  const at = new Date().toISOString();
  const { error } = await supabase.from("budgets")
    .update({ title: doc.meta.title || "Untitled budget", doc, grand_total: total(doc), updated_at: at, updated_by: email }).eq("id", id);
  return error ? { ok: false, error: error.message } : { ok: true, at };
}

export async function duplicateBudget(id: string, suffix: string) {
  const { supabase, email } = await who();
  const { data: src } = await supabase.from("budgets").select("doc").eq("id", id).single();
  if (!src) return;
  const doc = src.doc as BudgetDoc;
  doc.meta.title = `${doc.meta.title} ${suffix}`.trim();
  const { data } = await supabase.from("budgets").insert({ title: doc.meta.title, doc, grand_total: total(doc), updated_by: email }).select("id").single();
  revalidatePath("/budget");
  redirect(`/budget/${data!.id}`);
}

export async function archiveBudget(id: string, archived: boolean) {
  const { supabase } = await who();
  await supabase.from("budgets").update({ archived }).eq("id", id);
  revalidatePath("/budget");
  if (archived) redirect("/budget");
}

export async function deleteBudgetForever(id: string) {
  const { supabase } = await who();
  await supabase.from("budgets").delete().eq("id", id).eq("archived", true);
  revalidatePath("/budget");
}

export async function listVersions(id: string) {
  const { supabase } = await who();
  const { data } = await supabase.from("budget_versions").select("id,label,grand_total,created_at,created_by").eq("budget_id", id).order("created_at", { ascending: false });
  return (data ?? []) as { id: string; label: string; grand_total: number; created_at: string; created_by: string | null }[];
}

export async function saveVersion(id: string, label: string, doc: BudgetDoc) {
  const { supabase, email } = await who();
  const { error } = await supabase.from("budget_versions").insert({ budget_id: id, label: label || "Saved version", doc, grand_total: total(doc), created_by: email });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function getVersion(versionId: string) {
  const { supabase } = await who();
  const { data } = await supabase.from("budget_versions").select("doc").eq("id", versionId).single();
  return (data?.doc as BudgetDoc) ?? null;
}
