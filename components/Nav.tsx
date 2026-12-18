"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { doSignOut } from "@/app/actions/auth";

const links = [
  ["/", "Overview"],
  ["/studio", "Campaign Studio"],
  ["/campaigns", "Campaigns"],
  ["/live", "Live posts"],
  ["/leaderboard", "Leaderboard"],
  ["/shortlists", "Shortlists"],
  ["/accounts", "Watchlist"],
  ["/planner", "Planner"],
  ["/niches", "Niches"],
  ["/cost", "Cost"],
  ["/settings", "Settings"],
];
export function Nav({
  email,
  search,
}: {
  email: string;
  search?: React.ReactNode;
}) {
  const path = usePathname();
  return (
    <header className="border-b border-line-soft bg-white">
      <div className="mx-auto max-w-[1440px] px-4 md:px-8">
        <div className="flex flex-wrap items-center gap-4 py-4">
          <Link href="/" className="mr-auto text-lg font-bold tracking-tight">
            virality.studio{" "}
            <span className="hidden text-xs font-normal text-muted sm:inline">
              by Atomik Growth
            </span>
          </Link>
          <div className="w-52 max-w-full hidden sm:block">{search}</div>
          <span className="hidden text-xs text-muted lg:block">{email}</span>
          <form action={doSignOut}>
            <button className="rounded-md border border-line px-3 py-2 text-xs hover:bg-surface-2">
              Sign out
            </button>
          </form>
        </div>
        <nav
          aria-label="Workspace"
          className="site-nav scroll-thin flex gap-6 overflow-x-auto whitespace-nowrap"
        >
          {links.map(([href, label]) => {
            const active = path === href || path.startsWith(href + "/");
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className="border-b-2 border-transparent py-3 text-[13px] font-medium text-muted hover:text-fg"
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
