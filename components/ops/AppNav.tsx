"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Home, CalendarDays, CalendarRange, LayoutGrid, MessageSquareText, Users, ScrollText, Package, BedDouble, HeartPulse, Printer, ListChecks, FolderOpen, Map as MapIcon, Footprints, Shirt, BellRing, Menu, X, Search, Plus, LogOut, ShieldCheck, LifeBuoy, BookOpen, Award, ClipboardCheck, ShowerHead } from "lucide-react";
import { AREA_LABEL, NAV, activeKey, groupsFor, quickAdd, tabsFor, type NavKey, type NavWho } from "@/lib/ops/nav";
import { searchIndex, type SearchHit } from "@/lib/ops/nav-actions";

const ICON: Record<NavKey, typeof Home> = {
  today: Home, tasks: ListChecks, posts: LayoutGrid, handoff: MessageSquareText, wellness: HeartPulse, tents: BedDouble, map: MapIcon,
  supplies: Package, records: FolderOpen, forms: Printer, schedule: CalendarDays, coverage: CalendarRange, team: Users, activity: ScrollText, admin: ShieldCheck, resources: LifeBuoy, guide: BookOpen, impact: Award, alerts: BellRing, rounds: Footprints, laundry: Shirt, towels: ShowerHead, items: ClipboardCheck,
};

/**
 * App navigation (2026-12-17, modeled on Surfdesk): phones get a bottom tab bar in thumb reach with
 * the person's four tabs plus Menu; computers get the same four in the top bar plus Menu. The Menu
 * sheet holds jump-to search, quick add and every page in groups.
 */
export default function AppNav({ who, pending, alerts = 0, signOut }: { who: NavWho; pending: number; alerts?: number; signOut: () => Promise<void> }) {
  const path = usePathname();
  const on = activeKey(path);
  const tabs = tabsFor(who);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => { setOpen(false); setQ(""); }, [path]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [open]);

  const loadHits = () => { if (hits === null) searchIndex().then(setHits).catch(() => setHits([])); };
  const openMenu = (focus = false) => { setOpen(true); loadHits(); if (focus) setTimeout(() => input.current?.focus(), 50); };

  const found = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    const pages = Object.values(NAV).filter((i) => groupsFor(who).some((g) => g.items.includes(i.key)) && i.label.toLowerCase().includes(t))
      .map((i) => ({ kind: "page" as const, label: i.label, sub: "Page", href: i.href }));
    const words = t.split(/\s+/);
    const rest = (hits ?? []).filter((h) => { const s = `${h.label} ${h.sub}`.toLowerCase(); return words.every((w) => s.includes(w)); });
    return [...pages, ...rest].slice(0, 30);
  }, [q, hits, who]);

  const badge = (k: NavKey) => k === "handoff" && pending > 0 ? <span className="badge">{pending}</span> : k === "alerts" && alerts > 0 ? <span className="badge">{alerts}</span> : null;

  return (
    <>
      <nav className="nav-desk" aria-label="Main">
        {tabs.map((k) => { const I = ICON[k]; return (
          <Link key={k} href={NAV[k].href} className={`nav${on === k ? " on" : ""}`}><I size={16} />{NAV[k].label}{badge(k)}</Link>
        ); })}
        <button type="button" className={`nav${open || (on && !tabs.includes(on)) ? " on" : ""}`} onClick={() => openMenu()} aria-expanded={open}>
          <Menu size={16} />Menu{(!tabs.includes("handoff") ? pending : 0) + alerts > 0 && <span className="badge">{(!tabs.includes("handoff") ? pending : 0) + alerts}</span>}
        </button>
      </nav>
      <button type="button" className="iconbtn" aria-label="Search beds and clients" onClick={() => openMenu(true)}><Search size={18} /></button>

      {mounted && createPortal(<>
      {/* At page level: the blurred top bar would otherwise pin these inside itself. */}
      <nav className="tabbar" aria-label="Main">
        {tabs.map((k) => { const I = ICON[k]; return (
          <Link key={k} href={NAV[k].href} className={`tab${on === k ? " on" : ""}`}><I size={22} /><span>{NAV[k].label}</span></Link>
        ); })}
        <button type="button" className={`tab${open || (on && !tabs.includes(on)) ? " on" : ""}`} onClick={() => openMenu()} aria-expanded={open}>
          <Menu size={22} /><span>Menu</span>{pending + alerts > 0 && <span className="badge dot">{pending + alerts}</span>}
        </button>
      </nav>

      {open && (
        <div className="sheet-back" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Menu" onClick={(e) => { e.stopPropagation(); if ((e.target as HTMLElement).closest("a")) setOpen(false); }}>
            <div className="menu-head">
              <label className="sheet-search"><Search size={18} />
                <input ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a bed, client or page" aria-label="Find a bed, client or page" autoComplete="off" />
              </label>
              <button type="button" className="iconbtn" aria-label="Close menu" onClick={() => setOpen(false)}><X size={20} /></button>
            </div>
            {q.trim() ? (
              <div className="sheet-hits">
                {hits === null && <p className="muted">Loading…</p>}
                {hits !== null && found.length === 0 && <p className="muted">Nothing found.</p>}
                {found.map((h, i) => (
                  <Link key={i} href={h.href} className="hit"><b>{h.label}</b><span className="muted">{h.sub}</span></Link>
                ))}
              </div>
            ) : (
              <>
                <div className="sheet-group"><h3><Plus size={14} />Quick add</h3>
                  <div className="chips">{quickAdd(who).map((a) => <Link key={a.href} href={a.href} className="chip">{a.label}</Link>)}</div>
                </div>
                {groupsFor(who).map((g) => (
                  <div key={g.title} className={`sheet-group area-${NAV[g.items[0]].area}`}><h3>{g.title}</h3>
                    <div className="tiles">{g.items.map((k) => { const I = ICON[k]; return (
                      <Link key={k} href={NAV[k].href} className={`tile${on === k ? " on" : ""}`}><I size={22} /><span>{NAV[k].label}</span>{badge(k)}</Link>
                    ); })}</div>
                  </div>
                ))}
                <form action={signOut} className="sheet-out"><button className="btn"><LogOut size={16} />Sign out</button></form>
              </>
            )}
          </div>
        </div>
      )}
      </>, document.body)}
    </>
  );
}

/**
 * Area bar under the top bar (owner, 2026-12-18: "dividers for each tab so staff know the difference"):
 * the section's colour, icon, "Area › Page" and one plain line on what the page is for.
 */
export function AreaBar() {
  const path = usePathname();
  const k = activeKey(path);
  useEffect(() => { document.documentElement.dataset.area = k ? NAV[k].area : "daily"; }, [k]);
  if (!k) return null;
  const item = NAV[k];
  const I = ICON[k];
  return (
    <div className={`areabar area-${item.area} no-print`}>
      <div className="areabar-in">
        <span className="areabar-ico" aria-hidden="true"><I size={15} strokeWidth={2} /></span>
        <span className="areabar-path"><span>{AREA_LABEL[item.area]}</span><span aria-hidden="true">/</span><b>{item.label}</b></span>
        <span className="areabar-hint">{item.hint}</span>
      </div>
    </div>
  );
}
