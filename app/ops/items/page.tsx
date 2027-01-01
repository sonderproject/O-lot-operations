import Link from "next/link";
import { ClipboardCheck, ListPlus, Search, Archive, ListChecks } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import PageHead from "@/components/ui/PageHead";
import SectionHead from "@/components/ui/SectionHead";
import ItemLookup, { type LookupPerson } from "@/components/ops/ItemLookup";
import { byTent } from "@/lib/ops/wellness";
import { fetchAll } from "@/lib/ops/fetch-all";
import { shortDay, type ItemList, type ItemRow } from "@/lib/ops/items";
import { startLists } from "@/lib/ops/item-actions";

// Service Item Tracker (owner, 2027-01-01): one list per item in place of the paper sheet.

const MSG: Record<string, string> = { name: "Type what you're giving out.", save: "Couldn't start the list. Try again." };

export default async function ItemsPage({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const sp = await searchParams;
  await requireUser();
  const sb = await supabase();
  const [{ data: l }, { data: p }, { data: t }, given] = await Promise.all([
    sb.from("item_lists").select("id,name,created_at,closed_at").order("created_at", { ascending: false }).limit(500),
    sb.from("participants").select("id,full_name,uid,tent_id").eq("active", true),
    sb.from("tents").select("id,code"),
    fetchAll<ItemRow>((from, to) => sb.from("item_given").select("*").order("given_at", { ascending: false }).order("id").range(from, to)),
  ]);
  const lists = (l ?? []) as ItemList[];
  const open = lists.filter((x) => !x.closed_at), closed = lists.filter((x) => x.closed_at);
  const listName = new Map(lists.map((x) => [x.id, x.name]));
  const code = new Map((t ?? []).map((x) => [x.id, x.code as string]));
  const roster = p ?? [];
  const onRoster = new Set(roster.map((x) => x.id));
  const item = (g: ItemRow) => ({ label: `${listName.get(g.list_id) ?? "Item"}${g.qty > 1 ? ` ×${g.qty}` : ""}`, date: shortDay(g.given_at) });

  // Everyone on the roster, plus people who got something and have since left.
  const people: LookupPerson[] = roster.map((x) => ({
    key: x.id, name: x.full_name, uid: x.uid ?? "", tent: code.get(x.tent_id ?? "") ?? "", tentId: x.tent_id,
    items: given.filter((g) => g.participant_id === x.id).map(item),
  })).sort((a, b) => byTent(a.tent, b.tent) || a.name.localeCompare(b.name));
  for (const g of given) {
    if (g.participant_id && onRoster.has(g.participant_id)) continue;
    const key = g.participant_id ?? g.id;
    const have = people.find((x) => x.key === key);
    if (have) have.items.push(item(g));
    else people.push({ key, name: `${g.client_name} (not on the roster)`, uid: g.uid, tent: g.tent_code, tentId: null, items: [item(g)] });
  }

  const Row = ({ x }: { x: ItemList }) => {
    const rows = given.filter((g) => g.list_id === x.id);
    const have = rows.filter((g) => g.participant_id && onRoster.has(g.participant_id)).length;
    return (
      <Link href={`/ops/items/${x.id}`} className="li row" style={{ flexDirection: "row", flexWrap: "nowrap", alignItems: "center" }}>
        <div className="grow stack" style={{ gap: 2 }}>
          <b>{x.name}</b>
          <span className="muted" style={{ fontSize: ".85rem" }}>Started {shortDay(x.created_at)} · {rows.length} got one{x.closed_at ? "" : ` · ${Math.max(0, roster.length - have)} still need`}</span>
        </div>
        <span aria-hidden="true">›</span>
      </Link>
    );
  };

  return (
    <>
      <PageHead icon={ClipboardCheck} area="clients" eyebrow={`${open.length} open ${open.length === 1 ? "list" : "lists"}`} title="Service Item Tracker"
        sub="One list per item. Open it and tap Give next to each person." />
      {sp.err && <div className="err">{MSG[sp.err] ?? MSG.save}</div>}
      {sp.ok && <div className="flag" role="status">Lists started. Open one below.</div>}

      <section className="card stack">
        <SectionHead icon={Search} tone="teal" title="Did they get one?" />
        <ItemLookup people={people} />
      </section>

      <section className="card list">
        <SectionHead icon={ListChecks} tone="forest" title={`Open lists (${open.length})`} />
        {open.length === 0 && <p className="muted li">No open lists. Start one below.</p>}
        {open.map((x) => <Row key={x.id} x={x} />)}
      </section>

      <section className="card">
        <SectionHead icon={ListPlus} tone="orange" title="Start a new list" />
        <form action={startLists} className="stack" style={{ gap: 8 }}>
          <label className="stack" style={{ gap: 4 }}><b style={{ fontSize: ".9rem" }}>What are you giving out?</b>
            <input className="input" name="names" required maxLength={400} placeholder="e.g. Sleeping bags, Jackets, Tarps" autoComplete="off" /></label>
          <span className="muted" style={{ fontSize: ".85rem" }}>Separate items with commas to make several lists at once.</span>
          <button className="btn primary">Start list</button>
        </form>
      </section>

      {closed.length > 0 && <section className="card list">
        <SectionHead icon={Archive} tone="new" title={`Closed lists (${closed.length})`} />
        {closed.map((x) => <Row key={x.id} x={x} />)}
      </section>}
    </>
  );
}
