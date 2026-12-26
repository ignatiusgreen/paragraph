import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { MobileMenu, NavLinks, UserMenu } from "@/components/Nav";
import { Flash } from "@/components/Flash";
import { PortalMenu } from "@/components/PortalMenu";
import { PrivacyToggle, TzCookie } from "@/components/client";
import { getAccess, getMe, getProjects, getTodos, getTz } from "@/lib/data";
import { Glyph } from "@/components/Icon";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [me, store, tz, todos, projects] = await Promise.all([getMe(), cookies(), getTz(), getTodos(), getProjects()]);
  // A budget-only login belongs in the budget portal.
  if (!me && (await getAccess())?.role === "budget") redirect("/budget");
  if (!me) redirect("/login?error=" + encodeURIComponent("That account isn't on the access list for this dashboard."));
  const flash = store.get("flash")?.value;
  const counts = { todos: todos.filter((t) => !t.done && t.urgent).length };
  // Each project section's tab has a menu of its active projects, A to Z.
  const navProjects = projects.map(({ id, title, kind }) => ({ id, title, kind })).sort((a, b) => a.title.localeCompare(b.title));
  const logo = (
    <>
      <PortalMenu current="dashboard" />
      <Link href="/" className="home-tri" aria-label="Dashboard home" title="Dashboard home">
        <Glyph name="dashboard" />
      </Link>
    </>
  );
  return (
    <div className="shell">
      <TzCookie current={store.get("tz")?.value ?? ""} />
      {/* Changes on every server render, so a form can tell whether the page really refreshed after a save. */}
      <span id="rendered-at" hidden data-t={`${Date.now()}-${Math.random().toString(36).slice(2, 8)}`} />
      <header className="topbar">
        <div className="topbar-in">
          <div className="topbar-row">{logo}</div>
          <nav className="tabs" aria-label="Sections"><NavLinks counts={counts} projects={navProjects} /></nav>
          <PrivacyToggle hidden={store.get("hide_money")?.value === "1"} />
          <UserMenu name={me.name ?? me.email} />
          <MobileMenu counts={counts} name={me.name ?? me.email} />
        </div>
      </header>
      <main className="main" id="main">
        <div className="wrap">
          {flash ? <Flash message={flash} /> : null}
          {children}
        </div>
      </main>
    </div>
  );
}
