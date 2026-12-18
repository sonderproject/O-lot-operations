/** Every person has a face (Sonder style): initials on a soft tint picked from the name. */
export default function Avatar({ name, size = 26 }: { name: string; size?: number }) {
  const parts = (name || "?").trim().split(/\s+/);
  const initials = ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
  let h = 0;
  for (const c of name || "") h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return <span className={`av av-${(h % 6) + 1}`} style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden="true">{initials}</span>;
}
