import { createClient } from "@supabase/supabase-js";

/** Cookie-less client for public pages. Reads only what the anon policies allow. */
export function publicClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
}

export type Resource = { id: string; title: string; description: string; category: string; url: string | null; file_path: string | null };

export function resourceHref(r: Pick<Resource, "url" | "file_path">): string | null {
  if (r.url) return r.url;
  if (r.file_path) return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/resources/${r.file_path.split("/").map(encodeURIComponent).join("/")}`;
  return null;
}

export const FORMS_CATEGORY = "Forms";
