import { NextResponse, type NextRequest } from "next/server";
import { getMe } from "@/lib/data";
import { adminDb } from "@/lib/supabase/admin";
import { syncDropbox } from "@/lib/instagram";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const done = (msg: string) => {
    const res = NextResponse.redirect(new URL("/settings", url.origin));
    res.cookies.set("flash", msg, { maxAge: 60, path: "/" });
    res.cookies.delete("dropbox_state");
    return res;
  };
  if (!(await getMe())) return NextResponse.redirect(new URL("/login", url.origin));
  const code = url.searchParams.get("code");
  if (!code || url.searchParams.get("state") !== req.cookies.get("dropbox_state")?.value) return done("Dropbox sign-in was cancelled or expired. Try again.");
  try {
    const res = await fetch("https://api.dropboxapi.com/oauth2/token", {
      method: "POST", cache: "no-store",
      body: new URLSearchParams({ code, grant_type: "authorization_code", redirect_uri: `${url.origin}/api/dropbox/callback`, client_id: process.env.DROPBOX_APP_KEY!, client_secret: process.env.DROPBOX_APP_SECRET! }),
    });
    const t = (await res.json()) as { refresh_token?: string; account_id?: string; error_description?: string };
    if (!t.refresh_token) throw new Error(t.error_description ?? `Dropbox said ${res.status}`);
    await adminDb().from("settings").upsert({ key: "dropbox_auth", value: { refresh_token: t.refresh_token, account_id: t.account_id ?? null, at: new Date().toISOString() }, updated_at: new Date().toISOString() });
    const r = await syncDropbox().catch((e) => (e as Error).message);
    return done(`Dropbox connected. ${r}.`);
  } catch (e) {
    return done(`Couldn't connect Dropbox: ${(e as Error).message}`);
  }
}
