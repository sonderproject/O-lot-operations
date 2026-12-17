"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, CalendarDays, CalendarRange, LayoutGrid, MessageSquareText, Users, ScrollText, Package, Tent, HeartPulse, Printer, ListChecks, FolderOpen, Map as MapIcon } from "lucide-react";

export default function OpsNav({ admin, handoffs, pending }: { admin: boolean; handoffs: boolean; pending: number }) {
  const path = usePathname();
  const items = [
    { href: "/ops", label: "Today", icon: <Home size={16} /> },
    { href: "/ops/tasks", label: "Tasks", icon: <ListChecks size={16} /> },
    { href: "/ops/posts", label: "Posts", icon: <LayoutGrid size={16} /> },
    ...(handoffs ? [{ href: "/ops/handoff", label: "Handoff", icon: <MessageSquareText size={16} />, badge: pending }] : []),
    { href: "/ops/wellness", label: "Wellness", icon: <HeartPulse size={16} /> },
    { href: "/ops/tents", label: "Tents", icon: <Tent size={16} /> },
    { href: "/ops/tents/map", label: "Map", icon: <MapIcon size={16} /> },
    { href: "/ops/records", label: "Records", icon: <FolderOpen size={16} /> },
    { href: "/ops/schedule", label: "Schedule", icon: <CalendarDays size={16} /> },
    { href: "/ops/coverage", label: "Coverage", icon: <CalendarRange size={16} /> },
    { href: "/ops/supplies", label: "Supplies", icon: <Package size={16} /> },
    { href: "/ops/forms", label: "Forms", icon: <Printer size={16} /> },
    ...(admin ? [{ href: "/ops/team", label: "Team", icon: <Users size={16} /> }, { href: "/ops/activity", label: "Activity", icon: <ScrollText size={16} /> }] : []),
  ];
  return (
    <>
      {items.map((i) => {
        const on = i.href === "/ops" ? path === "/ops" : i.href === "/ops/tents" ? path.startsWith(i.href) && !path.startsWith("/ops/tents/map") : path.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} className={`nav${on ? " on" : ""}`}>
            {i.icon}{i.label}{!!i.badge && <span className="badge">{i.badge}</span>}
          </Link>
        );
      })}
    </>
  );
}
