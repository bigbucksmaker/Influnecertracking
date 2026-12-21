"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { doSignOut } from "@/app/actions/auth";
const groups = [
  [
    "Creators",
    ["/leaderboard", "Creator directory"],
    ["/accounts", "Watchlist"],
    ["/shortlists", "Shortlists"],
    ["/niches", "Niches"],
  ],
  [
    "Campaigns",
    ["/campaigns", "All campaigns"],
    ["/live", "Live posts"],
    ["/planner", "Budget planner"],
  ],
] as const;
export function Nav({
  email,
  search,
}: {
  email: string;
  search?: React.ReactNode;
}) {
  const path = usePathname(),
    ref = useRef<HTMLElement>(null);
  useEffect(() => {
    function close(e?: Event) {
      ref.current?.querySelectorAll("details[open]").forEach((d) => {
        if (e?.target instanceof Node && d.contains(e.target)) return;
        d.removeAttribute("open");
      });
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        const summary = ref.current?.querySelector<HTMLElement>(
          "details[open] summary",
        );
        close();
        summary?.focus();
      }
    }
    close();
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
      document.removeEventListener("keydown", key);
    };
  }, [path]);
  const active = (url: string) => path === url || path.startsWith(url + "/");
  return (
    <header ref={ref} className="mast">
      <Link className="wordmark" href="/">
        virality.studio<small>by Atomik Growth</small>
      </Link>
      <nav aria-label="Workspace">
        <Link aria-current={path === "/" ? "page" : undefined} href="/">
          Overview
        </Link>
        {groups.map(([label, ...items]) => (
          <details key={label}>
            <summary
              data-active={
                items.some(([url]) => active(url)) ||
                (label === "Creators" && path.startsWith("/influencer/"))
              }
            >
              {label}
            </summary>
            <div>
              {items.map(([url, title]) => (
                <Link
                  aria-current={active(url) ? "page" : undefined}
                  key={url}
                  href={url}
                >
                  {title}
                </Link>
              ))}
            </div>
          </details>
        ))}
        <Link
          aria-current={active("/studio") ? "page" : undefined}
          href="/studio"
        >
          Studio
        </Link>
      </nav>
      <div className="quick">{search}</div>
      <details className="identity">
        <summary aria-label="Workspace settings and sign out">
          {email.slice(0, 1).toUpperCase() || "A"}
        </summary>
        <div>
          <small>{email}</small>
          <Link href="/settings">Settings</Link>
          <Link href="/settings/integrations">Integrations</Link>
          <Link href="/cost">Cost tracking</Link>
          <form action={doSignOut}>
            <button>Sign out</button>
          </form>
        </div>
      </details>
      <Link href="/studio" className="action">
        Campaign Studio <span aria-hidden>↗</span>
      </Link>
    </header>
  );
}
