import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { NextResponse, type NextRequest } from "next/server";
import { getMe } from "@/lib/data";
import { adminDb } from "@/lib/supabase/admin";
import { dropboxFile } from "@/lib/instagram";

// Hands the Instagram editor an image it can draw on a canvas: a Dropbox file waiting On deck, or a picture from a link.
export const maxDuration = 30;
const MAX = 30 * 1024 * 1024;

function privateAddress(ip: string) {
  if (ip.includes(":")) return /^(::1?$|fc|fd|fe80|::ffff:(10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01]))\.)/i.test(ip);
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

export async function GET(req: NextRequest) {
  if (!(await getMe())) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const q = req.nextUrl.searchParams;
  try {
    if (q.get("inbox")) {
      const { data } = await adminDb().from("ig_posts").select("source_ref").eq("id", q.get("inbox")!).eq("source", "dropbox").maybeSingle();
      if (!data?.source_ref) return NextResponse.json({ error: "Not found" }, { status: 404 });
      const r = await dropboxFile(data.source_ref, q.get("thumb") === "1");
      return new NextResponse(r.body, { headers: { "content-type": r.headers.get("content-type")?.startsWith("image/") ? r.headers.get("content-type")! : "image/jpeg", "cache-control": "private, max-age=3600" } });
    }
    const raw = q.get("url") ?? "";
    let u: URL;
    try { u = new URL(raw); } catch { return NextResponse.json({ error: "That isn't a link" }, { status: 400 }); }
    // Follow up to 4 redirects by hand, checking every hop, so the server never reaches into a private network.
    let r: Response | null = null;
    for (let hop = 0; hop < 5; hop++) {
      if (!/^https?:$/.test(u.protocol)) return NextResponse.json({ error: "Only web links work" }, { status: 400 });
      const host = u.hostname.replace(/^\[|\]$/g, "");
      const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
      if (!ips.length || ips.some(privateAddress)) return NextResponse.json({ error: "That address isn't allowed" }, { status: 400 });
      r = await fetch(u, { redirect: "manual", cache: "no-store", headers: { "user-agent": "Mozilla/5.0 (Macintosh) ParagraphDashboard/1.0", accept: "image/*" }, signal: AbortSignal.timeout(20000) });
      const next = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
      if (!next) break;
      u = new URL(next, u);
    }
    if (!r) return NextResponse.json({ error: "No answer" }, { status: 400 });
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok) return NextResponse.json({ error: `The site said ${r.status}` }, { status: 400 });
    if (!type.startsWith("image/")) return NextResponse.json({ error: "That link isn't an image" }, { status: 400 });
    const buf = await r.arrayBuffer();
    if (buf.byteLength > MAX) return NextResponse.json({ error: "That image is over 30 MB" }, { status: 400 });
    return new NextResponse(buf, { headers: { "content-type": type, "cache-control": "private, max-age=3600" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
