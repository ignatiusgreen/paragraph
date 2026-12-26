import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAccess } from "@/lib/data";
import "./budget.css";

export const metadata: Metadata = {
  title: "Paragraph — Production Budgets",
  description: "Documentary and episodic production budgets, schedules and finance plans",
  robots: { index: false, follow: false },
};

export default async function BudgetLayout({ children }: { children: React.ReactNode }) {
  const me = await getAccess();
  if (!me) redirect("/login?error=" + encodeURIComponent("Sign in to open production budgets."));
  return children;
}
