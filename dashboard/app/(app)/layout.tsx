import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { MobileMenu, NavLinks, UserMenu } from "@/components/Nav";
import { Flash } from "@/components/Flash";
import { PrivacyToggle, TzCookie } from "@/components/client";
import { getMe, getProjects, getTodos, getTz } from "@/lib/data";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [me, store, tz, todos, projects] = await Promise.all([getMe(), cookies(), getTz(), getTodos(), getProjects()]);
  if (!me) redirect("/login?error=" + encodeURIComponent("That account isn't on the access list for this dashboard."));
  const flash = store.get("flash")?.value;
  const counts = { todos: todos.filter((t) => !t.done && t.urgent).length };
  // Each project section's tab has a menu of its active projects, A to Z.
  const navProjects = projects.map(({ id, title, kind }) => ({ id, title, kind })).sort((a, b) => a.title.localeCompare(b.title));
  const logo = (
    <Link href="/" aria-label="Paragraph — Dashboard">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-plus.png" alt="Paragraph +" width={162} height={40} />
    </Link>
  );
  return (
    <div className="shell">
      <TzCookie current={store.get("tz")?.value ?? ""} />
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
