import Link from "next/link";
import type { TentCounts } from "@/lib/ops/tent-state";

/** Available out of total, plus occupied / offline / clean-out / replacement. Each number opens that list. */
export default function TentSummary({ site, c, name }: { site: string; c: TentCounts; name?: string }) {
  const to = (show?: string) => `/ops/tents?site=${site}${show ? `&show=${show}` : ""}`;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <Link href={to("vacant")} className="avail" style={{ color: "inherit" }}>
        {name && <span className="muted" style={{ fontSize: ".85rem" }}>{name}</span>}
        <span><b>{c.ready}</b> of {c.total} tents available</span>
      </Link>
      <div className="stats">
        <Link href={to()}><b>{c.occupied}</b><span>occupied</span></Link>
        <Link href={to("cleanout")}><b className={c.cleanout ? "warn-n" : ""}>{c.cleanout}</b><span>need clean-out</span></Link>
        <Link href={to("replacement")}><b className={c.replacement ? "warn-n" : ""}>{c.replacement}</b><span>need replacing</span></Link>
        <Link href={to("offline")}><b>{c.offline}</b><span>offline</span></Link>
      </div>
      <span className="muted" style={{ fontSize: ".8rem" }}>{c.people} {c.people === 1 ? "person" : "people"} enrolled</span>
    </div>
  );
}
