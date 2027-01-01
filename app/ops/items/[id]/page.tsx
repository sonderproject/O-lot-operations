import Link from "next/link";
import { notFound } from "next/navigation";
import { canHandoff, requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import ItemSheet, { type SheetRow } from "@/components/ops/ItemSheet";
import { byTent } from "@/lib/ops/wellness";
import { fetchAll } from "@/lib/ops/fetch-all";
import { shortDay, type ItemList, type ItemRow } from "@/lib/ops/items";
import { removeEmptyList, setListClosed } from "@/lib/ops/item-actions";

export default async function ItemListPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabase();
  const { data } = await sb.from("item_lists").select("id,name,created_at,closed_at,created_by").eq("id", id).maybeSingle();
  if (!data) notFound();
  const list = data as ItemList & { created_by: string | null };
  const [{ data: p }, { data: t }, { data: s }, { data: profs }, given] = await Promise.all([
    sb.from("participants").select("id,full_name,uid,tent_id").eq("active", true),
    sb.from("tents").select("id,code,site_code"),
    sb.from("sites").select("code,name"),
    sb.from("profiles").select("id,full_name"),
    fetchAll<ItemRow>((from, to) => sb.from("item_given").select("*").eq("list_id", id).order("given_at").order("id").range(from, to)),
  ]);
  const tent = new Map((t ?? []).map((x) => [x.id, x]));
  const site = new Map((s ?? []).map((x) => [x.code, x.name as string]));
  const who = new Map((profs ?? []).map((x) => [x.id, x.full_name as string]));
  const got = new Map(given.filter((g) => g.participant_id).map((g) => [g.participant_id!, g]));
  const mark = (g: ItemRow) => ({ id: g.id, qty: g.qty, at: g.given_at, by: who.get(g.given_by ?? "") || "staff" });
  const roster = p ?? [];
  const onRoster = new Set(roster.map((x) => x.id));

  const rows: SheetRow[] = roster.map((x) => {
    const bed = tent.get(x.tent_id ?? "");
    const g = got.get(x.id);
    return { key: x.id, pid: x.id, name: x.full_name, uid: x.uid ?? "", tent: bed?.code ?? "", site: (bed && site.get(bed.site_code)) || "No bed", given: g ? mark(g) : null };
  }).sort((a, b) => a.site.localeCompare(b.site) || byTent(a.tent, b.tent) || a.name.localeCompare(b.name));
  for (const g of given) {
    if (g.participant_id && onRoster.has(g.participant_id)) continue;
    rows.push({ key: g.id, pid: null, name: g.client_name, uid: g.uid, tent: g.tent_code, site: "No longer on the roster", given: mark(g) });
  }

  const lead = canHandoff(me);
  return (
    <>
      <div>
        <Link className="eyebrow" href="/ops/items">‹ Service Item Tracker</Link>
        <h1 className="page-title">{list.name} {list.closed_at && <span className="tag">Closed</span>}</h1>
        <p className="muted" style={{ margin: 0 }}>Started {shortDay(list.created_at)} · {given.length} got one</p>
      </div>
      <ItemSheet listId={list.id} rows={rows} closed={!!list.closed_at} />
      <div className="row" style={{ gap: 8 }}>
        {lead && <form action={setListClosed.bind(null, list.id, !list.closed_at)}><button className="btn small">{list.closed_at ? "Reopen list" : "Close list"}</button></form>}
        {given.length === 0 && (lead || list.created_by === me.id) && <form action={removeEmptyList.bind(null, list.id)}><button className="btn small danger">Remove empty list</button></form>}
      </div>
    </>
  );
}
