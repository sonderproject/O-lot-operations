"use server";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";

export type SearchHit = { kind: "tent" | "client"; label: string; sub: string; href: string };

/**
 * Jump-to search (Menu): tents and current clients. Loaded only when the search opens, signed in
 * only (row-level security applies). The phone filters the list itself, so names never go into
 * URLs; links carry ids only.
 */
export async function searchIndex(): Promise<SearchHit[]> {
  await requireUser();
  const sb = await supabase();
  const [{ data: tents }, { data: people }, { data: sites }] = await Promise.all([
    sb.from("tents").select("id,code,site_code"),
    sb.from("participants").select("full_name,uid,tent_id").eq("active", true),
    sb.from("sites").select("code,name"),
  ]);
  const siteName = new Map((sites ?? []).map((s) => [s.code, s.name as string]));
  const tent = new Map((tents ?? []).map((t) => [t.id, t]));
  const show = (code: string) => code.replace(/^V-/, "");
  return [
    ...(tents ?? []).map((t) => ({ kind: "tent" as const, label: `Tent ${show(t.code)}`, sub: siteName.get(t.site_code) ?? t.site_code, href: `/ops/tents/${t.id}` })),
    ...(people ?? []).map((p) => {
      const t = p.tent_id ? tent.get(p.tent_id) : null;
      return { kind: "client" as const, label: p.full_name, sub: [t ? `Tent ${show(t.code)}` : "No tent", p.uid ? `UID ${p.uid}` : ""].filter(Boolean).join(" · "), href: t ? `/ops/tents/${t.id}` : "/ops/tents" };
    }),
  ];
}
