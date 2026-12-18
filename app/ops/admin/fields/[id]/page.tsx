import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import NoticeFieldEditor from "@/components/ops/NoticeFieldEditor";
import { cleanFields } from "@/lib/ops/notices";

// Admin: place the fill-in spots on a notice PDF (owner, 2026-12-17).
export default async function NoticeFields({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { data: d } = await (await supabase()).from("files").select("id,name,mime,category,fields").eq("id", id).eq("kind", "template").maybeSingle();
  if (!d || d.mime !== "application/pdf") notFound();
  return (
    <>
      <div><Link href="/ops/admin#documents" className="muted">‹ Admin panel</Link><h1 className="page-title">Fill-in spots</h1>
        <p className="muted" style={{ margin: 0 }}>{d.name}. Client name, tent, Clarity ID, site and your name fill in by themselves; Reason and Other boxes are typed when filling. The notice&apos;s own text and layout stay exactly as they are.</p></div>
      <NoticeFieldEditor id={d.id} initial={cleanFields(d.fields)} />
    </>
  );
}
