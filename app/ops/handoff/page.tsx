import { revalidatePath } from "next/cache";
import FilterList from "@/components/ops/FilterList";
import { redirect } from "next/navigation";
import { requireLead } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import HandoffComposer from "@/components/ops/HandoffComposer";
import { generateHandoff } from "@/lib/ops/handoff-actions";
import { EQUIPMENT, type Equipment } from "@/lib/ops/handoff";
import { SHIFT_LABEL, currentShift, dayLabel, isDay, shelterNow, shiftNo } from "@/lib/ops/time";

async function write(fd: FormData) {
  "use server";
  const me = await requireLead();
  const day = String(fd.get("day") ?? "");
  const shift = shiftNo(fd.get("shift"));
  const t = (k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
  const equipment: Equipment = {};
  for (const e of EQUIPMENT) { const v = fd.get(`eq_${e.key}`); if (v === "in") equipment[e.key] = true; else if (v === "missing") equipment[e.key] = false; }
  const vals = Object.values(equipment);
  const row = { body: t("body", 4000), follow_ups: t("follow_ups", 2000), incidents: t("incidents", 2000), notices: t("notices", 2000),
    equipment, equipment_ok: vals.length ? vals.every(Boolean) : null, equipment_note: t("equipment_note", 500) };
  const empty = !row.body && !row.follow_ups && !row.incidents && !row.notices && row.equipment_ok === null;
  if (!isDay(day) || !shift || empty) redirect("/ops/handoff?err=1");
  await (await supabase()).from("handoffs").insert({ day, shift, ...row, author_id: me.id });
  revalidatePath("/ops", "layout");
  redirect("/ops/handoff?sent=1");
}
async function acknowledge(id: string) {
  "use server";
  const me = await requireLead();
  await (await supabase()).from("handoff_acks").insert({ handoff_id: id, profile_id: me.id });
  revalidatePath("/ops", "layout");
}

export default async function Handoff({ searchParams }: { searchParams: Promise<{ day?: string; shift?: string; sent?: string; err?: string }> }) {
  const me = await requireLead();
  const sp = await searchParams;
  const clock = shelterNow();
  const now = currentShift(clock.day, clock.minutes);
  const day = isDay(sp.day) ? sp.day : now.day;
  const shift = shiftNo(sp.shift) ?? now.shift;
  const sb = await supabase();
  const [{ data: list }, { data: acks }, { data: people }] = await Promise.all([
    sb.from("handoffs").select("id,day,shift,body,follow_ups,incidents,notices,equipment,equipment_ok,equipment_note,author_id,created_at").order("day", { ascending: false }).order("shift", { ascending: false }).order("created_at", { ascending: false }).limit(30),
    sb.from("handoff_acks").select("handoff_id,profile_id,acked_at"),
    sb.from("profiles").select("id,full_name,email"),
  ]);
  const who = new Map((people ?? []).map((p) => [p.id, p.full_name || p.email]));
  const ackBy = new Map<string, string[]>();
  for (const a of acks ?? []) ackBy.set(a.handoff_id, [...(ackBy.get(a.handoff_id) ?? []), a.profile_id]);

  return (
    <>
      <div><div className="eyebrow">Shift handoff</div><h1 className="page-title">Handoff notes</h1></div>
      {sp.sent && <div className="flag">Handoff saved. The next shift will see it on their Today page.</div>}
      {sp.err && <div className="err">Fill in at least one section before saving.</div>}

      <form action={write} className="card">
        <h2 className="section-title">Write a handoff</h2>
        <p className="muted" style={{ margin: 0 }}>Fill in what you know, tap <b>Generate handoff for Teams</b>, then <b>Copy</b> and paste it into the Teams handoff chat.</p>
        <div className="row">
          <label className="grow">Day<input className="input" type="date" name="day" defaultValue={day} required /></label>
          <label className="grow">Shift<select name="shift" defaultValue={shift}>{([1, 2, 3] as const).map((s) => <option key={s} value={s}>{SHIFT_LABEL[s]}</option>)}</select></label>
        </div>
        <HandoffComposer generate={generateHandoff} />
        <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>No health or medical details. Save keeps a copy here for Leads and Admins.</p>
        <button className="btn">Save handoff in the app</button>
      </form>

      <section className="stack">
        <h2 className="section-title">Recent</h2>
        <FilterList rows="article.card" placeholder="Search handoffs" />
        {(list ?? []).length === 0 && <p className="muted">No handoffs yet.</p>}
        {(list ?? []).map((h) => {
          const by = ackBy.get(h.id) ?? [];
          const mine = h.author_id === me.id;
          return (
            <article key={h.id} className="card">
              <div className="eyebrow">{dayLabel(h.day)} · {SHIFT_LABEL[h.shift as 1]} · {who.get(h.author_id)}</div>
              {h.incidents && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}><b>Incidents:</b> {h.incidents}</p>}
              {h.notices && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}><b>Notices:</b> {h.notices}</p>}
              {h.equipment_ok !== null && <p style={{ margin: 0 }}><b>Equipment:</b> {EQUIPMENT.filter((e) => (h.equipment as Equipment)?.[e.key] !== undefined).map((e) => `${e.label} ${(h.equipment as Equipment)[e.key] ? "in" : "missing"}`).join(" · ")}{h.equipment_note && ` · ${h.equipment_note}`}</p>}
              {h.body && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{h.body}</p>}
              {h.follow_ups && <p className="flag" style={{ margin: 0, whiteSpace: "pre-wrap" }}><b>Follow up:</b> {h.follow_ups}</p>}
              <div className="row">
                <span className="muted grow" style={{ fontSize: ".85rem" }}>{by.length ? `Seen by ${by.map((id) => who.get(id)).join(", ")}` : "Not seen yet"}</span>
                {!mine && !by.includes(me.id) && <form action={acknowledge.bind(null, h.id)}><button className="btn primary small">Got it</button></form>}
              </div>
            </article>
          );
        })}
      </section>
    </>
  );
}
