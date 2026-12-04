import "server-only";
import { after } from "next/server";
import { adminDb } from "./supabase/admin";
import { hasServiceKey } from "./integrations";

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

// SimpleFIN Bridge asks the banks as it answers, which can take most of a minute.
const TIMEOUT_MS = 50_000;

async function fetchBank(): Promise<BankSnapshot> {
  let access: URL;
  try { access = new URL(process.env.SIMPLEFIN_ACCESS_URL!.trim()); } catch { throw new Error("SIMPLEFIN_ACCESS_URL isn't a valid address."); }
  if (!/^https?:$/.test(access.protocol) || !access.username) throw new Error("SIMPLEFIN_ACCESS_URL should look like https://<user>:<password>@…/simplefin.");
  // fetch() refuses addresses with a username and password in them, so they go in a header instead.
  const auth = Buffer.from(`${decodeURIComponent(access.username)}:${decodeURIComponent(access.password)}`).toString("base64");
  const endpoint = `${access.origin}${access.pathname.replace(/\/$/, "")}/accounts?balances-only=1`;
  let res: Response;
  try {
    res = await fetch(endpoint, { headers: { authorization: `Basic ${auth}`, accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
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
  });
  return shape({ cash: 0, accounts, fetched_at: new Date().toISOString(), warnings: (json.errors ?? []).map((e) => String(e).slice(0, 300)).slice(0, 10) });
}

/** Drop the excluded accounts, order by size and total up the cash. */
function shape(snap: BankSnapshot): BankSnapshot {
  const accounts = snap.accounts.filter((a) => !excluded(a)).sort((a, b) => b.balance - a.balance);
  return { ...snap, accounts, cash: Math.round(accounts.filter((a) => a.counted).reduce((s, a) => s + a.balance, 0) * 100) / 100 };
}

// The balances are kept in the settings table and refreshed in the background, so no page ever waits on the banks.
// SimpleFIN asks for about one request an hour at most, which is how often they are refreshed.
type Stored = { snapshot?: BankSnapshot; error?: string | null; error_at?: string | null; started_at?: string | null };
const KEY = "bank_snapshot", FRESH_MS = 60 * 60_000, RETRY_MS = 3 * 60_000, STALE_MS = 6 * 60 * 60_000;
const ago = (iso?: string | null) => (iso ? Date.now() - +new Date(iso) : Infinity);

async function readStored(): Promise<Stored> {
  const { data } = await adminDb().from("settings").select("value").eq("key", KEY).maybeSingle();
  return (data?.value as Stored | undefined) ?? {};
}
const writeStored = (value: Stored) => adminDb().from("settings").upsert({ key: KEY, value, updated_at: new Date().toISOString() });

/** Ask SimpleFIN now and remember the answer (or why it failed, keeping the last good balances). */
export async function refreshBank(): Promise<{ bank: BankSnapshot | null; error: string | null }> {
  if (!simplefinConfigured()) return { bank: null, error: "SIMPLEFIN_ACCESS_URL isn't set." };
  if (!hasServiceKey()) { try { return { bank: await fetchBank(), error: null }; } catch (e) { return { bank: null, error: (e as Error).message }; } }
  const before = await readStored();
  await writeStored({ ...before, started_at: new Date().toISOString() });
  try {
    const snapshot = await fetchBank();
    await writeStored({ snapshot, error: null, error_at: null, started_at: null });
    return { bank: snapshot, error: null };
  } catch (e) {
    const error = (e as Error).message;
    await writeStored({ snapshot: before.snapshot, error, error_at: new Date().toISOString(), started_at: null });
    return { bank: before.snapshot ? shape(before.snapshot) : null, error };
  }
}

/**
 * Current bank balances as last fetched, plus what to tell the owner: an error only when there is nothing recent
 * to show, and `pending` while the very first fetch is under way. A refresh is started in the background when the
 * stored balances are more than an hour old. Everything is null/false when SimpleFIN isn't set up.
 */
export async function getBank(): Promise<{ bank: BankSnapshot | null; error: string | null; pending: boolean }> {
  if (!simplefinConfigured()) return { bank: null, error: null, pending: false };
  if (!hasServiceKey()) { const r = await refreshBank(); return { ...r, pending: false }; }
  const stored = await readStored();
  const age = ago(stored.snapshot?.fetched_at);
  const due = age > FRESH_MS && ago(stored.started_at) > RETRY_MS && ago(stored.error_at) > RETRY_MS;
  if (due) {
    // Mark it started before answering, so several pages opened together don't all ask the banks.
    await writeStored({ ...stored, started_at: new Date().toISOString() });
    after(() => refreshBank().then(() => undefined, () => undefined));
  }
  const bank = stored.snapshot ? shape(stored.snapshot) : null;
  const error = stored.error && (!bank || age > STALE_MS) ? stored.error : null;
  return { bank, error, pending: !bank && !error };
}
