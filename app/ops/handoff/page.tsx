import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { SHIFT_LABEL, currentShift, dayLabel, isDay, shelterNow, shiftNo } from "@/lib/ops/time";

async function write(fd: FormData) {
  "use server";
  const me = await requireUser();
  const day = String(fd.get("day") ?? "");
  const shift = shiftNo(fd.get("shift"));
  const body = String(fd.get("body") ?? "").trim().slice(0, 4000);
  const follow_ups = String(fd.get("follow_ups") ?? "").trim().slice(0, 2000);
  if (!isDay(day) || !shift || !body) redirect("/ops/handoff?err=1");
  await (await supabase()).from("handoffs").insert({ day, shift, body, follow_ups, author_id: me.id });
  revalidatePath("/ops", "layout");
  redirect("/ops/handoff?sent=1");
}
async function acknowledge(id: string) {
  "use server";
  const me = await requireUser();
  await (await supabase()).from("handoff_acks").insert({ handoff_id: id, profile_id: me.id });
  revalidatePath("/ops", "layout");
}

export default async function Handoff({ searchParams }: { searchParams: Promise<{ day?: string; shift?: string; sent?: string; err?: string }> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const clock = shelterNow();
  const now = currentShift(clock.day, clock.minutes);
  const day = isDay(sp.day) ? sp.day : now.day;
  const shift = shiftNo(sp.shift) ?? now.shift;
  const sb = await supabase();
  const [{ data: list }, { data: acks }, { data: people }] = await Promise.all([
    sb.from("handoffs").select("id,day,shift,body,follow_ups,author_id,created_at").order("day", { ascending: false }).order("shift", { ascending: false }).order("created_at", { ascending: false }).limit(30),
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
      {sp.err && <div className="err">Write what happened before saving.</div>}

      <form action={write} className="card">
        <h2 className="section-title">Write a handoff</h2>
        <div className="row">
          <label className="grow">Day<input className="input" type="date" name="day" defaultValue={day} required /></label>
          <label className="grow">Shift<select name="shift" defaultValue={shift}>{([1, 2, 3] as const).map((s) => <option key={s} value={s}>{SHIFT_LABEL[s]}</option>)}</select></label>
        </div>
        <label>What happened<textarea name="body" required maxLength={4000} placeholder="Incidents, who was out, supplies, anything unusual" /></label>
        <label>Follow-ups for the next shift<textarea name="follow_ups" maxLength={2000} placeholder="Optional" style={{ minHeight: 60 }} /></label>
        <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Use tent numbers or UIDs, not participant names or health details.</p>
        <button className="btn primary">Save handoff</button>
      </form>

      <section className="stack">
        <h2 className="section-title">Recent</h2>
        {(list ?? []).length === 0 && <p className="muted">No handoffs yet.</p>}
        {(list ?? []).map((h) => {
          const by = ackBy.get(h.id) ?? [];
          const mine = h.author_id === me.id;
          return (
            <article key={h.id} className="card">
              <div className="eyebrow">{dayLabel(h.day)} · {SHIFT_LABEL[h.shift as 1]} · {who.get(h.author_id)}</div>
              <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{h.body}</p>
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
