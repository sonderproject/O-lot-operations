import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase/server";
import { CONTENT_TYPES, fileStem, render, type ExportFormat, type ExportTable } from "@/lib/export/table";
import { KIND, KINDS, exportRows, isKind, type Rec } from "@/lib/ops/records";
import { fetchAll } from "@/lib/ops/fetch-all";
import { addDays, shelterNow } from "@/lib/ops/time";
import { STATUS_LABEL, ROUND_SHORT, type CheckStatus, type Round } from "@/lib/ops/wellness";
import { loadTents } from "@/lib/ops/tents";
import { tentState } from "@/lib/ops/tent-state";
import { SOURCES, groups, headline, periodRange, usDay, type ImpactCounts } from "@/lib/ops/impact";

// Exports (owner, 2026-12-16): everyone signed in, PDF / Excel / CSV, every export logged.
// pdfkit and exceljs need Node APIs.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FORMATS: ExportFormat[] = ["pdf", "xlsx", "csv"];
type Sb = Awaited<ReturnType<typeof supabase>>;
const LISTS = ["roster", "wellness", "supplies", "tasks", "all", "impact", "beds", ...KINDS.map((k) => k.kind)] as const;

// Impact (Admin): the same numbers as the Impact page for the chosen dates, counts only.
async function impact(sb: Sb, from: string, to: string, label: string, meta: string): Promise<ExportTable[]> {
  const { data, error } = await sb.rpc("impact_counts", { p_from: from, p_to: to });
  if (error || !data) throw new Error("impact");
  const c = data as ImpactCounts;
  const period = `${usDay(from)} – ${usDay(to)}`; void label;
  return [
    { title: "Impact highlights", meta: `${period} · ${meta}`, headers: ["Highlight", "Count"], body: headline(c).map((l) => [l.label, String(l.n)]) },
    ...groups(c).map((g) => ({ title: `Impact: ${g.title}`, meta: g.lead, headers: ["What", "Count"], body: g.lines.map((l) => [l.note === "category" ? `   ${l.label}` : l.label, String(l.n)]) })),
    { title: "Where the numbers come from", meta: period, headers: ["Source"], body: SOURCES.map((x) => [x]) },
  ];
}

// Daily bed report: end-of-day bed counts per site (hourly snapshots, last of the day).
async function beds(sb: Sb, from: string, to: string, label: string, meta: string): Promise<ExportTable> {
  const [{ data }, { data: sites }] = await Promise.all([
    sb.from("bed_snapshots").select("day,site_code,total,occupied,ready,offline,cleanout,replacement,people").gte("day", from).lte("day", to).order("day").order("site_code").limit(8000),
    sb.from("sites").select("code,name"),
  ]);
  const name = new Map((sites ?? []).map((x) => [x.code, x.name]));
  return { title: "Daily bed report", meta: `${usDay(from)} – ${usDay(to)} · ${meta}${label ? "" : ""}`,
    headers: ["Day", "Site", "Beds", "Filled", "Available", "Offline", "Needs clean-out", "Needs replacement", "People housed"],
    body: (data ?? []).map((b) => [usDay(b.day), name.get(b.site_code) ?? b.site_code, String(b.total), String(b.occupied), String(b.ready), String(b.offline), String(b.cleanout), String(b.replacement), String(b.people)]) };
}

async function records(sb: Sb, kind: (typeof KINDS)[number]["kind"], status: string, meta: string): Promise<ExportTable> {
  const rows = await fetchAll<Rec>((a, b) => {
    let q = sb.from("records").select("id,kind,participant_id,client_name,uid,tent,day,status,fields,note,created_at").eq("kind", kind);
    if (status) q = q.eq("status", status);
    return q.order("day", { ascending: false, nullsFirst: false }).order("id").range(a, b);
  });
  return { title: KIND[kind].label + (status ? ` (${status})` : ""), meta: `${meta} · ${rows.length} rows`, ...exportRows(kind, rows) };
}

// Roster highlights (owner, 2026-12-18): offline tents yellow, tents needing clean-out orange.
const FILL = { offline: "#FFF2B3", cleanout: "#FFD3A8" };

async function roster(sb: Sb, meta: string): Promise<ExportTable> {
  const { tents, inTent, streak } = await loadTents(sb, shelterNow().day);
  const { data: sites } = await sb.from("sites").select("code,name");
  const siteName = new Map((sites ?? []).map((s) => [s.code, s.name]));
  const body: string[][] = [];
  const fills: (string | null)[] = [];
  let animals = 0;
  for (const t of tents) {
    const ps = inTent.get(t.id) ?? [];
    animals += t.animals ?? 0;
    const st = tentState(t, ps.length);
    const flags = [t.needs_cleanout && "Needs clean-out", t.needs_replacement && "Needs replacement"].filter(Boolean).join(", ");
    const label = [st === "occupied" ? "Occupied" : st === "ready" ? "Ready for intake" : t.status === "offline" ? "Offline" : "Needs work", flags].filter(Boolean).join(" · ");
    const fill = t.needs_cleanout ? FILL.cleanout : t.status === "offline" ? FILL.offline : null;
    const base = [siteName.get(t.site_code) ?? t.site_code, t.code, t.animals ? String(t.animals) : "", label];
    if (!ps.length) { body.push([...base, "", "", "", t.note]); fills.push(fill); }
    for (const p of ps) { body.push([...base, p.full_name, p.uid, String(streak(p.id).streak || ""), t.note]); fills.push(fill); }
  }
  return {
    title: "Roster", meta: `${meta} · ${tents.length} tents · ${animals} animals`,
    headers: ["Site", "Tent", "Animals", "Tent status", "Full name", "Clarity UID", "Missed checks in a row", "Tent note"], body, fills,
    legend: [{ color: FILL.offline, label: "Offline" }, { color: FILL.cleanout, label: "Needs clean-out" }],
  };
}

async function wellness(sb: Sb, meta: string): Promise<ExportTable> {
  const from = addDays(shelterNow().day, -30);
  const [checks, { data: people }, { data: tents }, { data: profs }] = await Promise.all([
    fetchAll<{ participant_id: string; tent_id: string | null; day: string; round: Round; status: CheckStatus; note: string; checked_by: string | null; checked_at: string }>((a, b) =>
      sb.from("wellness_checks").select("participant_id,tent_id,day,round,status,note,checked_by,checked_at").gte("day", from).order("day", { ascending: false }).order("id").range(a, b)),
    sb.from("participants").select("id,full_name,uid"),
    sb.from("tents").select("id,code,site_code"),
    sb.from("profiles").select("id,full_name,email"),
  ]);
  const p = new Map((people ?? []).map((x) => [x.id, x]));
  const t = new Map((tents ?? []).map((x) => [x.id, x]));
  const who = new Map((profs ?? []).map((x) => [x.id, x.full_name || x.email]));
  const body = checks.map((c) => [c.day, ROUND_SHORT[c.round], t.get(c.tent_id ?? "")?.site_code ?? "", t.get(c.tent_id ?? "")?.code ?? "",
    p.get(c.participant_id)?.full_name ?? "", p.get(c.participant_id)?.uid ?? "", STATUS_LABEL[c.status], c.note, who.get(c.checked_by ?? "") ?? "",
    new Date(c.checked_at).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" })]);
  return { title: "Wellness checks", meta: `${meta} · last 30 days · ${body.length} checks`, headers: ["Date", "Round", "Site", "Tent", "Full name", "Clarity UID", "Result", "Tent note", "Checked by", "Time"], body };
}

async function supplies(sb: Sb, meta: string): Promise<ExportTable> {
  const { data } = await sb.from("supplies").select("name,kind,site_code,location,unit,on_hand,low_at,note,active,status,sort").order("kind").order("sort").order("name");
  const GROUP: Record<string, string> = { staff: "Staff items", maintenance: "Maintenance items", client: "Client items", participant: "Participant", operational: "Operational" };
  const STATUS: Record<string, string> = { good: "Good to go", low: "Running low", out: "Out" };
  const body = (data ?? []).map((s) => [s.name, GROUP[s.kind] ?? s.kind, STATUS[s.status] ?? "", s.site_code ?? "Both", s.location, s.unit, String(s.on_hand), String(s.low_at), s.active ? "" : "Hidden", s.note]);
  return { title: "Supplies", meta: `${meta} · ${body.length} items`, headers: ["Item", "Group", "Status", "Site", "Kept at", "Unit", "On hand", "Low at", "Hidden", "Note"], body };
}

async function tasks(sb: Sb, meta: string): Promise<ExportTable> {
  const [{ data }, { data: staff }] = await Promise.all([
    sb.from("tasks").select("title,details,site_code,assign_kind,staff_ids,shift,at,repeat,weekdays,starts_on,ends_on").eq("active", true).order("shift").order("at"),
    sb.from("staff").select("id,full_name"),
  ]);
  const name = new Map((staff ?? []).map((s) => [s.id, s.full_name]));
  const DAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const body = (data ?? []).map((t) => [t.at ? String(t.at).slice(0, 5) : "", t.title, t.assign_kind === "person" ? (t.staff_ids ?? []).map((id: string) => name.get(id) ?? "").filter(Boolean).join(", ") : t.assign_kind === "shift" ? "Shift" : "Everyone",
    t.shift ? `${t.shift}` : "", t.repeat === "weekly" ? `Weekly: ${(t.weekdays ?? []).map((d: number) => DAYS[d]).join(", ")}` : t.repeat === "daily" ? "Daily" : `Once (${t.starts_on})`, t.site_code ?? "", t.details]);
  return { title: "Tasks", meta: `${meta} · ${body.length} tasks`, headers: ["Time", "Task", "Assigned to", "Shift", "Repeats", "Site", "Details"], body };
}

export async function GET(req: Request) {
  const sb = await supabase();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { data: me } = await sb.from("profiles").select("active,role").eq("id", user.id).maybeSingle();
  if (!me?.active) return NextResponse.json({ error: "No access" }, { status: 403 });

  const sp = new URL(req.url).searchParams;
  const format = sp.get("format") as ExportFormat;
  const list = sp.get("list") ?? "";
  if (!FORMATS.includes(format) || !(LISTS as readonly string[]).includes(list)) return NextResponse.json({ error: "Unknown export" }, { status: 400 });
  const status = (sp.get("status") ?? "").slice(0, 60);
  const day = shelterNow().day;
  const meta = `O-lot Ops · exported ${day}`;

  let tables: ExportTable[];
  const range = periodRange(day, "custom", sp.get("from") ?? "", sp.get("to") ?? "");
  if ((list === "impact" || list === "beds") && range.key !== "custom") return NextResponse.json({ error: "Pick a date range" }, { status: 400 });
  if (list === "impact" && me.role !== "admin") return NextResponse.json({ error: "Impact export is for Admin" }, { status: 403 });
  if (list === "all" && format === "csv") return NextResponse.json({ error: "Export everything is Excel or PDF" }, { status: 400 });
  if (list === "all") {
    tables = [await roster(sb, meta), await wellness(sb, meta), ...(await Promise.all(KINDS.map((k) => records(sb, k.kind, "", meta)))), await supplies(sb, meta), await tasks(sb, meta)];
  } else if (list === "impact") tables = await impact(sb, range.from, range.to, range.label, meta);
  else if (list === "beds") tables = [await beds(sb, range.from, range.to, range.label, meta)];
  else if (isKind(list)) tables = [await records(sb, list, KIND[list].statuses.includes(status) ? status : "", meta)];
  else tables = [await (list === "roster" ? roster : list === "wellness" ? wellness : list === "supplies" ? supplies : tasks)(sb, meta)];

  const rows = tables.reduce((n, t) => n + t.body.length, 0);
  const { error: logErr } = await sb.from("access_log").insert({ action: "export", what: `${list}${status ? ` (${status})` : ""}${list === "impact" || list === "beds" ? ` ${range.from}..${range.to}` : ""} as ${format}`, rows });
  if (logErr) return NextResponse.json({ error: "Couldn't log the export" }, { status: 500 });
  const buf = await render(format, tables);
  const name = `${fileStem(list === "all" ? "O-lot-Ops-everything" : list === "impact" ? "O-lot-Ops-Impact" : tables[0].title)}-${list === "impact" || list === "beds" ? `${range.from}-to-${range.to}` : day}.${format}`;
  return new NextResponse(new Uint8Array(buf), {
    headers: { "Content-Type": CONTENT_TYPES[format], "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
