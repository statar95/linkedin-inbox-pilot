import type { Metadata } from "next";
import Link from "next/link";
import { hasClaude, hasSupabase, hasUnipile } from "@/lib/config";
import "./globals.css";

export const metadata: Metadata = {
  title: "Inbox Pilot",
  description: "A keyboard-driven LinkedIn DM inbox with Claude drafts.",
};

function ModeBadges() {
  const badges = [
    !hasSupabase() && "local file store",
    !hasClaude() && "canned drafts",
    !hasUnipile() && "sends simulated",
  ].filter(Boolean) as string[];
  if (!badges.length) return null;
  return (
    <span className="flex gap-1.5">
      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-300">mock mode</span>
      {badges.map((b) => (
        <span key={b} className="rounded bg-neutral-800 px-1.5 py-0.5 text-[11px] text-neutral-400">
          {b}
        </span>
      ))}
    </span>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex h-screen flex-col">
        <header className="flex items-center gap-6 border-b border-neutral-800 px-5 py-2.5 text-sm">
          <Link href="/" className="font-semibold tracking-tight text-neutral-100">
            Inbox Pilot
          </Link>
          <nav className="flex gap-4 text-neutral-400">
            <Link href="/" className="hover:text-neutral-100">Inbox</Link>
            <Link href="/rules" className="hover:text-neutral-100">Rules</Link>
            <Link href="/activity" className="hover:text-neutral-100">Activity</Link>
          </nav>
          <div className="ml-auto">
            <ModeBadges />
          </div>
        </header>
        <main className="min-h-0 flex-1">{children}</main>
      </body>
    </html>
  );
}
