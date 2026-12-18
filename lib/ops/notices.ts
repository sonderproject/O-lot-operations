// Fill-in notices (owner, 2026-12-17). An Admin places spots on a PDF template; staff pick a client,
// type the reason, and the app writes the values onto a copy of the PDF. The template's own layout and
// wording never change (the TOS notice is a legal / city document).

export type FieldKey = "name" | "tent" | "uid" | "site" | "date" | "due" | "staff" | "reason" | "text";
export type NoticeField = { k: FieldKey; label?: string; page: number; x: number; y: number; size: number; w?: number };

export const FIELD_LABEL: Record<FieldKey, string> = {
  name: "Client name", tent: "Tent", uid: "Clarity ID", site: "Site", date: "Date served", due: "Due date",
  staff: "Served by (you)", reason: "Reason", text: "Other box (you name it)",
};
/** Filled from the client and the person serving; the rest is typed when filling. */
export const AUTO_KEYS: FieldKey[] = ["name", "tent", "uid", "site", "staff"];

export const CATEGORY_LABEL = { form: "Blank form", notice: "Notice (all staff print)", tos: "TOS / exit notice (Admin only)", other: "Other" } as const;

const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);

/** Keep only well-formed spots (anything else is dropped). */
export function cleanFields(raw: unknown): NoticeField[] {
  if (!Array.isArray(raw)) return [];
  const out: NoticeField[] = [];
  for (const f of raw.slice(0, 60)) {
    if (!f || typeof f !== "object") continue;
    const o = f as Record<string, unknown>;
    const k = o.k as FieldKey;
    if (!(k in FIELD_LABEL)) continue;
    const page = num(o.page, 0, 200), x = num(o.x, -5000, 5000), y = num(o.y, -5000, 5000), size = num(o.size, 6, 24);
    if (page === null || x === null || y === null || size === null) continue;
    const w = num(o.w, 20, 2000);
    const label = typeof o.label === "string" ? o.label.trim().slice(0, 40) : "";
    out.push({ k, page: Math.round(page), x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, size: Math.round(size), ...(w ? { w: Math.round(w) } : {}), ...(k === "text" ? { label: label || "Details" } : {}) });
  }
  return out;
}

/** The typed boxes a fill form needs: Reason and each named Other box (once each). */
export function typedBoxes(fields: NoticeField[]): { key: string; label: string; long: boolean }[] {
  const seen = new Set<string>(), out: { key: string; label: string; long: boolean }[] = [];
  for (const f of fields) {
    const key = f.k === "reason" ? "reason" : f.k === "text" ? `text:${f.label}` : "";
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, label: f.k === "reason" ? "Reason" : f.label ?? "Details", long: !!f.w });
  }
  return out;
}

/** Helvetica in a PDF only has Latin-1 letters; drop anything it can't draw. */
export const pdfSafe = (s: string) => s.normalize("NFKC").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/[^\x20-\x7e\xa0-\xff\n]/g, "");
