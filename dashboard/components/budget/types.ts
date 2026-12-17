import type { BudgetCalc, BudgetDoc } from "@/lib/budget/model";

export type Update = (fn: (d: BudgetDoc) => void) => void;
export type ViewId = "overview" | "schedule" | "globals" | "detail" | "topsheet" | "finance" | "info" | "versions";
export interface ViewProps {
  doc: BudgetDoc;
  calc: BudgetCalc;
  update: Update;
  go: (v: ViewId, acct?: string) => void;
  budgetId: string;
}
