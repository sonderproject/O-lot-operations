export type FieldType = "text" | "textarea" | "choice" | "date" | "checkbox";
export type Field = { id: string; label: string; type: FieldType; required: boolean; options?: string[] };

const TYPES: FieldType[] = ["text", "textarea", "choice", "date", "checkbox"];

/** One line per field: Label | type | required | option1, option2 */
export function parseFieldLines(text: string): Field[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((line, i) => {
    const [label, type = "text", req = "", opts = ""] = line.split("|").map((s) => s.trim());
    const t = (TYPES.includes(type as FieldType) ? type : "text") as FieldType;
    return {
      id: `f${i + 1}`,
      label,
      type: t,
      required: /^(req|required|yes|y|\*)/i.test(req),
      ...(t === "choice" ? { options: opts.split(",").map((s) => s.trim()).filter(Boolean) } : {}),
    };
  }).filter((f) => f.label);
}

export function fieldsToLines(fields: Field[]): string {
  return fields.map((f) => [f.label, f.type, f.required ? "required" : "", f.options?.join(", ") ?? ""].join(" | ").replace(/( \| )+$/, "")).join("\n");
}
