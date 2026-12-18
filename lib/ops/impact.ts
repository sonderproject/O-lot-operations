// Impact (owner, 2026-12-18): show the team the good work they do, accurately, for meetings with
// leadership and the city. Counts only: no client names or demographics, and nothing framed as a
// shortfall (lines with nothing in the period are left out). Numbers come from public.impact_counts.
// No `@/` imports: unit tested with node directly.
import { addDays } from "./time.ts";

export type ImpactCounts = {
  services: number; services_done: number; service_categories: { label: string; n: number }[];
  appointments: number; appointments_done: number; housing: number; treatment: number; income: number;
  grievances_resolved: number; exits_to_housing: number; people_helped: number; intakes: number;
  cleanouts_done: number; tents_replaced: number; beds_reopened: number;
  wellness_checks: number; wellness_rounds: number; tasks_done: number; site_rounds?: number; laundry_bags?: number; avg_people: number | null; snapshot_days: number;
};

export const PERIODS = [
  { key: "week", label: "Last 7 days" }, { key: "month", label: "This month" }, { key: "lastmonth", label: "Last month" },
  { key: "30", label: "Last 30 days" }, { key: "year", label: "This year" }, { key: "all", label: "All time" },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"] | "custom";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Start of the shelter's records (the oldest tracker rows in the org's workbook). */
export const ALL_FROM = "2023-01-01";

/** The date range for a period, in shelter days. Custom dates are checked and kept within 10 years. */
export function periodRange(today: string, p: string | undefined, from?: string, to?: string): { key: PeriodKey; from: string; to: string; label: string } {
  if (p === "custom" && from && to && ISO.test(from) && ISO.test(to) && from <= to && to <= today && from >= ALL_FROM) return { key: "custom", from, to, label: `${usDay(from)} – ${usDay(to)}` };
  const m1 = `${today.slice(0, 7)}-01`;
  switch (p) {
    case "week": return { key: "week", from: addDays(today, -6), to: today, label: "Last 7 days" };
    case "lastmonth": { const end = addDays(m1, -1); return { key: "lastmonth", from: `${end.slice(0, 7)}-01`, to: end, label: monthName(end) }; }
    case "30": return { key: "30", from: addDays(today, -29), to: today, label: "Last 30 days" };
    case "year": return { key: "year", from: `${today.slice(0, 4)}-01-01`, to: today, label: today.slice(0, 4) };
    case "all": return { key: "all", from: ALL_FROM, to: today, label: "All time" };
    default: return { key: "month", from: m1, to: today, label: monthName(today) };
  }
}

export const usDay = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}/${d.slice(0, 4)}`;
const monthName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

export type Line = { label: string; n: number; note?: string };
export type Group = { key: string; title: string; lead: string; lines: Line[] };

/** The headline numbers (left out when 0). */
export function headline(c: ImpactCounts): Line[] {
  return keep([
    { label: "People helped", n: c.people_helped, note: "Each person counted once, across services, appointments, housing, treatment and income work" },
    { label: "Services provided", n: c.services_done },
    { label: "Moved on to housing", n: c.exits_to_housing, note: "Exits whose reason is housing (permanent, transitional, PSH, SRO, RRH and similar)" },
    { label: "New intakes", n: c.intakes },
    { label: "Wellness checks", n: c.wellness_checks },
    { label: "Tasks checked off", n: c.tasks_done },
  ]);
}

/** The full report, by area (lines with 0 left out, empty areas left out). */
export function groups(c: ImpactCounts): Group[] {
  const g: Group[] = [
    { key: "services", title: "Services", lead: "Help given on site, from hygiene and food to documents and transport.", lines: keep([
      { label: "Services provided or completed", n: c.services_done },
      { label: "Service requests logged", n: c.services },
      ...c.service_categories.map((s) => ({ label: s.label, n: s.n, note: "category" })),
    ]) },
    { key: "cm", title: "Case management and housing", lead: "Steps toward stability and housing.", lines: keep([
      { label: "Moved on to housing", n: c.exits_to_housing },
      { label: "Housing interactions", n: c.housing },
      { label: "CM appointments completed", n: c.appointments_done },
      { label: "CM appointments set up", n: c.appointments },
      { label: "Treatment connections", n: c.treatment },
      { label: "Income and benefits contacts", n: c.income },
      { label: "Grievances resolved", n: c.grievances_resolved },
    ]) },
    { key: "beds", title: "Beds and site", lead: "Keeping beds ready and the site in shape.", lines: keep([
      { label: "Average people housed per night", n: c.avg_people ?? 0, note: c.snapshot_days ? `over ${c.snapshot_days} day${c.snapshot_days === 1 ? "" : "s"} counted` : undefined },
      { label: "New intakes", n: c.intakes },
      { label: "Tents cleaned out", n: c.cleanouts_done },
      { label: "Tents replaced / set up", n: c.tents_replaced },
      { label: "Beds brought back online", n: c.beds_reopened },
    ]) },
    { key: "daily", title: "Daily care", lead: "The routine work that keeps everyone safe.", lines: keep([
      { label: "Wellness checks done", n: c.wellness_checks },
      { label: "Wellness rounds", n: c.wellness_rounds },
      { label: "Tasks checked off", n: c.tasks_done },
      { label: "Site rounds logged", n: c.site_rounds ?? 0 },
      { label: "Laundry bags washed and handed out", n: c.laundry_bags ?? 0 },
    ]) },
  ];
  return g.filter((x) => x.lines.length);
}

const keep = (l: Line[]) => l.filter((x) => x.n > 0);

/** Where each number comes from (shown on the page and in the export, for accuracy). */
export const SOURCES = [
  "Services, appointments, housing, treatment, income, grievances and exits: Records entries dated in the period (including entries imported from the org's tracker sheets).",
  "People helped: distinct clients in those entries.",
  "Intakes, tent clean-outs, replacements and beds brought back online: counted from the app's activity log, so only since the app started (Dec 16, 2026).",
  "Average people housed: from the hourly bed count, kept since Dec 18, 2026.",
  "Wellness checks and tasks: what staff recorded in the app. Tasks that completed themselves (Auto) aren't counted.",
];
