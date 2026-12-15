"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, FileText, Bell, FolderOpen, Inbox, Users } from "lucide-react";

type Item = { href: string; label: string; icon: React.ReactNode; badge?: number };

export default function Nav({ admin, unread, queue }: { admin: boolean; unread: number; queue: number }) {
  const path = usePathname();
  const items: Item[] = [
    { href: "/", label: "Home", icon: <Home size={16} /> },
    { href: "/forms", label: "Forms", icon: <FileText size={16} /> },
    { href: "/notices", label: "Notices", icon: <Bell size={16} />, badge: unread },
    { href: "/resources", label: "Resources", icon: <FolderOpen size={16} /> },
    { href: "/submissions", label: admin ? "Queue" : "My submissions", icon: <Inbox size={16} />, badge: admin ? queue : 0 },
    ...(admin ? [{ href: "/team", label: "Team", icon: <Users size={16} /> }] : []),
  ];
  return (
    <>
      {items.map((i) => {
        const on = i.href === "/" ? path === "/" : path.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} className={`nav${on ? " on" : ""}`}>
            {i.icon}{i.label}{!!i.badge && <span className="badge">{i.badge}</span>}
          </Link>
        );
      })}
    </>
  );
}
