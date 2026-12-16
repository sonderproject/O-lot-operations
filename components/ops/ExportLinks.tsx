/** PDF / Excel / CSV download links for one list. Every export is logged (owner, 2026-12-16). */
export default function ExportLinks({ list, status = "", label = "Export" }: { list: string; status?: string; label?: string }) {
  const href = (format: string) => `/ops/export?${new URLSearchParams({ list, format, ...(status ? { status } : {}) })}`;
  return (
    <span className="row" style={{ gap: 6 }}>
      <span className="muted" style={{ fontSize: ".85rem" }}>{label}</span>
      <a className="btn small" href={href("pdf")}>PDF</a>
      <a className="btn small" href={href("xlsx")}>Excel</a>
      <a className="btn small" href={href("csv")}>CSV</a>
    </span>
  );
}
