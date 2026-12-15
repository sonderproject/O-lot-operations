import DirectoryBrowser from "@/components/DirectoryBrowser";
import { publicClient } from "@/lib/public";

export const revalidate = 60;

export default async function Directory() {
  const sb = publicClient();
  const [{ data: sections }, { data: items }] = await Promise.all([
    sb.from("directory_sections").select("code,title,kind,footer").order("sort"),
    sb.from("directory_items").select("id,section_code,need,resource,keywords").order("section_code").order("sort").limit(2000),
  ]);
  return (
    <>
      <div><div className="eyebrow">San Diego</div><h1 className="page-title">Supportive services referral directory</h1>
        <p className="muted">Find the right referral resource for a need. Working directory: verify eligibility and availability before referral.</p></div>
      <DirectoryBrowser sections={sections ?? []} items={items ?? []} />
    </>
  );
}
