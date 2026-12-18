import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import DirectoryBrowser from "@/components/DirectoryBrowser";
import PageHead from "@/components/ui/PageHead";
import { LifeBuoy } from "lucide-react";

// The referral directory the app started as (public /directory), inside the staff app too
// (owner, 2026-12-18). Same data and search; Admin edits it from here.
export default async function Resources() {
  const me = await requireUser();
  const sb = await supabase();
  const [{ data: sections }, { data: items }] = await Promise.all([
    sb.from("directory_sections").select("code,title,kind,footer").order("sort"),
    sb.from("directory_items").select("id,section_code,need,resource,keywords").order("section_code").order("sort").limit(2000),
  ]);
  return (
    <>
      <PageHead icon={LifeBuoy} area="clients" eyebrow="San Diego referral directory" title="Resources"
        sub="Find where to refer a client for a need. Type what they need, like food, ID, dentist or rent. Check eligibility and availability before you refer.">
        {me.role === "admin" && <Link className="btn small" href="/ops/resources/edit">Edit directory</Link>}
      </PageHead>
      <DirectoryBrowser sections={sections ?? []} items={items ?? []} />
    </>
  );
}
