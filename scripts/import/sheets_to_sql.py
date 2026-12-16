"""Turn the Safe Sleep schedule and post tracker sheets into SQL for the Phase 1 tables.

Usage: python3 -I scripts/import/sheets_to_sql.py SCHEDULE.xlsx TRACKER.xlsx OUT.sql REPORT.md
Run once on an empty staff table. Names are matched to the schedule's spelling; anything
that can't be matched or placed is listed in the report instead of guessed.
"""
import sys, re, os, json, datetime, openpyxl

schedule_path, tracker_path, out_path, report_path = sys.argv[1:5]

ALIASES = {
    "esaú": "Esau", "julo": "Julio", "antwam": "Antwan", "c liff": "Cliff", "wwilbert": "Wilbert",
    "wilber": "Wilbert", "miichael": "Michael", "micheal": "Michael", "michael m.": "Michael",
    "jody": "Jodey", "will": "Will Swim", "jacki": "Jackie", "deante": "DeAnte", "john weber": "John",
}
CASE_MANAGERS = {"Julie", "Jordan", "Gio"}  # from the Case Management Reset
NOT_STAFF = {"n/a", "na", ""}
POSTS = ["Showers/Laundry", "Site 2 Safety Post", "Site 2 Office", "Site V Safety Post", "Site V Office",
         "Daily Wellness Checks Site 2", "Daily Wellness Checks Site V"]
# Client names found in notes are replaced (client info stays out of staff notes).
# Participant names found in free-text notes are replaced. The list lives in a local,
# git-ignored file (scripts/import/redact.json: {"Full Name": "A participant"}) so no
# client name is ever committed.
_redact_file = os.path.join(os.path.dirname(__file__), "redact.json")
REDACT = json.load(open(_redact_file)) if os.path.exists(_redact_file) else {}

report = []
def q(s): return "'" + str(s).replace("'", "''") + "'"

# ---- Staff and weekly patterns from the schedule ----
ws = openpyxl.load_workbook(schedule_path, data_only=True).worksheets[0]
staff = {}      # name -> home shift
patterns = []   # (name, weekday, shift)
shift = None
for row in ws.iter_rows(values_only=True):
    first = str(row[0]).strip() if row[0] is not None else ""
    m = re.match(r"^(1ST|2ND|3RD) SHIFT$", first.upper())
    if m:
        shift = {"1ST": 1, "2ND": 2, "3RD": 3}[m.group(1)]; continue
    if first.upper().startswith("CLEANING"):
        break
    if shift is None or first.upper() == "MONDAY" or re.search(r"\d", first):
        continue
    cells = [str(v).strip() if v is not None else "" for v in row[:7]]
    names = {c for c in cells if c and c.upper() != "OFF"}
    if not names:
        continue
    if len(names) > 1:
        report.append(f"- Schedule row with more than one name, skipped: {cells}")
        continue
    name = names.pop()
    staff.setdefault(name, shift)
    for i, c in enumerate(cells):
        if c == name:
            patterns.append((name, i + 1, shift))
        elif c == "":
            report.append(f"- Schedule: {name} has a blank cell on {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]} ({shift} shift); treated as off.")

def canon(raw):
    s = raw.strip().rstrip(".").strip()
    if s.lower() in ALIASES: return ALIASES[s.lower()]
    for n in list(staff) + list(extra):
        if n.lower() == s.lower(): return n
    return None

# ---- Post history from the tracker ----
extra = {"Antwan": 3}  # in the history, not on the current schedule: imported as inactive
ws = openpyxl.load_workbook(tracker_path, data_only=True).worksheets[0]
section, seen = None, set()
section_guess = None
assignments, notes = [], []
for r, row in enumerate(ws.iter_rows(values_only=True), 1):
    a = row[0]
    if isinstance(a, str) and re.match(r"^\d(st|nd|rd) Shift$", a.strip()):
        section = int(a.strip()[0]); continue
    if isinstance(a, str) and a.strip() == "Date":
        continue
    if not isinstance(a, datetime.datetime):
        continue
    sh = str(row[1]).strip() if row[1] is not None else ""
    shift_no = {"1st": 1, "2nd": 2, "3rd": 3}.get(sh, None)
    if shift_no is None:
        shift_no = section_guess or section
    else:
        section_guess = shift_no
    day = a.date()
    cells = [row[i] for i in range(2, 9)]
    note = str(row[9]).strip() if len(row) > 9 and row[9] is not None else ""
    if day.year != 2026:
        report.append(f"- Tracker row {r}: date {day} looks like a typo (year {day.year}); skipped. Values: {[c for c in cells if c]}")
        continue
    if all(c is None for c in cells) and not note:
        continue
    if (day, shift_no) in seen:
        report.append(f"- Tracker row {r}: second entry for {day} shift {shift_no}; skipped.")
        continue
    seen.add((day, shift_no))
    for post, c in zip(POSTS, cells):
        if c is None: continue
        text = str(c).strip()
        if text.lower() in NOT_STAFF: continue
        people, leftover = [], []
        for part in re.split(r"/", text):
            p = part.strip()
            if not p: continue
            m = re.match(r"^(.*?)\s+(hourly rounds only\.?)$", p, re.I)
            if m:
                p, leftover = m.group(1).strip(), leftover + ["Hourly rounds only"]
            if re.fullmatch(r"hourly rounds only\.?", p, re.I):
                leftover.append("Hourly rounds only"); continue
            n = canon(p)
            if n is None:
                report.append(f"- Tracker row {r} ({day}, shift {shift_no}, {post}): couldn't match \"{p}\"; left out.")
            elif n not in people:
                people.append(n)
        note_txt = "; ".join(dict.fromkeys(leftover))
        for n in people:
            assignments.append((day, shift_no, post, n, note_txt))
            note_txt = ""
        if note_txt:
            assignments.append((day, shift_no, post, None, note_txt))
    if note:
        for k, v in REDACT.items():
            if k in note:
                note = note.replace(k, v)
                report.append(f"- Tracker row {r}: removed a participant's name from the coverage note.")
        notes.append((day, shift_no, note))

# ---- Known upcoming PTO from the coverage calendar's "Upcoming PTO" box ----
pto = [("Esau", datetime.date(2026, 12, 26), datetime.date(2026, 12, 26)),
       ("Esau", datetime.date(2026, 12, 29), datetime.date(2027, 1, 5)),
       ("Gio", datetime.date(2026, 12, 23), datetime.date(2026, 12, 28))]
pat = {}
for n, wd, s in patterns: pat[(n, wd)] = s
pto_rows = []
for n, start, end in pto:
    d = start
    while d <= end:
        s = pat.get((n, d.isoweekday()))
        if s: pto_rows.append((d, s, n))
        d += datetime.timedelta(days=1)

# ---- SQL (compact: names are joined to ids inside the database) ----
out = ["begin;"]
rows = [f"({q(n)},{q('case_manager' if n in CASE_MANAGERS else 'shelter_staff')},{s},true)" for n, s in staff.items()]
rows += [f"({q(n)},'shelter_staff',{s},true)" for n, s in extra.items()]
out.append("insert into public.staff (full_name, position, home_shift, active) values " + ",".join(rows) + ";")
out.append("insert into public.staff_patterns (staff_id, weekday, shift) select s.id, v.wd, v.sh from (values "
           + ",".join(f"({q(n)},{wd},{sh})" for n, wd, sh in patterns)
           + ") v(n, wd, sh) join public.staff s on s.full_name = v.n;")
post_no = {p: i for i, p in enumerate(POSTS)}
out.append("insert into public.post_assignments (day, shift, post_id, staff_id, note) select v.d::date, v.sh, p.id, s.id, v.note from (values "
           + ",".join(f"('{d}',{sh},{post_no[p]},{q(n) if n else 'null'},{q(note)})" for d, sh, p, n, note in assignments)
           + ") v(d, sh, pn, n, note) join public.posts p on p.name = (array[" + ",".join(q(p) for p in POSTS) + "])[v.pn + 1]"
           + " left join public.staff s on s.full_name = v.n;")
out.append("insert into public.shift_notes (day, shift, note) values " + ",".join(f"('{d}',{sh},{q(n)})" for d, sh, n in notes) + ";")
out.append("insert into public.coverage_events (day, shift, staff_id, kind, note) select v.d::date, v.sh, s.id, 'pto', 'From the coverage calendar' from (values "
           + ",".join(f"('{d}',{sh},{q(n)})" for d, sh, n in pto_rows) + ") v(d, sh, n) join public.staff s on s.full_name = v.n;")
out.append("commit;")
open(out_path, "w").write("\n".join(out) + "\n")

summary = [f"# Import report", "",
           f"- Staff: {len(staff)} active from the schedule, {len(extra)} more from the post history, not on the 2027 schedule ({', '.join(extra)}).",
           f"- Weekly pattern entries: {len(patterns)}.",
           f"- Post assignments imported: {len(assignments)} across {len(seen)} shifts.",
           f"- Coverage notes imported: {len(notes)}.",
           f"- Upcoming PTO shifts added: {len(pto_rows)} (Esau 12/26 and 12/29–1/5, Gio 12/23–12/28).",
           "", "## Needs a look", ""] + (report or ["- Nothing."])
open(report_path, "w").write("\n".join(summary) + "\n")
print("\n".join(summary))
