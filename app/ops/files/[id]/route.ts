import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

// Opens an uploaded file. Signed-in members only (RLS on files and storage); every open is logged.
// Default: download through a 60-second signed link.
// ?for=print (blank forms): PDFs and photos open in the browser (60-second signed link) for printing.
// ?for=send (blank forms): the file itself from this site, for the phone's share menu.
// ?for=print also opens a served notice (the filled copy on a client's file) for printing.
// ?for=edit (Admin, PDF templates): the file itself, for placing the fill-in spots.
const INLINE = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"]);

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const use = new URL(req.url).searchParams.get("for");
  const sb = await supabase();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("Not found", { status: 404 });
  const { data: f } = await sb.from("files").select("id,name,path,mime,kind,category").eq("id", id).maybeSingle();
  if (!f) return new NextResponse("Not found", { status: 404 });
  const served = f.kind === "client" && (f.category === "notice" || f.category === "tos");
  if (use === "print" && f.kind !== "template" && !served) return new NextResponse("Only blank forms and notices can be printed from here.", { status: 403 });
  if ((use === "send" || use === "edit") && f.kind !== "template") return new NextResponse("Only blank forms can be sent from here.", { status: 403 });
  const how = use === "print" || use === "send" || use === "edit" ? ` (${use})` : "";
  const { error: logErr } = await sb.from("access_log").insert({ action: "download", what: `file ${f.id}${how}` });
  if (logErr) return new NextResponse("Couldn't log this. Try again.", { status: 500 });

  if (use === "send" || use === "edit") {
    const { data: blob, error } = await sb.storage.from("ops-files").download(f.path);
    if (error || !blob) return new NextResponse("Couldn't open the file.", { status: 500 });
    const ascii = f.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    return new NextResponse(blob.stream(), {
      headers: {
        "Content-Type": f.mime,
        "Content-Disposition": `${use === "edit" ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
        "Cache-Control": "private, no-store",
      },
    });
  }

  const inline = use === "print" && INLINE.has(f.mime);
  const { data, error } = await sb.storage.from("ops-files").createSignedUrl(f.path, 60, inline ? undefined : { download: f.name });
  if (error || !data) return new NextResponse("Couldn't open the file.", { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
