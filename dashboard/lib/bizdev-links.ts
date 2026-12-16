// The links on New Biz → Links + files, shared by the dashboard panel and the assistant tools (MCP and REST), so both
// read and write the same record with the same rules. They live in the `settings` row "bizdev_links" as a list of
// { label, url }. The panel's files ("bizdev_files") and Drive folder ("bizdev_files_folder") are separate rows and are
// never touched here. No imports on purpose: the tests load this file directly.

export type BizLink = { label: string; url: string };
/** The calls this module makes, so both the signed-in client and the admin client fit. */
type Db = { from: (table: string) => any };
export const BIZDEV_LINKS_KEY = "bizdev_links";
export const MAX_LINKS = 100;
export const MAX_LABEL = 200;

/** A web address as typed or pasted: a missing "https://" is filled in. Returns null when it isn't one. */
export function normalizeUrl(raw: string): string | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) return null;
  return url.href;
}

export async function readBizLinks(sb: Db): Promise<BizLink[]> {
  const { data, error } = await sb.from("settings").select("value").eq("key", BIZDEV_LINKS_KEY).maybeSingle();
  if (error) throw new Error(error.message);
  const list = Array.isArray(data?.value) ? data.value : [];
  return list.filter((l: unknown): l is BizLink => !!l && typeof (l as BizLink).url === "string").map((l: BizLink) => ({ label: typeof l.label === "string" ? l.label : "", url: l.url }));
}

async function writeBizLinks(sb: Db, links: BizLink[]): Promise<string | undefined> {
  const { error } = await sb.from("settings").upsert({ key: BIZDEV_LINKS_KEY, value: links, updated_at: new Date().toISOString() });
  return error?.message;
}

type Result = { links?: BizLink[]; link?: BizLink; error?: string };

/** Add a link at the end of the list. Without a label the panel shows the site's name. */
export async function addBizLink(sb: Db, rawUrl: string, label = ""): Promise<Result> {
  const url = normalizeUrl(rawUrl);
  if (!url) return { error: "That doesn't look like a web address." };
  const links = await readBizLinks(sb);
  if (links.some((l) => l.url === url)) return { error: "That link is already on the list." };
  if (links.length >= MAX_LINKS) return { error: `There are already ${MAX_LINKS} links here.` };
  const link = { label: String(label ?? "").trim().slice(0, MAX_LABEL), url };
  const next = [...links, link];
  const error = await writeBizLinks(sb, next);
  return error ? { error } : { links: next, link };
}

/** Change a link's name and/or address, found by its current address. It keeps its place in the list. */
export async function updateBizLink(sb: Db, currentUrl: string, change: { url?: string; label?: string }): Promise<Result> {
  const links = await readBizLinks(sb);
  const at = links.findIndex((l) => l.url === (normalizeUrl(currentUrl) ?? currentUrl));
  if (at === -1) return { error: "No link on the New Biz list has that address. List the links to see them." };
  let url = links[at].url;
  if (change.url !== undefined) {
    const next = normalizeUrl(change.url);
    if (!next) return { error: "The new address doesn't look like a web address." };
    if (next !== url && links.some((l) => l.url === next)) return { error: "That link is already on the list." };
    url = next;
  }
  const label = change.label !== undefined ? String(change.label ?? "").trim().slice(0, MAX_LABEL) : links[at].label;
  const link = { label, url };
  const next = links.map((l, i) => (i === at ? link : l));
  const error = await writeBizLinks(sb, next);
  return error ? { error } : { links: next, link };
}

/** Take a link off the list, found by its address. */
export async function removeBizLink(sb: Db, currentUrl: string): Promise<Result> {
  const links = await readBizLinks(sb);
  const next = links.filter((l) => l.url !== currentUrl);
  if (next.length === links.length) return { error: "That link isn't on the list." };
  const error = await writeBizLinks(sb, next);
  return error ? { error } : { links: next };
}
