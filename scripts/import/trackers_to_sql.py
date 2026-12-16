"""Roster workbook trackers (.xlsx) -> SQL for public.records, tent animal counts and the map layout.

Owner's exception to the client-data rule (2026-12-16): these tabs come into the app:
Services Provided, Micro-Services Log, CM Appointments, Housing Tracker, Participant Grievances,
Treatment, Income tracker, Exits, Suspensions (client list), plus # Animals from Formulas and the tent layout from Map.
The Wi-Fi tab is never read.

The SQL holds client names: write it outside the repo and never commit it. The map layout
(tent codes and grid positions only, no names) is written to lib/ops/map-layout.ts.

Usage: python3 -I trackers_to_sql.py ROSTER.xlsx OUT.sql|OUT.json MAP.ts REPORT.md (.json also writes the .sql next to it)
"""
import datetime as dt, json, re, sys, zipfile, xml.etree.ElementTree as ET

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}
SKIP = {"wi-fi", "wifi"}


def read_book(path):
    z = zipfile.ZipFile(path)
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", NS):
            shared.append("".join(t.text or "" for t in si.iter("{%s}t" % NS["m"])))
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    book = {}
    for s in ET.fromstring(z.read("xl/workbook.xml")).find("m:sheets", NS):
        name = s.get("name").strip()
        if name.lower() in SKIP:
            continue
        target = rels[s.get("{%s}id" % NS["r"])].lstrip("/")
        target = target if target.startswith("xl/") else "xl/" + target
        rows = []
        for r in ET.fromstring(z.read(target)).iter("{%s}row" % NS["m"]):
            vals = {}
            for c in r.findall("m:c", NS):
                v, t = c.find("m:v", NS), c.get("t")
                if t == "inlineStr":
                    val = "".join(x.text or "" for x in c.iter("{%s}t" % NS["m"]))
                elif v is None:
                    continue
                elif t == "s":
                    val = shared[int(v.text)]
                else:
                    val = v.text
                n = 0
                for ch in re.match(r"[A-Z]+", c.get("r")).group():
                    n = n * 26 + ord(ch) - 64
                vals[n - 1] = (val or "").strip()
            rows.append([vals.get(i, "") for i in range(max(vals) + 1)] if vals else [])
        book[name] = rows
    return book


def day(v):
    v = (v or "").strip()
    if re.fullmatch(r"\d{5}(\.\d+)?", v):
        return (dt.date(1899, 12, 30) + dt.timedelta(days=int(float(v)))).isoformat()
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{2,4})", v)
    if m:
        y = int(m.group(3)); y = y + 2000 if y < 100 else y
        try:
            return dt.date(y, int(m.group(1)), int(m.group(2))).isoformat()
        except ValueError:
            return None
    return None


def clock(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return ""
    if not 0 <= f < 1:
        return ""
    mins = round(f * 1440)
    return f"{mins // 60:02d}:{mins % 60:02d}"


def tent(v):
    v = re.sub(r"\s+", "", (v or "").upper())
    return v if re.fullmatch(r"(V-)?[A-Z]{1,2}-?\d{1,3}", v) else ""


def is_sample(name, uid):
    return bool(re.match(r"(sample|test|example)\b", name.strip(), re.I)) or uid.upper() in {"1A2B3C4D5"}


def title(s):
    s = s.strip().strip(":")
    return s[:1].upper() + s[1:].lower() if s.isupper() else s


def sections(rows, must):
    """Yields (section_title, header_cols, row) for every data row under a header containing `must`."""
    sec, hdr = "", None
    for r in rows:
        cells = [c.strip() for c in r]
        filled = [c for c in cells if c]
        if not filled:
            continue
        if must in cells:
            hdr = {c.lower(): i for i, c in enumerate(cells) if c}
            continue
        if len(filled) == 1 and filled[0].isupper() and not re.search(r"\d", filled[0]):
            sec, hdr = title(filled[0]), None
            continue
        if hdr:
            yield sec, hdr, cells


def col(cells, hdr, *names):
    for n in names:
        i = hdr.get(n.lower())
        if i is not None and i < len(cells):
            return cells[i].strip()
    return ""


STATUS = {
    "service": [("complet", "Completed"), ("provided", "Provided"), ("progress", "In progress"), ("order", "Order placed"), ("waiting", "Order placed")],
    "appointment": [("complet", "Completed"), ("schedul", "Scheduled"), ("miss", "Missed"), ("no show", "Missed"), ("resched", "Rescheduled"), ("cancel", "Cancelled")],
    "housing": [("needs", "Needs to be completed"), ("progress", "In progress"), ("complet", "Completed")],
    "grievance": [("resolv", "Resolved"), ("review", "In review"), ("open", "Open")],
}
INCOME_ACTIONS = ["No income", "Already has income", "Has income/Disability", "Has benefits", "Needs benefits / restart",
                  "Connect to benefits", "Benefits restart", "Connect WRP", "Already in WRP"]


def status(kind, v, default=""):
    low = (v or "").lower()
    for k, out in STATUS.get(kind, []):
        if k in low:
            return out
    return default


def main(src, out_sql, out_map, out_report):
    b = read_book(src)
    recs, notes = [], []

    def add(kind, name, uid, t, d, st, fields, note):
        name, uid = (name or "").strip(), re.sub(r"\s+", "", uid or "")
        if not name or is_sample(name, uid):
            return
        fields = {k: v.strip()[:200] for k, v in fields.items() if v and v.strip()}
        recs.append(dict(kind=kind, client_name=name[:160], uid=uid[:60], tent=tent(t), day=d, status=st, fields=fields, note=(note or "").strip()[:2000]))

    for _, h, c in sections(b.get("Services Provided", []), "Service Requested"):
        st = col(c, h, "Status"); done = col(c, h, "Client Request Completed?")
        add("service", col(c, h, "Client Name"), col(c, h, "Clarity UID"), col(c, h, "Tent"), day(col(c, h, "Date Requested")),
            status("service", st, "Completed" if done.lower().startswith("y") else "Open"),
            {"item": col(c, h, "Service Requested"), "assigned": col(c, h, "Assigned To"),
             "follow_up": day(col(c, h, "Follow-Up Date")) or "", "completed_on": day(col(c, h, "Completion Date")) or ""},
            col(c, h, "Notes"))
    lists = b.get("Lists", [])
    cats = {r[0] for r in lists[1:] if r and r[0]}
    for _, h, c in sections(b.get("Micro-Services Log", []), "Service Category"):
        cat = col(c, h, "Service Category")
        add("service", col(c, h, "Client Name"), col(c, h, "Clarity ID"), "", day(col(c, h, "Date")), "Provided",
            {"category": cat if cat in cats else "", "item": "" if cat in cats else cat, "contact": col(c, h, "Contact Method"),
             "cls": col(c, h, "CLS Updated?"), "clarity": col(c, h, "Clarity Status"), "follow_up": day(col(c, h, "Next Check-In Due")) or ""},
            col(c, h, "Brief Service Note"))
    for sec, h, c in sections(b.get("CM Appointments", []), "Appointment Date"):
        add("appointment", col(c, h, "Participant"), col(c, h, "Clarity UID"), col(c, h, "Tent"), day(col(c, h, "Appointment Date")),
            status("appointment", col(c, h, "Appointment Status"), "Scheduled"),
            {"group": sec, "time": clock(col(c, h, "Appointment Time")), "referred_by": col(c, h, "Staff Member Referring"),
             "referred_on": day(col(c, h, "Date Referred")) or ""}, col(c, h, "Notes"))
    for sec, h, c in sections(b.get("Housing Tracker", []), "Case Manager"):
        add("housing", col(c, h, "Resident Name"), col(c, h, "Clarity UID"), col(c, h, "Tent"), day(col(c, h, "Interaction")),
            status("housing", col(c, h, "Status")), {"group": sec, "case_manager": col(c, h, "Case Manager"), "outside_cm": col(c, h, "Outside CM")},
            col(c, h, "Notes"))
    for _, h, c in sections(b.get("Participant Grievances", []), "Date Submitted"):
        add("grievance", col(c, h, "Name"), "", col(c, h, "Tent Number"), day(col(c, h, "Date Submitted")),
            status("grievance", col(c, h, "Status"), "Open"), {}, col(c, h, "Notes"))
    tsec = {"high needs clients": "High needs clients", "connected to services": "Connected to services", "detox / sober living": "Detox / sober living",
            "hospital": "Hospital", "hospice care": "Hospice care", "mental health facility": "Mental health facility", "other treatment": "Other treatment"}
    for sec, h, c in sections(b.get("Treatment ", b.get("Treatment", [])), "Client Name"):
        s = tsec.get(sec.lower(), "Other treatment")
        if s == "High needs clients":   # this section's columns are shifted: UID, staff, needs
            add("treatment", col(c, h, "Client Name"), col(c, h, "Primary Need"), col(c, h, "Tent #"), None, "",
                {"group": s, "assigned": col(c, h, "Assigned Staff"), "need": col(c, h, "Notes")}, "")
        elif s == "Connected to services":
            add("treatment", col(c, h, "Client Name"), "", col(c, h, "Tent #"), day(col(c, h, "Connection Date")), "",
                {"group": s, "assigned": col(c, h, "Referring staff"), "need": col(c, h, "Resource / Service")}, "")
        else:
            add("treatment", col(c, h, "Client Name"), col(c, h, "Clarity ID"), col(c, h, "Tent #"), day(col(c, h, "Admission / Referral Date")), "",
                {"group": s, "need": col(c, h, "Facility / Program")}, "")
    for _, h, c in sections(b.get("Income tracker", []), "Income Source"):
        act = col(c, h, "Action Category")
        act = next((a for a in INCOME_ACTIONS if a.lower() == act.lower()), "")
        mon = re.sub(r"[^\d.]", "", col(c, h, "Monthly Income"))
        add("income", col(c, h, "Resident Name"), col(c, h, "Clarity UID"), col(c, h, "Tent"), day(col(c, h, "Date of Contact")), act,
            {"source": col(c, h, "Income Source"), "monthly": mon if re.fullmatch(r"\d{1,7}(\.\d{1,2})?", mon) else "",
             "wrp": col(c, h, "WRP / Certifications"), "benefits": col(c, h, "Benefits"), "needs": col(c, h, "Needs Benefits/ Restart")}, "")
    for _, h, c in sections(b.get("Exits", []), "Reason for Exit"):
        cl = col(c, h, "Clarity").lower()
        add("exit", col(c, h, "Resident Name"), col(c, h, "Clarity UID"), col(c, h, "Tent #"), day(col(c, h, "Exit Date")), "",
            {"reason": col(c, h, "Reason for Exit"), "suspension": col(c, h, "Suspension Time"), "intake_on": day(col(c, h, "Intake Date")) or "",
             "clarity": "Yes" if cl.startswith("y") else "No" if cl.startswith("n") else ""}, col(c, h, "Notes"))

    today = dt.date.today().isoformat()
    for _, h, c in sections(b.get("Suspensions", []), "Client UID"):
        start, stop = day(col(c, h, "Suspension Start Date")), day(col(c, h, "Suspension End Date")) or ""
        note = col(c, h, "Notes"); tier = col(c, h, "O Lot Tier").upper().replace("TIER", "").replace("L", "I").strip()
        st = "Appeal approved" if "appeal approved" in note.lower() else "Active" if stop and stop >= today else "Ended"
        add("suspension", col(c, h, "Client Name"), col(c, h, "Client UID"), "", start, st,
            {"end_on": stop, "reason": col(c, h, "Reason for Suspension"), "tier": tier if tier in ("II", "V") else "",
             "intake_on": day(col(c, h, "Intake Date")) or ""}, note)

    # Animals per tent (Formulas tab).
    animals = []
    for r in b.get("Formulas", [])[1:]:
        if len(r) > 2 and tent(r[0]) and re.fullmatch(r"\d{1,2}", r[2] or ""):
            animals.append((tent(r[0]), int(r[2])))

    # Map layout: tent codes and grid positions only.
    sites, cur = {"S2": [], "SV": []}, None
    for ri, r in enumerate(b.get("Map", [])):
        for ci, v in enumerate(r):
            m = re.match(r"((V-)?[A-Z]{1,2}\d{1,3})\b", (v or "").strip())
            if m:
                code = m.group(1)
                sites["SV" if code.startswith("V-") else "S2"].append((ri, ci, code))

    if out_sql.endswith(".json"):   # same data as JSON, for loading through the app's API instead of SQL
        with open(out_sql, "w") as f:
            json.dump({"records": recs, "animals": animals}, f)
        out_sql = out_sql[:-5] + ".sql"
    def q(s):
        return "null" if s is None else "'" + str(s).replace("'", "''") + "'"
    with open(out_sql, "w") as f:
        f.write("begin;\n")
        for i in range(0, len(recs), 200):
            f.write("insert into public.records (kind, client_name, uid, tent, day, status, fields, note) values\n")
            f.write(",\n".join(f"({q(r['kind'])},{q(r['client_name'])},{q(r['uid'])},{q(r['tent'])},{q(r['day'])},{q(r['status'])},{q(json.dumps(r['fields']))}::jsonb,{q(r['note'])})" for r in recs[i:i + 200]))
            f.write(";\n")
        f.write("update public.records r set participant_id = p.id from public.participants p where r.participant_id is null and p.active and r.uid <> '' and upper(p.uid) = upper(r.uid);\n")
        for t, n in animals:
            f.write(f"update public.tents set animals = {min(n, 20)} where code = {q(t)};\n")
        f.write("commit;\n")

    with open(out_map, "w") as f:
        f.write("// Generated by scripts/import/trackers_to_sql.py from the roster's Map tab: tent codes and grid positions only.\n")
        f.write("export type MapCell = [row: number, col: number, code: string];\n")
        f.write("export const MAP_LAYOUT: Record<string, MapCell[]> = {\n")
        for s, cells in sites.items():
            r0 = min((c[0] for c in cells), default=0); c0 = min((c[1] for c in cells), default=0)
            f.write(f"  {s}: [" + ", ".join(f"[{(r - r0) // 2},{c - c0},\"{code}\"]" for r, c, code in cells) + "],\n")
        f.write("};\n")

    from collections import Counter
    by = Counter(r["kind"] for r in recs)
    with open(out_report, "w") as f:
        f.write("# Tracker import\n\nCounts only, no names.\n\n| Tracker | Rows |\n|---|---|\n")
        for k in ["service", "appointment", "housing", "grievance", "treatment", "income", "exit", "suspension"]:
            f.write(f"| {k} | {by.get(k, 0)} |\n")
        f.write(f"\nTents with animal counts: {len(animals)}. Map cells: S2 {len(sites['S2'])}, SV {len(sites['SV'])}. Wi-Fi tab not read.\n")
    print(open(out_report).read())


if __name__ == "__main__":
    main(*sys.argv[1:5])
