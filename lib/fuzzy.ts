// Forgiving search for the referral directory: tolerates typos, plurals, word endings and
// "sounds like" spellings, and also surfaces related entries through search keywords.
export type DirItem = { id: string; section_code: string; need: string; resource: string; keywords: string };
export type DirSection = { code: string; title: string };
export type Hit = { item: DirItem; score: number };

const STOP = new Set(["a","an","the","for","and","or","of","to","in","on","with","my","me","i","need","needs","help","get","find","looking","want","some","free","near","how","do","can","where","is","are","it","at","by","please","who","what","about"]);

function stem(w: string): string {
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith("es")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

export function tokens(s: string, dropStop = false): string[] {
  return s.toLowerCase().replace(/&/g, " and ").split(/[^a-z0-9]+/).filter(Boolean)
    .filter((w) => !(dropStop && STOP.has(w))).map(stem);
}

/** Rough "how it sounds" key: ph→f, ck→k, soft/hard c, drops vowels after the first letter. */
function sound(w: string): string {
  let s = w.replace(/ph/g, "f").replace(/ck/g, "k").replace(/c(?=[eiy])/g, "s").replace(/c/g, "k")
    .replace(/z/g, "s").replace(/q/g, "k").replace(/x/g, "ks").replace(/([a-z])\1+/g, "$1");
  return s[0] + s.slice(1).replace(/[aeiouyhw]/g, "");
}

// Optimal string alignment distance (insert, delete, replace, swap neighbours).
function dist(a: string, b: string): number {
  const m = a.length, n = b.length;
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[m][n];
}

function tokenScore(q: string, d: string): number {
  if (q === d) return 1;
  if (q.length >= 3 && d.startsWith(q)) return 0.92;
  if (d.length >= 4 && q.startsWith(d)) return 0.8;
  if (q.length >= 4 && d.includes(q)) return 0.75;
  if (q.length >= 4 && d.length >= 3) {
    const maxEdits = q.length <= 5 ? 1 : q.length <= 8 ? 2 : 3;
    const e = dist(q, d);
    if (e <= maxEdits) return Math.max(0.5, 0.95 - 0.2 * e);
    // Typo in the middle of a longer word the person only half typed.
    const e2 = dist(q, d.slice(0, q.length));
    if (q.length >= 5 && e2 <= 1) return 0.7;
    if (sound(q) === sound(d)) return 0.7;
  }
  return 0;
}

type Doc = { item: DirItem; fields: { toks: string[]; w: number }[]; phrase: string };

export function buildIndex(items: DirItem[], sections: DirSection[]): Doc[] {
  const title = new Map(sections.map((s) => [s.code, s.title]));
  return items.map((item) => ({
    item,
    phrase: (item.need + " " + item.resource).toLowerCase(),
    fields: [
      { toks: tokens(item.need), w: 1 },
      { toks: tokens(item.resource), w: 0.85 },
      { toks: tokens(item.keywords), w: 0.85 },
      { toks: tokens(title.get(item.section_code) ?? ""), w: 0.55 },
    ],
  }));
}

export function search(index: Doc[], query: string, limit = 40): Hit[] {
  const q = tokens(query, true);
  if (q.length === 0) return [];
  const hits: Hit[] = [];
  for (const doc of index) {
    let total = 0, strong = 0;
    for (const qt of q) {
      let best = 0;
      for (const f of doc.fields) for (const dt of f.toks) {
        const s = tokenScore(qt, dt) * f.w;
        if (s > best) best = s;
      }
      total += best;
      if (best >= 0.6) strong++;
    }
    let score = total / q.length;
    if (doc.phrase.includes(query.toLowerCase().trim())) score += 0.15;
    if (strong > 0 && score >= 0.4) hits.push({ item: doc.item, score });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
