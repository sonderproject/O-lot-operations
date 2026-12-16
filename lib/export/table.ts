import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";

// One table (or several, for "Export everything") as PDF, Excel or CSV. Modeled on Surfdesk's
// lib/export/table.ts (read-only reference). Routes using this need the Node.js runtime, and
// pdfkit's font data is traced into the bundle in next.config.mjs.

export type ExportTable = { title: string; meta: string; headers: string[]; body: string[][] };
export type ExportFormat = "pdf" | "xlsx" | "csv";
export const CONTENT_TYPES: Record<ExportFormat, string> = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv; charset=utf-8",
};

export const fileStem = (name: string) => name.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "export";

/** CSV cell: quoted, and formula-looking text neutralised so Excel won't run it. */
function csvCell(v: string): string {
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${s.replace(/"/g, '""')}"`;
}
/** Excel cells: same guard against formula injection. */
const safe = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

export async function render(format: ExportFormat, tables: ExportTable[]): Promise<Buffer> {
  if (format === "csv") {
    const t = tables[0];
    return Buffer.from("\uFEFF" + [t.headers, ...t.body].map((r) => r.map((c) => csvCell(c ?? "")).join(",")).join("\r\n"), "utf8");
  }
  if (format === "xlsx") return toXlsx(tables);
  return toPdf(tables);
}

async function toXlsx(tables: ExportTable[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "O-lot Ops";
  const used = new Set<string>();
  for (const { title, headers, body } of tables) {
    let name = title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet";
    for (let i = 2; used.has(name); i++) name = `${name.slice(0, 28)} ${i}`;
    used.add(name);
    const ws = wb.addWorksheet(name);
    ws.addRow(headers);
    body.forEach((r) => ws.addRow(r.map((c) => safe(c ?? ""))));
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    if (headers.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
    ws.columns.forEach((col, i) => {
      const longest = Math.max(headers[i]?.length ?? 4, ...body.map((r) => (r[i] ?? "").length));
      col.width = Math.min(Math.max(longest + 2, 6), 50);
    });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function toPdf(tables: ExportTable[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "LETTER", layout: "landscape", margin: 36, autoFirstPage: false });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    // Built-in Helvetica only covers Latin-1; swap the few symbols we use.
    const pdfSafe = (v: string) => (v ?? "").replace(/[✓✔]/g, "Yes").replace(/[–—]/g, "-").replace(/[^\x09\x0a\x0d\x20-\xff]/g, "");
    for (const { title, meta, headers, body } of tables) {
      doc.addPage();
      const left = doc.page.margins.left;
      const usable = doc.page.width - left - doc.page.margins.right;
      const w = usable / Math.max(headers.length, 1);
      const pad = 3;
      const size = headers.length > 9 ? 7 : 8.5;
      doc.font("Helvetica-Bold").fontSize(16).fillColor("#000").text(title);
      doc.font("Helvetica-Oblique").fontSize(9).fillColor("#666").text(meta);
      doc.moveDown(0.6).fillColor("#000");
      const drawRow = (cells: string[], bold: boolean) => {
        doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size);
        const h = Math.max(...cells.map((v) => doc.heightOfString(pdfSafe(v) || " ", { width: w - pad * 2 }))) + pad * 2;
        if (doc.y + h > doc.page.height - doc.page.margins.bottom) {
          doc.addPage();
          if (!bold) drawRow(headers, true);
          doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size);
        }
        const y = doc.y;
        if (bold) doc.rect(left, y, usable, h).fill("#eeeeee").fillColor("#000");
        cells.forEach((v, i) => {
          doc.rect(left + i * w, y, w, h).lineWidth(0.5).strokeColor("#bbbbbb").stroke();
          doc.text(pdfSafe(v), left + i * w + pad, y + pad, { width: w - pad * 2 });
        });
        doc.x = left;
        doc.y = y + h;
      };
      drawRow(headers, true);
      body.forEach((r) => drawRow(r, false));
      if (!body.length) doc.moveDown().font("Helvetica-Oblique").text("Nothing to export.", left);
    }
    if (!tables.length) doc.addPage().text("Nothing to export.");
    doc.end();
  });
}
