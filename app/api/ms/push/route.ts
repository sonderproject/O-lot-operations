import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/server";
import { msReady } from "@/lib/ops/ms-graph";
import { pushToExcel } from "@/lib/ops/excel-push";

// Called every 2 minutes by the database (pg_cron job olot-excel-push) while tracker changes wait.
// The header x-olot-cron must match ms_link.cron_token, which only the database and server know.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!msReady()) return NextResponse.json({ error: "Not connected" }, { status: 503 });
  const got = req.headers.get("x-olot-cron") ?? "";
  const { data } = await adminClient().from("ms_link").select("cron_token").eq("id", 1).maybeSingle();
  const want = data?.cron_token ?? "";
  if (!got || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) return NextResponse.json({ error: "No" }, { status: 401 });
  const r = await pushToExcel();
  return NextResponse.json({ ok: r.ok, added: r.report?.added ?? 0, updated: r.report?.updated ?? 0 });
}
