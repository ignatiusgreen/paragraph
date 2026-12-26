import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/supabase/server";

// Handles the link in the sign-in email (the 6-digit code is the other option).
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const supabase = await db();
  let error: { message: string } | null = null;
  if (code) ({ error } = await supabase.auth.exchangeCodeForSession(code));
  else if (tokenHash) ({ error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" }));
  else error = { message: "missing" };
  const to = (path: string) => NextResponse.redirect(new URL(path, url.origin));
  if (error) return to("/login?error=" + encodeURIComponent("That sign-in link didn't work here. Enter your email to get a new code, and type the code in instead."));
  // Budget-only logins go straight to their budgets.
  const { data } = await supabase.from("members").select("role").limit(1);
  if (!data?.length) { await supabase.auth.signOut(); return to("/login?error=" + encodeURIComponent("That account isn't on the access list.")); }
  return to(data[0].role === "budget" ? "/budget" : "/");
}
