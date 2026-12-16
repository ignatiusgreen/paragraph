import "server-only";
import { adminDb } from "./supabase/admin";

// Marketing numbers pulled in each day by the cron, for the channels whose keys are set in Vercel.

/** The public site's Vercel Web Analytics: a Vercel token and the site's project id (plus the team id for a team project). */
export const websiteConfigured = () => !!process.env.VERCEL_ANALYTICS_TOKEN && !!process.env.VERCEL_SITE_PROJECT_ID;
/** Instagram: a long-lived token for the business or creator account, and that account's id. */
export const instagramConfigured = () => !!process.env.INSTAGRAM_ACCESS_TOKEN && !!process.env.INSTAGRAM_USER_ID;
/** LinkedIn company page: a token from an app approved for the Community Management API, and the page's organization id. */
export const linkedinConfigured = () => !!process.env.LINKEDIN_ACCESS_TOKEN && !!process.env.LINKEDIN_ORG_ID;
export const anyMetricsConfigured = () => websiteConfigured() || instagramConfigured() || linkedinConfigured();

type Row = { channel: string; metric: string; value: number; recorded_on: string };
const day = (d: Date) => d.toISOString().slice(0, 10);
const yesterday = () => day(new Date(Date.now() - 86400000));
async function getJson(url: string, headers: Record<string, string> = {}) {
  const r = await fetch(url, { headers, cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(j)?.slice(0, 200)}`);
  return j;
}

/** Visitors and page views per day for the last 30 days, so a missed day fills itself in. */
async function website(): Promise<Row[]> {
  const q = new URLSearchParams({ projectId: process.env.VERCEL_SITE_PROJECT_ID!, by: "day", since: day(new Date(Date.now() - 30 * 86400000)), until: yesterday() });
  if (process.env.VERCEL_TEAM_ID) q.set("teamId", process.env.VERCEL_TEAM_ID);
  const j = await getJson(`https://api.vercel.com/v1/query/web-analytics/visits/aggregate?${q}`, { authorization: `Bearer ${process.env.VERCEL_ANALYTICS_TOKEN}` });
  return (j.data ?? []).flatMap((x: { timestamp: string; visitors?: number; pageviews?: number }) => {
    const recorded_on = String(x.timestamp).slice(0, 10);
    return [{ channel: "website", metric: "visitors", value: x.visitors ?? 0, recorded_on }, { channel: "website", metric: "pageviews", value: x.pageviews ?? 0, recorded_on }];
  });
}

/** Followers today and yesterday's reach. Tokens from "Instagram Login" (they start with IG) use graph.instagram.com. */
async function instagram(): Promise<Row[]> {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN!, id = process.env.INSTAGRAM_USER_ID!;
  const host = token.startsWith("IG") ? "https://graph.instagram.com/v24.0" : "https://graph.facebook.com/v24.0";
  const rows: Row[] = [];
  const me = await getJson(`${host}/${id}?fields=followers_count,media_count&access_token=${encodeURIComponent(token)}`);
  if (me.followers_count != null) rows.push({ channel: "instagram", metric: "followers", value: me.followers_count, recorded_on: day(new Date()) });
  try {
    const y = yesterday(), since = Math.floor(Date.parse(`${y}T00:00:00Z`) / 1000);
    const ins = await getJson(`${host}/${id}/insights?metric=reach&period=day&metric_type=total_value&since=${since}&until=${since + 86400}&access_token=${encodeURIComponent(token)}`);
    const reach = ins?.data?.find((d: { name: string }) => d.name === "reach")?.total_value?.value;
    if (reach != null) rows.push({ channel: "instagram", metric: "reach", value: reach, recorded_on: y });
  } catch { /* reach needs the insights permission; followers still count */ }
  return rows;
}

/** Followers today and yesterday's impressions on the company page's posts. */
async function linkedin(): Promise<Row[]> {
  const urn = `urn:li:organization:${process.env.LINKEDIN_ORG_ID}`;
  const h = { authorization: `Bearer ${process.env.LINKEDIN_ACCESS_TOKEN}`, "LinkedIn-Version": process.env.LINKEDIN_VERSION || "202611", "X-Restli-Protocol-Version": "2.0.0" };
  const rows: Row[] = [];
  const size = await getJson(`https://api.linkedin.com/rest/networkSizes/${encodeURIComponent(urn)}?edgeType=COMPANY_FOLLOWED_BY_COMPANY`, h);
  if (size.firstDegreeSize != null) rows.push({ channel: "linkedin", metric: "followers", value: size.firstDegreeSize, recorded_on: day(new Date()) });
  try {
    const y = yesterday(), start = Date.parse(`${y}T00:00:00Z`);
    const stats = await getJson(`https://api.linkedin.com/rest/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encodeURIComponent(urn)}&timeIntervals=(timeRange:(start:${start},end:${start + 86400000}),timeGranularityType:DAY)`, h);
    const impressions = (stats.elements ?? []).reduce((n: number, e: { totalShareStatistics?: { impressionCount?: number } }) => n + (e.totalShareStatistics?.impressionCount ?? 0), 0);
    rows.push({ channel: "linkedin", metric: "impressions", value: impressions, recorded_on: y });
  } catch { /* followers still count */ }
  return rows;
}

/** Record the numbers for every channel that has keys. Returns how many were recorded and what failed. */
export async function snapshotMetrics() {
  const jobs: [string, boolean, () => Promise<Row[]>][] = [["Website", websiteConfigured(), website], ["Instagram", instagramConfigured(), instagram], ["LinkedIn", linkedinConfigured(), linkedin]];
  const rows: Row[] = [], failed: string[] = [];
  for (const [name, on, job] of jobs) {
    if (!on) continue;
    try { rows.push(...(await job())); } catch (e) { failed.push(`${name} (${(e as Error).message})`); }
  }
  if (rows.length) await adminDb().from("metrics").upsert(rows.map((r) => ({ ...r, source: "api" })), { onConflict: "channel,metric,recorded_on" });
  return { count: rows.length, failed };
}
