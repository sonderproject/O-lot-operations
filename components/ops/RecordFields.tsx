import { KIND, type Kind, type Rec } from "@/lib/ops/records";
import ChoiceField from "@/components/ops/ChoiceField";
import type { Choices } from "@/lib/ops/choices";

/**
 * The inputs for one tracker kind (shared by the add and edit forms). Repeated answers are
 * dropdowns (Admin's lists, or staff names) with "Other"; a new entry starts on today's date
 * with the person adding it as the staff member.
 */
export default function RecordFields({ kind, r, choices = {}, staffNames = [], today, me }: { kind: Kind; r?: Rec; choices?: Choices; staffNames?: string[]; today?: string; me?: string }) {
  const def = KIND[kind];
  const f = r?.fields ?? {};
  const adding = !r;
  return (
    <>
      <div className="grid2">
        <label>{def.dayLabel}<input className="input" type="date" name="day" defaultValue={r?.day ?? (adding ? today ?? "" : "")} /></label>
        {def.statuses.length > 0 && (
          <label>{kind === "income" ? "Action category" : "Status"}
            <select className="input" name="status" defaultValue={r?.status ?? (kind === "income" ? "" : def.statuses[0])}>
              <option value="">—</option>
              {def.statuses.map((x) => <option key={x}>{x}</option>)}
            </select></label>
        )}
        {def.fields.map((x) => (
          <label key={x.key}>{x.label}
            {x.list || x.staff ? (
              <ChoiceField name={`f_${x.key}`} label={x.label} max={x.max}
                options={x.staff ? [...new Set([...(me && adding && !staffNames.includes(me) ? [me] : []), ...staffNames])] : choices[x.list!] ?? []}
                defaultValue={f[x.key] ?? (adding && x.staff && me ? me : "")} />
            ) : x.type === "select" ? (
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
