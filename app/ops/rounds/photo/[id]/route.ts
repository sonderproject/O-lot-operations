import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase/server";
import { ROUNDS_ON } from "@/lib/ops/features";

export const runtime = "nodejs";

// Opens a round photo: signed-in members only, through a 60-second signed link; every open is logged.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!ROUNDS_ON) return new NextResponse("Not found", { status: 404 });
  const { id } = await params;
  const sb = await supabase();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("Not found", { status: 404 });
  const { data: r } = await sb.from("site_rounds").select("photo_path").eq("id", id).maybeSingle();
  if (!r?.photo_path) return new NextResponse("Not found", { status: 404 });
  const { error: logErr } = await sb.from("access_log").insert({ action: "download", what: `round photo ${id}` });
  if (logErr) return new NextResponse("Couldn't log this. Try again.", { status: 500 });
  const { data, error } = await sb.storage.from("ops-files").createSignedUrl(r.photo_path, 60);
  if (error || !data) return new NextResponse("Couldn't open the photo.", { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
