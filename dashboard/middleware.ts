import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/auth", "/api/cron", "/api/mcp", "/api/agent"];
// Legal pages need no sign-in. They return 404 by themselves until LEGAL_PAGES_LIVE is set.
const PUBLIC_EXACT = ["/privacy", "/terms"];

// prodbudget.paragraphfilms.com serves the production budget portal (app/budget) from this same app.
const BUDGET_HOST = /^prodbudg(et)?\./i;
// The dashboard moved from dashboard.paragraphfilms.com to dash.paragraphfilms.com.
const OLD_HOST = /^dashboard\.paragraphfilms\.com$/i;
const PASS = ["/budget", "/login", "/auth", "/api", "/_next", "/privacy", "/terms"];

// vids.paragraphfilms.com is the video portal. The portal itself lives on the main website
// (paragraphfilms.com/videos, with the archive password), so this host just passes every request through to it.
const VIDS_HOST = /^vids\./i;
const SITE = "https://www.paragraphfilms.com";

export async function middleware(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  if (VIDS_HOST.test(host)) {
    const p = request.nextUrl.pathname;
    return NextResponse.rewrite(new URL((p === "/" ? "/videos" : p) + request.nextUrl.search, SITE));
  }
  const budgetHost = BUDGET_HOST.test(host);
  const p0 = request.nextUrl.pathname;
  // Old address: once NEXT_PUBLIC_APP_URL names dash.paragraphfilms.com, pages on dashboard.* move there. API calls
  // (cron, MCP, OAuth callbacks) are left alone so nothing set up against the old address breaks.
  if (OLD_HOST.test(host) && !p0.startsWith("/api/")) {
    const target = process.env.NEXT_PUBLIC_APP_URL ? new URL(process.env.NEXT_PUBLIC_APP_URL) : null;
    if (target && target.host !== host && /^dash\./i.test(target.host)) {
      const to = request.nextUrl.clone();
      to.protocol = target.protocol; to.host = target.host; to.port = "";
      return NextResponse.redirect(to, 308);
    }
  }
  let rewriteTo: URL | null = null;
  if (budgetHost && !PASS.some((x) => p0 === x || p0.startsWith(x + "/"))) {
    // "/" and anything else on the budget host lands in the portal; the dashboard's own pages stay on the dashboard host.
    rewriteTo = request.nextUrl.clone();
    rewriteTo.pathname = "/budget";
  }
  let response = rewriteTo ? NextResponse.rewrite(rewriteTo, { request }) : NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = rewriteTo ? NextResponse.rewrite(rewriteTo, { request }) : NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );
  // Verify the sign-in (and refresh it when it is about to expire). getClaims checks the token's signature locally
  // when the project's keys allow it, and otherwise asks Supabase, exactly as getUser does.
  let user: unknown = null;
  try {
    const { data: claims } = await supabase.auth.getClaims();
    user = claims?.claims?.sub ? claims.claims : null;
  } catch { /* fall through to the direct check */ }
  // If the quick check found nothing, ask Supabase directly before turning anyone away.
  if (!user) user = (await supabase.auth.getUser()).data.user;
  const path = request.nextUrl.pathname;
  if (!user && !PUBLIC.some((p) => path.startsWith(p)) && !PUBLIC_EXACT.includes(path)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.png$|.*\\.svg$|.*\\.webp$|manifest.webmanifest|sw.js).*)"],
};
