import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase/server";

// Opens an uploaded file: a 60-second signed link, logged. Signed-in members only (RLS on files and storage).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabase();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", _req.url));
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("Not found", { status: 404 });
  const { data: f } = await sb.from("files").select("id,name,path").eq("id", id).maybeSingle();
  if (!f) return new NextResponse("Not found", { status: 404 });
  const { data, error } = await sb.storage.from("ops-files").createSignedUrl(f.path, 60, { download: f.name });
  if (error || !data) return new NextResponse("Couldn't open the file.", { status: 500 });
  await sb.from("access_log").insert({ action: "download", what: `file ${f.id}` });
  return NextResponse.redirect(data.signedUrl);
}
