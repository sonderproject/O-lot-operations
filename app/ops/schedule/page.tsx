import Link from "next/link";
import FilterList from "@/components/ops/FilterList";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { loadBase, loadEvents, minFor } from "@/lib/ops/data";
import { KIND_LABEL, rosterFor, shiftStatus } from "@/lib/ops/roster";
import { SHIFT_LABEL, addDays, dayLabel, isDay, isoWeekday, mondayOf, shelterNow, timeLabel } from "@/lib/ops/time";

export default async function Schedule({ searchParams }: { searchParams: Promise<{ week?: string; mine?: string }> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const today = shelterNow().day;
  const start = mondayOf(isDay(sp.week) ? sp.week : today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const sb = await supabase();
  const [{ staff, patterns, shiftTypes }, events] = await Promise.all([loadBase(sb), loadEvents(sb, start, days[6])]);
  const onlyMine = sp.mine === "1" && !!me.staffId;
  const q = (week: string) => `/ops/schedule?week=${week}${onlyMine ? "&mine=1" : ""}`;

  return (
    <>
      <div><div className="eyebrow">Weekly schedule</div><h1 className="page-title">Week of {dayLabel(start, { month: "short", day: "numeric" })}</h1></div>
      <div className="switch">
        <Link className="btn small" href={q(addDays(start, -7))} aria-label="Previous week"><ChevronLeft size={16} /></Link>
        <div className="grow" style={{ textAlign: "center" }}>
          {start !== mondayOf(today) ? <Link href={q(today)}>This week</Link> : <span className="tag ok">This week</span>}
          {me.staffId && <> · <Link href={`/ops/schedule?week=${start}${onlyMine ? "" : "&mine=1"}`}>{onlyMine ? "Everyone" : "Only me"}</Link></>}
        </div>
        <Link className="btn small" href={q(addDays(start, 7))} aria-label="Next week"><ChevronRight size={16} /></Link>
      </div>

      <FilterList rows="section.card" placeholder="Search a staff name" />
      {days.map((d) => (
        <section key={d} className={`card${d === today ? " today" : ""}`}>
          <h2 className="section-title">{dayLabel(d, { weekday: "long", month: "short", day: "numeric" })}{d === today && <span className="tag ok" style={{ marginLeft: 8 }}>Today</span>}</h2>
          <div className="shifts3">
            {([1, 2, 3] as const).map((s) => {
              const r = rosterFor(d, isoWeekday(d), s, staff, patterns, events);
              const st = shiftStatus(r, minFor(shiftTypes, s));
              const working = onlyMine ? r.working.filter((w) => w.staff.id === me.staffId) : r.working;
              const away = onlyMine ? r.away.filter((a) => a.staff.id === me.staffId) : r.away;
              if (onlyMine && !working.length && !away.length) return <div key={s} className="muted">{SHIFT_LABEL[s]}: off</div>;
              return (
                <div key={s} className={`shiftbox ${st}`}>
                  <div className="row"><b className="grow">{SHIFT_LABEL[s]}</b>{!onlyMine && <span className="muted" style={{ fontSize: ".8rem" }}>{r.working.length}</span>}</div>
                  <div>{working.map((w) => (
                    <span key={w.staff.id} className={`name${w.staff.id === me.staffId ? " me" : ""}`}>
                      {w.staff.full_name}{w.cover?.starts && <small> {timeLabel(w.cover.starts)}–{timeLabel(w.cover.ends)}</small>}
                    </span>
                  ))}</div>
                  {away.length > 0 && <div className="out">{away.map((a) => `${a.staff.full_name}: ${KIND_LABEL[a.event.kind]}`).join(" · ")}</div>}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
