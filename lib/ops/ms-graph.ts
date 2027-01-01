import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Microsoft sign-in and Graph calls for the Excel link (owner, 2026-12-18). Delegated: the Admin
// signs in once with their work account and the app edits a workbook in that person's own OneDrive
// (Files.ReadWrite only, not every file they can reach: 2027-01-01, so it is less likely to need IT).
// Needs MS_CLIENT_ID and MS_CLIENT_SECRET in Vercel (an app registered in Microsoft Entra), plus
// SUPABASE_SERVICE_ROLE_KEY. The refresh token is kept encrypted (key from MS_CLIENT_SECRET).

export const MS_SCOPES = "offline_access User.Read Files.ReadWrite";
const GRAPH = "https://graph.microsoft.com/v1.0";
const tenant = () => process.env.MS_TENANT || "organizations";
export const msReady = () => Boolean(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET && process.env.SUPABASE_SERVICE_ROLE_KEY);
export const redirectUri = () => `${(process.env.APP_URL || "https://olotopscmrcrs.vercel.app").replace(/\/$/, "")}/api/ms/callback`;

const key = () => createHash("sha256").update(`olot-ms-token:${process.env.MS_CLIENT_SECRET ?? ""}`).digest();
export function seal(s: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(s, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}
export function unseal(s: string): string {
  const [iv, tag, enc] = s.split(".").map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

export function authorizeUrl(state: string): string {
  const q = new URLSearchParams({
    client_id: process.env.MS_CLIENT_ID ?? "", response_type: "code", redirect_uri: redirectUri(),
    response_mode: "query", scope: MS_SCOPES, state, prompt: "select_account",
  });
  return `https://login.microsoftonline.com/${tenant()}/oauth2/v2.0/authorize?${q}`;
}

type Tokens = { access_token: string; refresh_token?: string };
async function token(form: Record<string, string>): Promise<Tokens> {
  const res = await fetch(`https://login.microsoftonline.com/${tenant()}/oauth2/v2.0/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.MS_CLIENT_ID ?? "", client_secret: process.env.MS_CLIENT_SECRET ?? "", scope: MS_SCOPES, ...form }),
    cache: "no-store",
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new MsError(`Microsoft sign-in failed (${j.error || res.status}). Connect Microsoft again.`, false);
  return j;
}
export const codeTokens = (code: string) => token({ grant_type: "authorization_code", code, redirect_uri: redirectUri() });
export const refreshTokens = (refresh: string) => token({ grant_type: "refresh_token", refresh_token: refresh });

/** retry = the call may work later (busy, offline); otherwise it needs a person (sign-in, access, missing sheet). */
export class MsError extends Error {
  retry: boolean;
  constructor(msg: string, retry: boolean) { super(msg); this.retry = retry; }
}

export class Graph {
  session = "";
  private access: string;
  constructor(access: string) { this.access = access; }
  async call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${GRAPH}${path}`, {
        method,
        headers: { Authorization: `Bearer ${this.access}`, "Content-Type": "application/json", ...(this.session ? { "workbook-session-id": this.session } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
      });
      if ((res.status === 429 || res.status === 503 || res.status === 504) && attempt < 2) {
        await new Promise((r) => setTimeout(r, Math.min(8, Number(res.headers.get("retry-after")) || 2 * (attempt + 1)) * 1000));
        continue;
      }
      if (res.status === 204) return undefined as T;
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        const code = j?.error?.code ?? res.status;
        const msg = res.status === 401 ? "Microsoft sign-in expired. Connect Microsoft again."
          : res.status === 403 ? "Your Microsoft account can't edit this file. Ask the file's owner for edit access."
          : res.status === 404 ? "File or sheet not found. Check the link in Admin."
          : res.status === 423 || code === "EditModeCannotAcquireLock" ? "The file is locked (open in desktop Excel with edits pending). It will try again."
          : `Microsoft said: ${code}`;
        throw new MsError(msg, res.status >= 500 || res.status === 423 || res.status === 429 || code === "EditModeCannotAcquireLock");
      }
      return j as T;
    }
  }
}

/** A sharing link -> the file's drive and item ids. */
export function shareId(url: string): string {
  return "u!" + Buffer.from(url.trim(), "utf8").toString("base64").replace(/=+$/, "").replace(/\//g, "_").replace(/\+/g, "-");
}
