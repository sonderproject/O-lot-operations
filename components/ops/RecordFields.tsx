import { KIND, type Kind, type Rec } from "@/lib/ops/records";

/** The inputs for one tracker kind (shared by the add and edit forms). */
export default function RecordFields({ kind, r }: { kind: Kind; r?: Rec }) {
  const def = KIND[kind];
  const f = r?.fields ?? {};
  return (
    <>
      <div className="grid2">
        <label>{def.dayLabel}<input className="input" type="date" name="day" defaultValue={r?.day ?? ""} /></label>
        {def.statuses.length > 0 && (
          <label>{kind === "income" ? "Action category" : "Status"}
            <select className="input" name="status" defaultValue={r?.status ?? (kind === "income" ? "" : def.statuses[0])}>
              <option value="">—</option>
              {def.statuses.map((x) => <option key={x}>{x}</option>)}
            </select></label>
        )}
        {def.fields.map((x) => (
          <label key={x.key}>{x.label}
            {x.type === "select" ? (
              <select className="input" name={`f_${x.key}`} defaultValue={f[x.key] ?? ""}>
                <option value="">—</option>
                {x.options?.map((o) => <option key={o}>{o}</option>)}
              </select>
            ) : (
              <input className="input" name={`f_${x.key}`} defaultValue={f[x.key] ?? ""}
                type={x.type === "date" ? "date" : x.type === "time" ? "time" : "text"}
                inputMode={x.type === "number" ? "decimal" : undefined} maxLength={x.max ?? 200} />
            )}
          </label>
        ))}
      </div>
      <label>Notes<textarea name="note" defaultValue={r?.note ?? ""} maxLength={2000} rows={3} /></label>
    </>
  );
}
