import { type Account, type Group, type Line, type LineKind, uid } from "./model.ts";

/**
 * Compact text format for budget templates, one row per line:
 *   @G id | NAME | TOTAL LABEL | atl|btl|other     a topsheet group
 *   @A 4000 | PRODUCTION STAFF                      an account (a topsheet row), in the last group
 *   S 4100 | PRODUCTION CREW                         a subaccount (subtotalled)
 *   G 4110 | Director of Photography                 a label row
 *   L 4012 | Unit Production Manager | PM_WEEKS | weeks | 0.6 | 1600     a line (# | unit | X | rate)
 *   Lf ...                                           a payroll line (counts toward the account's fringe)
 *   F 4099 | Personnel Taxes | FRINGE                 fringe on the account's payroll lines
 *   N | some note                                    a note
 * "\n" in a description is a line break.
 */
export function parseChart(src: string): { groups: Group[]; accounts: Account[] } {
  const groups: Group[] = [];
  const accounts: Account[] = [];
  for (const raw of src.split("\n")) {
    const row = raw.trim();
    if (!row || row.startsWith("//")) continue;
    const sp = row.indexOf(" ");
    const tag = sp < 0 ? row : row.slice(0, sp);
    const f = (sp < 0 ? "" : row.slice(sp + 1)).split("|").map((s) => s.trim().replace(/\\n/g, "\n"));
    if (tag === "@G") {
      groups.push({ id: f[0], name: f[1], totalLabel: f[2], line: f[3] as Group["line"] });
      continue;
    }
    if (tag === "@A") {
      accounts.push({ id: uid(), code: f[0], name: f[1], group: groups[groups.length - 1].id, lines: [] });
      continue;
    }
    const acct = accounts[accounts.length - 1];
    const kind: LineKind = tag.startsWith("L") ? "line" : tag === "S" ? "sub" : tag === "G" ? "group" : tag === "F" ? "fringe" : "note";
    const line: Line = { id: uid(), kind, code: f[0] ?? "", desc: f[1] ?? "", qty: "", unit: "", x: "", rate: "" };
    if (kind === "line") {
      line.qty = f[2] ?? ""; line.unit = f[3] ?? ""; line.x = f[4] ?? "1"; line.rate = f[5] ?? "";
      if (tag === "Lf") line.fringe = true;
      if (line.rate === "150" && /^misc/i.test(line.desc)) line.rate = "MISC";
    } else if (kind === "fringe") {
      line.rate = f[2] || "FRINGE"; line.unit = "payroll"; line.qty = "";
    }
    acct.lines.push(line);
  }
  return { groups, accounts };
}
