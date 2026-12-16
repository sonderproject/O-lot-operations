import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SHIFT_LABEL, dayLabel, nextShift, prevShift, type ShiftNo } from "@/lib/ops/time";

/** "‹  Wed, Dec 16 · 2nd shift  ›" with links to the shifts before and after. */
export default function ShiftSwitch({ base, day, shift, now }: { base: string; day: string; shift: ShiftNo; now: { day: string; shift: ShiftNo } }) {
  const p = prevShift(day, shift), n = nextShift(day, shift);
  const href = (d: string, s: number) => `${base}?day=${d}&shift=${s}`;
  const isNow = now.day === day && now.shift === shift;
  return (
    <div className="switch">
      <Link className="btn small" href={href(p.day, p.shift)} aria-label="Previous shift"><ChevronLeft size={16} /></Link>
      <div className="grow" style={{ textAlign: "center" }}>
        <b>{dayLabel(day, { weekday: "short", month: "short", day: "numeric" })} · {SHIFT_LABEL[shift]}</b>
        {isNow ? <span className="tag ok" style={{ marginLeft: 6 }}>Now</span> : <> · <Link href={href(now.day, now.shift)}>Now</Link></>}
      </div>
      <Link className="btn small" href={href(n.day, n.shift)} aria-label="Next shift"><ChevronRight size={16} /></Link>
    </div>
  );
}
