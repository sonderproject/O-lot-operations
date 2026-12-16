"""Resident roster (.xlsx) -> SQL for public.tents and public.participants.

Reads only the "Roster" tab and only tent, participant name and Clarity UID (client data rule:
full name, tent number, UID; nothing else). Every other tab (exits, suspensions, high needs,
Wi-Fi, etc.) is ignored. The SQL holds client names, so write it outside the repo and never
commit it. The report lists counts and tent codes only, no names.

Usage: python3 -I roster_to_sql.py ROSTER.xlsx OUT.sql REPORT.md
Tier II tents (A1..I20) go to site S2 (Site 2); "V-..." tents go to site SV (Site V).
"""
import re, sys, zipfile, xml.etree.ElementTree as ET

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}


def read_sheet(path, wanted):
    # Raw XML reader: the org's workbook has a stylesheet openpyxl refuses to load.
    z = zipfile.ZipFile(path)
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", NS):
            shared.append("".join(t.text or "" for t in si.iter("{%s}t" % NS["m"])))
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    for s in ET.fromstring(z.read("xl/workbook.xml")).find("m:sheets", NS):
        if s.get("name").strip().lower() != wanted:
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
                vals[n - 1] = val
            if vals:
                rows.append([str(vals.get(i, "")).strip() for i in range(max(vals) + 1)])
        return rows
    sys.exit(f"No '{wanted}' tab in the workbook")


def q(s):
    return "'" + s.replace("'", "''") + "'"


def main(src, out_sql, out_report):
    rows = read_sheet(src, "roster")
    head = next(i for i, r in enumerate(rows) if len(r) > 3 and r[1] == "Tent")
    col = {name: i for i, name in enumerate(rows[head])}
    t_i, n_i, u_i = col["Tent"], col["Participant Name"], col["Clarity UID"]
    tents, people, flags, seen_uid = [], [], [], set()
    for r in rows[head + 1:]:
        r = r + [""] * (max(t_i, n_i, u_i) + 1 - len(r))
        tent, name, uid = r[t_i], re.sub(r"\s+", " ", r[n_i]).strip(), r[u_i].replace(" ", "").upper()
        if not re.fullmatch(r"(V-)?[A-Za-z]\d+", tent):
            continue  # totals, legend and blank rows under the table
        site = "SV" if tent.upper().startswith("V-") else "S2"
        low = name.lower()
        offline = bool(re.fullmatch(r"of+l?ine", low))  # also catches the "Offine" typo
        if offline and low != "offline":
            flags.append(f"{tent}: marked offline (the name cell said '{name}')")
        status = "offline" if offline else "open"
        tents.append((site, tent.upper(), status))
        if offline or low in ("", "vacant"):
            continue
        names = [x.strip() for x in re.split(r"\s*[/&]\s*", name) if x.strip()]
        uids = [x for x in uid.split("/") if x] if uid else []
        if uids and len(uids) != len(names):
            flags.append(f"{tent}: {len(names)} names but {len(uids)} UIDs (UIDs matched in order)")
        for k, nm in enumerate(names):
            u = uids[k] if k < len(uids) else ""
            if u and u in seen_uid:
                flags.append(f"{tent}: a UID already used by another tent (left blank here)")
                u = ""
            if u:
                seen_uid.add(u)
            people.append((site, tent.upper(), nm[:120], u[:40]))

    sql = ["begin;"]
    sql.append("insert into public.tents (site_code, code, status) values\n" + ",\n".join(
        f"({q(s)}, {q(c)}, {q(st)})" for s, c, st in tents) + "\non conflict (site_code, code) do update set status = excluded.status;")
    if people:
        sql.append("insert into public.participants (full_name, uid, tent_id)\nselect v.n, v.u, t.id from (values\n" + ",\n".join(
            f"({q(s)}, {q(c)}, {q(n)}, {q(u)})" for s, c, n, u in people) +
            "\n) v(s, c, n, u) join public.tents t on t.site_code = v.s and t.code = v.c;")
    sql.append("commit;")
    open(out_sql, "w").write("\n".join(sql) + "\n")

    by = lambda site, st=None: sum(1 for s, _, x in tents if s == site and (st is None or x == st))
    occupied = {(s, c) for s, c, _, _ in people}
    vacant = lambda site: sum(1 for s, c, st in tents if s == site and st == "open" and (s, c) not in occupied)
    rep = ["# Resident roster import", "",
           "Only tent, participant name and Clarity UID are imported. No names appear in this report.", "",
           "| | Site 2 (Tier II) | Site V (Tier V) |", "|---|---|---|",
           f"| Tents | {by('S2')} | {by('SV')} |",
           f"| Offline | {by('S2', 'offline')} | {by('SV', 'offline')} |",
           f"| Vacant (open, nobody in it) | {vacant('S2')} | {vacant('SV')} |",
           f"| Participants | {sum(1 for p in people if p[0] == 'S2')} | {sum(1 for p in people if p[0] == 'SV')} |",
           f"| Participants without a UID | {sum(1 for p in people if p[0] == 'S2' and not p[3])} | {sum(1 for p in people if p[0] == 'SV' and not p[3])} |",
           f"| Tents with 2+ people | {len([1 for s, c in occupied if s == 'S2' and sum(1 for p in people if (p[0], p[1]) == (s, c)) > 1])} | {len([1 for s, c in occupied if s == 'SV' and sum(1 for p in people if (p[0], p[1]) == (s, c)) > 1])} |",
           "", "## Check these", ""] + ([f"- {f}" for f in flags] or ["- Nothing to check."])
    open(out_report, "w").write("\n".join(rep) + "\n")
    print(f"{len(tents)} tents, {len(people)} participants, {len(flags)} to check")


if __name__ == "__main__":
    main(*sys.argv[1:4])
