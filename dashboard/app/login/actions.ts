"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/supabase/server";
import { adminDb } from "@/lib/supabase/admin";
import { headers } from "next/headers";
import { appUrl, hasServiceKey } from "@/lib/integrations";

/** The address this request came in on, e.g. https://prodbudget.paragraphfilms.com. */
async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return appUrl();
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

const back = (msg: string, email?: string): never =>
  redirect(`/login?${email ? `email=${encodeURIComponent(email)}&` : ""}error=${encodeURIComponent(msg)}`);

/** Only people in the members table get in; the database enforces it, this just gives a clear message. */
async function finish() {
  const supabase = await db();
  // Each person can read their own row of the list: its role says where they go.
  const { data } = await supabase.from("members").select("email,role").limit(1);
  if (!data?.length) {
    await supabase.auth.signOut();
    back("That account isn't on the access list for this dashboard.");
  }
  redirect(data?.[0]?.role === "budget" ? "/budget" : "/");
}

export async function passwordSignIn(form: FormData) {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const supabase = await db();
  const { error } = await supabase.auth.signInWithPassword({ email, password: String(form.get("password") ?? "") });
  if (error) back(/invalid login/i.test(error.message) ? "Wrong email or password." : `Couldn't sign in: ${error.message}`);
  await finish();
}

export async function sendCode(form: FormData) {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!email) back("Enter your email first.");
  // The first code request creates the login, but only for emails on the access list.
  let allowed = false;
  if (hasServiceKey()) {
    const { data } = await adminDb().from("members").select("email").ilike("email", email).maybeSingle();
    if (!data) back("That email isn't on the access list for this dashboard.");
    allowed = true;
  }
  // A first-time person gets their login made here, already confirmed. Otherwise the first email is a
  // "confirm your signup" link with no code in it.
  if (allowed) {
    const { error } = await adminDb().auth.admin.createUser({ email, email_confirm: true });
    if (error && !/already|registered|exists/i.test(error.message)) back(`Couldn't set up the login: ${error.message}`, email);
  }
  const supabase = await db();
  // The link in the email must come back to the same address the person is on (prodbudget or the dashboard):
  // the sign-in is tied to this browser's cookies for that address.
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: allowed, emailRedirectTo: `${await origin()}/auth/callback` } });
  if (error) back(/signups not allowed|not found/i.test(error.message) ? "No login exists for that email."
    : /rate limit/i.test(error.message) ? "Too many sign-in emails have gone out in the last hour. Please try again in about an hour, or use the code from an email you already got." : error.message, email);
  redirect(`/login?email=${encodeURIComponent(email)}&sent=1`);
}

export async function verifyCode(form: FormData) {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const supabase = await db();
  const { error } = await supabase.auth.verifyOtp({ email, token: String(form.get("code") ?? "").replace(/\s/g, ""), type: "email" });
  if (error) redirect(`/login?email=${encodeURIComponent(email)}&sent=1&error=${encodeURIComponent("That code didn't work. Try again or send a new one.")}`);
  await finish();
}
