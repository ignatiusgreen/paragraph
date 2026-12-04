import "server-only";
import { unstable_cache } from "next/cache";

// Live bank balances through SimpleFIN Bridge. The access URL (SIMPLEFIN_ACCESS_URL) carries its own
// username and password, so it is a secret: it is only ever read here, and never logged or shown.

export type BankAccount = { id: string; name: string; org: string; balance: number; currency: string; as_of: string | null; counted: boolean };
export type BankSnapshot = { cash: number; accounts: BankAccount[]; fetched_at: string; warnings: string[] };

export const simplefinConfigured = () => !!process.env.SIMPLEFIN_ACCESS_URL?.trim();

/**
 * Accounts that belong to another business are left out altogether: not listed, not counted. By default that is
 * anything whose bank or account name mentions Haldo; SIMPLEFIN_EXCLUDE (comma-separated words) replaces the list.
 */
const EXCLUDE = (process.env.SIMPLEFIN_EXCLUDE ?? "haldo").split(",").map((w) => w.trim().toLowerCase()).filter(Boolean);
const excluded = (a: { name: string; org: string }) => EXCLUDE.some((w) => `${a.org} ${a.name}`.toLowerCase().includes(w));

async function fetchBank(): Promise<BankSnapshot> {
  let access: URL;
  try { access = new URL(process.env.SIMPLEFIN_ACCESS_URL!.trim()); } catch { throw new Error("SIMPLEFIN_ACCESS_URL isn't a valid address."); }
  if (!/^https?:$/.test(access.protocol) || !access.username) throw new Error("SIMPLEFIN_ACCESS_URL should look like https://<user>:<password>@…/simplefin.");
  // fetch() refuses addresses with a username and password in them, so they go in a header instead.
  const auth = Buffer.from(`${decodeURIComponent(access.username)}:${decodeURIComponent(access.password)}`).toString("base64");
  const endpoint = `${access.origin}${access.pathname.replace(/\/$/, "")}/accounts?balances-only=1`;
  let res: Response;
  try {
    res = await fetch(endpoint, { headers: { authorization: `Basic ${auth}`, accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(15000) });
  } catch (e) {
    throw new Error(/abort|timeout/i.test((e as Error).message) ? "SimpleFIN took too long to answer." : "SimpleFIN couldn't be reached.");
  }
  if (res.status === 403 || res.status === 401) throw new Error("SimpleFIN refused the access URL. It may have been revoked; create a new one and update SIMPLEFIN_ACCESS_URL.");
  if (res.status === 402) throw new Error("SimpleFIN says the subscription needs payment.");
  if (!res.ok) throw new Error(`SimpleFIN answered with an error (${res.status}).`);
  const json = (await res.json().catch(() => null)) as { errors?: unknown[]; accounts?: any[] } | null;
  if (!json || !Array.isArray(json.accounts)) throw new Error("SimpleFIN sent back something unexpected.");

  const accounts: BankAccount[] = json.accounts.map((a) => {
    const balance = Number(a?.balance);
    const currency = typeof a?.currency === "string" && a.currency ? a.currency : "USD";
    const stamp = Number(a?.["balance-date"]);
    return {
      id: String(a?.id ?? ""), name: String(a?.name ?? "Account").slice(0, 120), org: String(a?.org?.name ?? a?.org?.domain ?? "").slice(0, 120),
      balance: Number.isFinite(balance) ? balance : 0, currency, as_of: Number.isFinite(stamp) && stamp > 0 ? new Date(stamp * 1000).toISOString() : null,
      // Cash is money in the bank: accounts in US dollars with a positive balance. Credit cards and loans (negative) are listed but not counted.
      counted: Number.isFinite(balance) && balance > 0 && currency.toUpperCase() === "USD",
    };
  }).filter((a) => !excluded(a)).sort((a, b) => b.balance - a.balance);
  return {
    cash: Math.round(accounts.filter((a) => a.counted).reduce((s, a) => s + a.balance, 0) * 100) / 100,
    accounts, fetched_at: new Date().toISOString(),
    warnings: (json.errors ?? []).map((e) => String(e).slice(0, 300)).slice(0, 10),
  };
}

// SimpleFIN asks for about one request an hour at most, so a good answer is kept for an hour. A failure isn't kept.
const cached = unstable_cache(fetchBank, ["simplefin-balances-v2"], { revalidate: 3600 });

/** Current bank balances, or why they couldn't be read. Null for both when SimpleFIN isn't set up. */
export async function getBank(): Promise<{ bank: BankSnapshot | null; error: string | null }> {
  if (!simplefinConfigured()) return { bank: null, error: null };
  try { return { bank: await cached(), error: null }; } catch (e) { return { bank: null, error: (e as Error).message }; }
}
