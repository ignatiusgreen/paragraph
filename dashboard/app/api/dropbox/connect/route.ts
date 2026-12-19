import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getMe } from "@/lib/data";
import { dropboxConfigured } from "@/lib/instagram";

// Connect the Dropbox account whose folder feeds Instagram "On deck" (read-only access to files).
export async function GET(req: Request) {
  if (!(await getMe())) return NextResponse.redirect(new URL("/login", req.url));
  if (!dropboxConfigured()) return NextResponse.redirect(new URL("/settings", req.url));
  const state = randomBytes(16).toString("hex");
  const origin = new URL(req.url).origin;
  const auth = new URL("https://www.dropbox.com/oauth2/authorize");
  auth.search = new URLSearchParams({
    client_id: process.env.DROPBOX_APP_KEY!, response_type: "code", token_access_type: "offline", state,
    redirect_uri: `${origin}/api/dropbox/callback`, scope: "files.metadata.read files.content.read account_info.read",
  }).toString();
  const res = NextResponse.redirect(auth);
  res.cookies.set("dropbox_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/" });
  return res;
}
