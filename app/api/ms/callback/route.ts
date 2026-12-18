import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/server";
import { codeTokens, Graph, MsError, msReady, seal } from "@/lib/ops/ms-graph";

// Microsoft sends the Admin back here with a one-time code. The refresh token is kept sealed.
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const me = await requireAdmin();
  const back = (q: string) => {
    const res = NextResponse.redirect(new URL(`/ops/admin/excel?${q}`, process.env.APP_URL || req.nextUrl.origin));
    res.cookies.delete({ name: "olot_ms_state", path: "/api/ms/callback" });
    return res;
  };
  if (!msReady()) return back("err=setup");
  const p = req.nextUrl.searchParams;
  const state = p.get("state") ?? "", want = req.cookies.get("olot_ms_state")?.value ?? "";
  if (!state || state.length !== want.length || !timingSafeEqual(Buffer.from(state), Buffer.from(want))) return back("err=state");
  if (p.get("error")) return back(p.get("error") === "access_denied" ? "err=denied" : "err=consent");
  const code = p.get("code");
  if (!code) return back("err=state");
  try {
    const t = await codeTokens(code);
    if (!t.refresh_token) return back("err=consent");
    const who = await new Graph(t.access_token).call<{ mail?: string; userPrincipalName?: string }>("GET", "/me?$select=mail,userPrincipalName");
    const { error } = await adminClient().from("ms_link").update({
      account: who.mail || who.userPrincipalName || "Microsoft account", refresh_enc: seal(t.refresh_token),
      connected_by: me.id, connected_at: new Date().toISOString(), last_error: null,
    }).eq("id", 1);
    return back(error ? "err=save" : "ok=connected");
  } catch (e) {
    return back(e instanceof MsError ? "err=signin" : "err=save");
  }
}
