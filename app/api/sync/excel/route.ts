import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/server";
import { fromSheetRow } from "@/lib/ops/excel-map";
import { KINDS, type Kind } from "@/lib/ops/records";

// Excel -> App (owner, 2026-12-17: back end now, Microsoft connection later). The future
// connector posts rows edited in one tracker sheet. Off until EXCEL_SYNC_SECRET (32+ characters)
// and the server key are set in Vercel. Every call is signed: header x-olot-timestamp (unix
// seconds, within 5 minutes) and x-olot-signature = hex HMAC-SHA256 of "<timestamp>.<body>".
// Body: { "kind": "service", "headers": [...sheet headers], "rows": [{ "values": [...], "modified_at": "...", "app_id": "..." }] }
// The sheets never get extra columns (owner, 2026-12-18): app_id is the connector's own link for a row
// it already knows (matched by rowKey in lib/ops/excel-map.ts); rows without one are new entries.
export const dynamic = "force-dynamic";

const MAX_BYTES = 2_000_000;
const MAX_ROWS = 2000;

export async function POST(req: Request) {
  const secret = process.env.EXCEL_SYNC_SECRET ?? "";
  if (secret.length < 32 || !process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: "Excel sync is not connected" }, { status: 503 });

  const body = await req.text();
  if (body.length > MAX_BYTES) return NextResponse.json({ error: "Too large" }, { status: 413 });
  const ts = Number(req.headers.get("x-olot-timestamp"));
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  const want = createHmac("sha256", secret).update(`${ts}.${body}`).digest();
  const got = Buffer.from(req.headers.get("x-olot-signature") ?? "", "hex");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return NextResponse.json({ error: "Bad signature" }, { status: 401 });

  let msg: { kind?: string; headers?: unknown; rows?: unknown };
  try { msg = JSON.parse(body); } catch { return NextResponse.json({ error: "Bad JSON" }, { status: 400 }); }
  const kind = KINDS.find((k) => k.kind === msg.kind)?.kind as Kind | undefined;
  if (!kind || !Array.isArray(msg.headers) || !Array.isArray(msg.rows) || msg.rows.length > MAX_ROWS) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const headers = msg.headers.map(String);
  const rows = (msg.rows as { values?: unknown[]; modified_at?: string; app_id?: string }[])
    .filter((r) => Array.isArray(r?.values))
    .map((r) => fromSheetRow(kind, headers, r.values!, typeof r.modified_at === "string" ? r.modified_at : null, typeof r.app_id === "string" ? r.app_id : null));

  const { data, error } = await adminClient().rpc("excel_apply", { p_kind: kind, p_rows: rows });
  if (error) return NextResponse.json({ error: "Could not apply" }, { status: 500 });
  return NextResponse.json(data);
}
