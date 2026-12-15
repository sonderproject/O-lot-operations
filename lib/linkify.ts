export type Part = { text: string; href?: string };

// Order matters: emails, then web addresses, then phone numbers (so "211sandiego.org" stays a website).
const RE = new RegExp(
  [
    String.raw`[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}`, // email
    String.raw`(?:https?:\/\/)?(?:[A-Za-z0-9-]+\.)+(?:org|com|gov|edu|net|us)(?:\/[^\s•;,)]*)?`, // website
    String.raw`(?<![\d-])(?:\d{3}-\d{3}-\d{4}|\(\d{3}\)\s?\d{3}-\d{4}|2-1-1|211|988|911)(?![\d-])`, // phone
  ].join("|"),
  "gi",
);

/** Splits text into plain and linked parts: phones -> tel:, emails -> mailto:, websites -> https:. */
export function splitLinks(text: string): Part[] {
  const parts: Part[] = [];
  let last = 0;
  for (const m of text.matchAll(RE)) {
    let raw = m[0];
    const start = m.index ?? 0;
    // Don't swallow sentence punctuation that follows an address.
    const trail = raw.match(/[.:]+$/)?.[0] ?? "";
    if (trail) raw = raw.slice(0, -trail.length);
    if (!raw) continue;
    let href: string;
    if (raw.includes("@")) href = `mailto:${raw}`;
    else if (/^[\d(]/.test(raw) && !/[a-z]/i.test(raw)) href = `tel:${raw === "2-1-1" ? "211" : raw.replace(/\D/g, "")}`;
    else href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: raw, href });
    last = start + raw.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export function hasLinks(text: string): boolean {
  return splitLinks(text).some((p) => p.href);
}
