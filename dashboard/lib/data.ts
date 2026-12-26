import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { db } from "./supabase/server";
import { DEFAULT_TZ } from "./format";
import type { Client, Project, Section, Todo, Event, Note, TimelineItem } from "./types";

/**
 * The signed-in member, or null. The middleware has already verified the sign-in with Supabase on this same request,
 * so this doesn't ask again: it reads the email from the session token only to know which row to look for. The lookup
 * itself is what grants access: the database checks the token's signature and only shows the members table to members.
 */
const getSignedIn = async () => {
  const supabase = await db();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  let email: string | undefined;
  try { email = token ? JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")).email : undefined; } catch { /* not a token */ }
  if (!email) return null;
  const { data: member } = await supabase.from("members").select("*").ilike("email", email).maybeSingle();
  return (member as Member | null) ?? null;
};
type Member = { email: string; name: string | null; role?: "full" | "budget" };

/** The signed-in person, if they are on the access list: a full member, or a budget-only login. */
export const getAccess = cache(async () => getSignedIn());

/** A full member of the dashboard. Budget-only logins get null here, so every dashboard page and action turns them away. */
export const getMe = cache(async () => {
  const me = await getAccess();
  return me && (me.role ?? "full") === "full" ? me : null;
});

/** The viewer's time zone (set by the browser in a cookie). */
export async function getTz() {
  const tz = (await cookies()).get("tz")?.value;
  try {
    if (tz) { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return tz; }
  } catch { /* bad cookie */ }
  return DEFAULT_TZ;
}

export const getSettings = cache(async () => {
  const supabase = await db();
  const { data } = await supabase.from("settings").select("key,value");
  const m: Record<string, unknown> = {};
  for (const r of data ?? []) m[r.key] = r.value;
  return m;
});

export const getSection = cache(async (key: string) => {
  const supabase = await db();
  const { data } = await supabase.from("sections").select("*").eq("key", key).maybeSingle();
  return (data as Section | null) ?? null;
});

export const getProjects = cache(async () => {
  const supabase = await db();
  const { data } = await supabase.from("projects").select("*").eq("archived", false).order("created_at");
  return (data ?? []) as Project[];
});

export const getClients = cache(async () => {
  const supabase = await db();
  const { data } = await supabase.from("clients").select("*").order("name");
  return (data ?? []) as Client[];
});

export const getTodos = cache(async () => {
  const supabase = await db();
  const { data } = await supabase.from("todos").select("*").order("due_date", { nullsFirst: false }).order("created_at");
  return (data ?? []) as Todo[];
});

export const getEvents = cache(async (from: string, to: string) => {
  const supabase = await db();
  const { data } = await supabase.from("events").select("*").gte("date", from).lte("date", to).order("date").order("start_time", { nullsFirst: true });
  return (data ?? []) as Event[];
});

export const getNotes = cache(async () => {
  const supabase = await db();
  const { data } = await supabase.from("notes").select("*").order("noted_on", { ascending: false }).order("created_at", { ascending: false });
  return (data ?? []) as Note[];
});

/** Project notes from the last 30 days, for the home page's activity scores. */
export const getRecentNoteStamps = cache(async (since: string) => {
  const supabase = await db();
  const { data } = await supabase.from("notes").select("project_id,created_at").not("project_id", "is", null).gte("created_at", since);
  return (data ?? []) as { project_id: string | null; created_at: string }[];
});

export async function rows<T>(table: string, order = "created_at", ascending = true) {
  const supabase = await db();
  const { data } = await supabase.from(table).select("*").order(order, { ascending });
  return (data ?? []) as T[];
}

/** Timeline bars that belong to to-dos, keyed by to-do id (loaded once per request). */
export const getTodoBars = cache(async () => {
  const supabase = await db();
  const { data } = await supabase.from("timeline_items").select("*").not("todo_id", "is", null);
  return new Map(((data ?? []) as TimelineItem[]).map((i) => [i.todo_id as string, i]));
});
