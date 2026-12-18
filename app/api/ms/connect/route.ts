import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { authorizeUrl, msReady } from "@/lib/ops/ms-graph";

// Admin taps "Connect Microsoft": off to Microsoft's sign-in, back to /api/ms/callback.
export const dynamic = "force-dynamic";

export async function GET() {
  await requireAdmin();
  if (!msReady()) return NextResponse.redirect(new URL("/ops/admin/excel?err=setup", process.env.APP_URL || "https://olotopscmrcrs.vercel.app"));
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authorizeUrl(state));
  res.cookies.set("olot_ms_state", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/ms/callback", maxAge: 600 });
  return res;
}
