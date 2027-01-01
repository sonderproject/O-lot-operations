
export type ItemList = { id: string; name: string; created_at: string; closed_at: string | null };
export type ItemRow = { id: string; list_id: string; participant_id: string | null; client_name: string; uid: string; tent_code: string; qty: number; given_at: string; given_by: string | null };

export const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric" });
