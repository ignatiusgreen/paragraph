import { NextResponse, type NextRequest } from "next/server";
import { cronAuthorized } from "@/lib/cron";
import { adminDb } from "@/lib/supabase/admin";
import { DEFAULT_TZ } from "@/lib/format";
import { publishDue, refreshIgToken, syncDropbox } from "@/lib/instagram";

// Every 15 minutes (Supabase pg_cron calls this with the key stored in settings.ig_cron_key):
// publish due Instagram posts, look for new images in the Dropbox folder, keep the token fresh.
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const db = adminDb();
  const key = req.headers.get("x-cron-key");
  let ok = cronAuthorized(req);
  if (!ok && key) {
    const { data } = await db.from("settings").select("value").eq("key", "ig_cron_key").maybeSingle();
    ok = typeof data?.value === "string" && data.value.length >= 32 && data.value === key;
  }
  if (!ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data } = await db.from("settings").select("value").eq("key", "timezone").maybeSingle();
  const tz = typeof data?.value === "string" && data.value ? data.value : DEFAULT_TZ;
  const out: Record<string, unknown> = {};
  const step = async (name: string, fn: () => Promise<unknown>) => { try { out[name] = await fn(); } catch (e) { out[name] = { error: (e as Error).message }; } };
  await step("publish", () => publishDue(tz, db));
  await step("dropbox", () => syncDropbox(db));
  await step("token", () => refreshIgToken(db));
  return NextResponse.json(out);
}
