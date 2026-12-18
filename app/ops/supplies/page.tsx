import { revalidatePath } from "next/cache";
import FilterList from "@/components/ops/FilterList";
import ChoiceField from "@/components/ops/ChoiceField";
import { loadChoices } from "@/lib/ops/choices";
import { redirect } from "next/navigation";
import { Briefcase, Minus, Package, Plus, ShoppingCart, Wrench } from "lucide-react";
import PageHead from "@/components/ui/PageHead";
import SectionHead from "@/components/ui/SectionHead";
import SupplyStatus from "@/components/ops/SupplyStatus";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

// Everyone signed in adds and changes supplies (owner's decision, 2026-12-16).
// Every change is in the activity log through the table's audit trigger.

type Kind = "staff" | "maintenance" | "client" | "participant" | "operational";
type Supply = {
  id: string; name: string; kind: Kind; site_code: string | null; location: string;
  unit: string; on_hand: number; low_at: number; note: string; active: boolean; updated_at: string;
  status: "good" | "low" | "out"; status_at: string | null; updated_by: string | null; sort: number;
};
// Groups from the org's Weekly Tool Inventory Form; the first two types are kept for older items.
const KIND_LABEL: Record<Kind, string> = { staff: "Staff items", maintenance: "Maintenance items", client: "Client items", participant: "Participant supplies", operational: "Operational supplies" };
const KINDS: Kind[] = ["staff", "maintenance", "client", "participant", "operational"];
const TZ = "America/Los_Angeles";
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: TZ, weekday: "short", hour: "numeric", minute: "2-digit" });

const text = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
const count = (fd: FormData, k: string) => Math.max(0, Math.min(1_000_000, Math.floor(Number(fd.get(k)) || 0)));
const kindOf = (v: unknown): Kind => (KINDS.includes(v as Kind) ? (v as Kind) : "client");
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
  const [{ data: rows }, { data: siteRows }, choices, { data: people }] = await Promise.all([
    sb.from("supplies").select("id,name,kind,site_code,location,unit,on_hand,low_at,note,active,updated_at,status,status_at,updated_by,sort").order("sort").order("name"),
    sb.from("sites").select("code,name,active").order("sort"),
    loadChoices(sb),
    sb.from("profiles").select("id,full_name"),
  ]);
  const who = new Map((people ?? []).map((p) => [p.id, (p.full_name as string) || "staff"]));
  const items = (rows ?? []) as Supply[];
  const sites = (siteRows ?? []).filter((s) => s.active);
  const siteName = new Map((siteRows ?? []).map((s) => [s.code, s.name]));
  const live = items.filter((i) => i.active);
  const hidden = items.filter((i) => !i.active);
  const isLow = (i: Supply) => i.low_at > 0 && i.on_hand <= i.low_at;
  const outList = live.filter((i) => i.status === "out");
  const lowList = live.filter((i) => i.status === "low");
  const stamp = (i: Supply) => (i.status_at ? `${i.status === "out" ? "Out" : i.status === "low" ? "Low" : "Good"} since ${when(i.status_at)} · ${who.get(i.updated_by ?? "") ?? "staff"}` : "");
  const where = (i: Supply) => [i.site_code ? siteName.get(i.site_code) : "Both sites", i.location].filter(Boolean).join(" · ");

  const fields = (i?: Supply) => (
    <>
      <label>Item<input className="input" name="name" required maxLength={80} defaultValue={i?.name} placeholder="e.g. Blankets" /></label>
      <div className="row">
        <label className="grow">Group<select name="kind" defaultValue={i?.kind ?? "client"}>{KINDS.filter((k) => k === i?.kind || !["participant", "operational"].includes(k)).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></label>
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
      <PageHead icon={Package} area="shelter" eyebrow={`${outList.length} out · ${lowList.length} running low`} title="Supplies"
        sub="Tap Good, Low or Out for each item. What's low or out shows at the top for whoever orders." />
      {msg && <div className={sp.err ? "err" : "flag"}>{msg}</div>}

      {(outList.length > 0 || lowList.length > 0) && (
        <section className="card list">
          <SectionHead icon={ShoppingCart} tone="warn" title={`Needs ordering (${outList.length + lowList.length})`} />
          {[...outList, ...lowList].map((i) => (
            <div key={i.id} className="li row">
              <span className={`tag ${i.status === "out" ? "urgent" : "warn"}`}>{i.status === "out" ? "Out" : "Low"}</span>
              <span className="grow"><b>{i.name}</b> <span className="muted">· {KIND_LABEL[i.kind]}</span><br /><span className="muted" style={{ fontSize: ".85rem" }}>{stamp(i)}</span></span>
            </div>
          ))}
        </section>
      )}

      <FilterList rows=".card.list > .li.supply-row" groups="section.sgroup" placeholder="Search supplies" />
      {KINDS.map((k) => {
        const list = live.filter((i) => i.kind === k);
        if (!list.length && (k === "participant" || k === "operational")) return null;
        return (
          <section key={k} className="sgroup card list">
            <SectionHead icon={k === "maintenance" ? Wrench : k === "staff" ? Briefcase : Package} tone="forest" title={KIND_LABEL[k]} />
            {list.length === 0 && <p className="muted li" style={{ margin: 0 }}>Nothing here yet. Add an item below.</p>}
            {list.map((i) => (
              <div key={i.id} className={`li supply-row st-${i.status}`}>
                <div className="row" style={{ marginBottom: 4 }}>
                  <span className="grow"><b>{i.name}</b> {isLow(i) && i.status === "good" && <span className="tag">Count low</span>}
                    {(where(i) !== "Both sites" || i.status_at) && <><br /><span className="muted" style={{ fontSize: ".85rem" }}>{[where(i) !== "Both sites" ? where(i) : "", stamp(i)].filter(Boolean).join(" · ")}</span></>}</span>
                </div>
                <SupplyStatus id={i.id} name={i.name} status={i.status} />
                {i.note && <p className="muted" style={{ margin: ".35rem 0 0", fontSize: ".85rem" }}>{i.note}</p>}
                <details>
                  <summary className="muted" style={{ fontSize: ".85rem" }}>Count or edit</summary>
                  <div className="row" style={{ margin: ".5rem 0" }}>
                    <form action={bump.bind(null, i.id, -1)}><button className="btn small" aria-label={`One less ${i.name}`}><Minus size={16} /></button></form>
                    <span style={{ minWidth: 56, textAlign: "center" }}><b>{i.on_hand}</b>{i.unit && <><br /><span className="muted" style={{ fontSize: ".8rem" }}>{i.unit}</span></>}</span>
                    <form action={bump.bind(null, i.id, 1)}><button className="btn small" aria-label={`One more ${i.name}`}><Plus size={16} /></button></form>
                    <span className="muted grow" style={{ fontSize: ".85rem" }}>Counting is optional.</span>
                  </div>
                  <form action={saveSupply.bind(null, i.id)} className="stack" style={{ marginTop: ".5rem" }}>
                    {fields(i)}
                    <label>Note<input className="input" name="note" maxLength={300} defaultValue={i.note} placeholder="e.g. More coming Friday" /></label>
                    <button className="btn primary">Save</button>
                  </form>
                  <form action={setActive.bind(null, i.id, false)} style={{ marginTop: ".5rem" }}><button className="btn small danger">Hide this item</button></form>
                </details>
              </div>
            ))}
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
