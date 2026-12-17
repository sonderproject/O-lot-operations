import { revalidatePath } from "next/cache";
import FilterList from "@/components/ops/FilterList";
import ChoiceField from "@/components/ops/ChoiceField";
import { loadChoices } from "@/lib/ops/choices";
import { redirect } from "next/navigation";
import { Minus, Plus } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

// Everyone signed in adds and changes supplies (owner's decision, 2026-12-16).
// Every change is in the activity log through the table's audit trigger.

type Supply = {
  id: string; name: string; kind: "participant" | "operational"; site_code: string | null; location: string;
  unit: string; on_hand: number; low_at: number; note: string; active: boolean; updated_at: string;
};
const KIND_LABEL = { participant: "Participant supplies", operational: "Operational supplies" } as const;
const KINDS = ["participant", "operational"] as const;

const text = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
const count = (fd: FormData, k: string) => Math.max(0, Math.min(1_000_000, Math.floor(Number(fd.get(k)) || 0)));
const kindOf = (v: unknown) => (v === "operational" ? "operational" : "participant");
function done(msg?: string): never { revalidatePath("/ops/supplies"); redirect(`/ops/supplies${msg ? `?${msg}` : ""}`); }

async function addSupply(fd: FormData) {
  "use server";
  const me = await requireUser();
  const name = text(fd, "name", 80);
  if (!name) done("err=name");
  const { error } = await (await supabase()).from("supplies").insert({
    name, kind: kindOf(fd.get("kind")), site_code: text(fd, "site", 10) || null, location: text(fd, "location", 80),
    unit: text(fd, "unit", 30), on_hand: count(fd, "on_hand"), low_at: count(fd, "low_at"), updated_by: me.id,
  });
  done(error ? (error.code === "23505" ? "err=dup" : "err=save") : "ok=added");
}

async function bump(id: string, delta: number) {
  "use server";
  const me = await requireUser();
  const sb = await supabase();
  const { data } = await sb.from("supplies").select("on_hand").eq("id", id).maybeSingle();
  if (data) await sb.from("supplies").update({ on_hand: Math.max(0, data.on_hand + delta), updated_by: me.id, updated_at: new Date().toISOString() }).eq("id", id);
  done();
}

async function saveSupply(id: string, fd: FormData) {
  "use server";
  const me = await requireUser();
  const name = text(fd, "name", 80);
  if (!name) done("err=name");
  const { error } = await (await supabase()).from("supplies").update({
    name, kind: kindOf(fd.get("kind")), site_code: text(fd, "site", 10) || null, location: text(fd, "location", 80),
    unit: text(fd, "unit", 30), on_hand: count(fd, "on_hand"), low_at: count(fd, "low_at"), note: text(fd, "note", 300),
    updated_by: me.id, updated_at: new Date().toISOString(),
  }).eq("id", id);
  done(error ? (error.code === "23505" ? "err=dup" : "err=save") : "ok=saved");
}

async function setActive(id: string, active: boolean) {
  "use server";
  const me = await requireUser();
  await (await supabase()).from("supplies").update({ active, updated_by: me.id, updated_at: new Date().toISOString() }).eq("id", id);
  done(active ? "ok=restored" : "ok=hidden");
}

const MSG: Record<string, string> = {
  "err=name": "Give the item a name.", "err=dup": "That item is already on the list for that site.", "err=save": "Couldn't save. Try again.",
  "ok=added": "Item added.", "ok=saved": "Saved.", "ok=hidden": "Item hidden. Find it under Hidden items.", "ok=restored": "Item is back on the list.",
};

export default async function Supplies({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const msg = sp.err ? MSG[`err=${sp.err}`] : sp.ok ? MSG[`ok=${sp.ok}`] : null;
  const sb = await supabase();
  const [{ data: rows }, { data: siteRows }, choices] = await Promise.all([
    sb.from("supplies").select("id,name,kind,site_code,location,unit,on_hand,low_at,note,active,updated_at").order("name"),
    sb.from("sites").select("code,name,active").order("sort"),
    loadChoices(sb),
  ]);
  const items = (rows ?? []) as Supply[];
  const sites = (siteRows ?? []).filter((s) => s.active);
  const siteName = new Map((siteRows ?? []).map((s) => [s.code, s.name]));
  const live = items.filter((i) => i.active);
  const hidden = items.filter((i) => !i.active);
  const isLow = (i: Supply) => i.low_at > 0 && i.on_hand <= i.low_at;
  const low = live.filter(isLow);
  const where = (i: Supply) => [i.site_code ? siteName.get(i.site_code) : "Both sites", i.location].filter(Boolean).join(" · ");

  const fields = (i?: Supply) => (
    <>
      <label>Item<input className="input" name="name" required maxLength={80} defaultValue={i?.name} placeholder="e.g. Blankets" /></label>
      <div className="row">
        <label className="grow">Type<select name="kind" defaultValue={i?.kind ?? "participant"}>{KINDS.map((k) => <option key={k} value={k}>{k === "participant" ? "Participant" : "Operational"}</option>)}</select></label>
        <label className="grow">Site<select name="site" defaultValue={i?.site_code ?? ""}><option value="">Both sites</option>{sites.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}</select></label>
      </div>
      <div className="row">
        <label className="grow">Where it&apos;s kept<ChoiceField name="location" max={80} defaultValue={i?.location ?? ""} options={[...new Set([...(choices.supply_location ?? []), ...live.map((x) => x.location).filter(Boolean)])]} label="Where it's kept" /></label>
        <label className="grow">Counted in<ChoiceField name="unit" max={30} defaultValue={i?.unit ?? ""} options={choices.supply_unit ?? []} label="Counted in" /></label>
      </div>
      <div className="row">
        <label className="grow">How many now<input className="input" name="on_hand" type="number" inputMode="numeric" min={0} defaultValue={i?.on_hand ?? 0} /></label>
        <label className="grow">Warn when at or below<input className="input" name="low_at" type="number" inputMode="numeric" min={0} defaultValue={i?.low_at ?? 0} /></label>
      </div>
    </>
  );

  return (
    <>
      <div><div className="eyebrow">Storage</div><h1 className="page-title">Supplies</h1></div>
      {msg && <div className={sp.err ? "err" : "flag"}>{msg}</div>}
      {low.length > 0 && <div className="err">Running low: {low.map((i) => `${i.name} (${i.on_hand})`).join(", ")}.</div>}

      <FilterList rows=".card.list > .li" groups="section.stack" placeholder="Search supplies or where they are kept" />
      {KINDS.map((k) => {
        const list = live.filter((i) => i.kind === k);
        return (
          <section key={k} className="stack">
            <h2 className="section-title">{KIND_LABEL[k]}</h2>
            {list.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nothing here yet. Add an item below.</p> : (
              <div className="card list">{list.map((i) => (
                <div key={i.id} className="li">
                  <div className="row">
                    <span className="grow"><b>{i.name}</b> {isLow(i) && <span className="tag">Low</span>}<br />
                      <span className="muted" style={{ fontSize: ".85rem" }}>{where(i)}</span></span>
                    <form action={bump.bind(null, i.id, -1)}><button className="btn small" aria-label={`One less ${i.name}`}><Minus size={16} /></button></form>
                    <span style={{ minWidth: 56, textAlign: "center" }}><b>{i.on_hand}</b>{i.unit && <><br /><span className="muted" style={{ fontSize: ".8rem" }}>{i.unit}</span></>}</span>
                    <form action={bump.bind(null, i.id, 1)}><button className="btn small" aria-label={`One more ${i.name}`}><Plus size={16} /></button></form>
                  </div>
                  {i.note && <p className="muted" style={{ margin: ".25rem 0 0", fontSize: ".85rem" }}>{i.note}</p>}
                  <details>
                    <summary className="muted" style={{ fontSize: ".85rem" }}>Edit</summary>
                    <form action={saveSupply.bind(null, i.id)} className="stack" style={{ marginTop: ".5rem" }}>
                      {fields(i)}
                      <label>Note<input className="input" name="note" maxLength={300} defaultValue={i.note} placeholder="e.g. More coming Friday" /></label>
                      <button className="btn primary">Save</button>
                    </form>
                    <form action={setActive.bind(null, i.id, false)} style={{ marginTop: ".5rem" }}><button className="btn small danger">Hide this item</button></form>
                  </details>
                </div>
              ))}</div>
            )}
          </section>
        );
      })}

      <form action={addSupply} className="card stack">
        <h2 className="section-title">Add an item</h2>
        {fields()}
        <button className="btn primary">Add item</button>
      </form>

      {hidden.length > 0 && (
        <details className="card">
          <summary>Hidden items ({hidden.length})</summary>
          <div className="list">{hidden.map((i) => (
            <div key={i.id} className="li row"><span className="grow">{i.name} <span className="muted">· {KIND_LABEL[i.kind]}</span></span>
              <form action={setActive.bind(null, i.id, true)}><button className="btn small">Restore</button></form></div>
          ))}</div>
        </details>
      )}
    </>
  );
}
