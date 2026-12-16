#!/usr/bin/env python3
"""
Assembles sample-data/: every RFQ and quotation prepared for the demo and the test suite, in one browsable folder.

  python3 scripts/build-sample-data.py

Sources: public/samples (RFQ to upload), dataset/out (the demo event's five replies), testsuite/out (50 test quotations).
"""
import csv, json, os, shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "sample-data")

FORMAT = {"email": "Email_only", "xlsx": "Excel", "pdf": "PDF", "docx": "Word", "photo": "Phone_photo"}
# the ten conditions per format, in test-event order (T01..T10); see testsuite/gen/styles.py
STYLE = {
    "email": ["Plain list", "Pasted tab table", "Hinglish shorthand", "Forward with old prices", "Prices in sentences", "Pipe table", "Revised in same mail", "Noisy signature", "Mixed Rs and INR symbols", "EUR with decimal comma"],
    "xlsx": ["Simple sheet", "Letterhead and merged cells", "One sheet per ply", "Transposed table", "Last year vs offered", "Numbers stored as text", "Hidden old column", "Price per bundle", "Wrong grand total", "L B H columns"],
    "pdf": ["Clean", "Terms on page 2", "Borderless table", "Landscape, many columns", "Proforma in USD", "Scanned, no text layer", "COPY watermark", "Prose plus table", "Table pasted as picture", "Broken text layer"],
    "docx": ["Table", "Merged header, USD", "Two tables, per kg", "Prices in prose", "Table as a picture", "Bullets, free pad", "Terms in the footer", "Inch sizes", "Current-contract letter", "Freight in remarks"],
    "photo": ["Angled", "Angled, blurred cell", "Steep angle, hand fix", "Dark and noisy", "Rotated 90 degrees", "Motion blur", "Glare", "Handwritten list", "Photo of a screen", "Crumpled, low resolution"],
}
DEMO = {"A": ("1", "Excel"), "B": ("2", "PDF"), "C": ("3", "Word_in_USD"), "D": ("4", "Phone_photo"), "E": ("5", "Email_only")}


def slug(s):
    return "".join(c if c.isalnum() else "_" for c in s).strip("_").replace("__", "_")


def email_txt(path, dest):
    e = json.load(open(path))
    lines = [f"From: {e.get('from', '')}", f"To: {e.get('to', '')}", f"Date: {e.get('date', '')}", f"Subject: {e.get('subject', '')}"]
    att = e.get("attachments") or []
    if att:
        lines.append("Attachments: " + ", ".join(a if isinstance(a, str) else a.get("name", "") for a in att))
    lines += ["", e.get("body", "")]
    open(dest, "w").write("\n".join(lines).rstrip() + "\n")


def copy_reply(src, dest):
    os.makedirs(dest, exist_ok=True)
    for f in sorted(os.listdir(src)):
        if f == "email.json":
            email_txt(os.path.join(src, f), os.path.join(dest, "email.txt"))
        else:
            shutil.copy2(os.path.join(src, f), os.path.join(dest, f))


def rfq_md(world, dest):
    r = world["rfx"]
    out = [f"# {r['title']}", "", f"Reference: {r['ref']}  ", f"Issued {r.get('issued_on', '')}, responses due {r.get('due_on', '')}  ", f"Currency: {r.get('currency', '')}", ""]
    t = r.get("terms") or {}
    if t:
        out += ["## Terms", ""] + [f"- {k.replace('_', ' ').capitalize()}: {v}" for k, v in t.items() if v] + [""]
    out += ["## Line items", "", "| # | Code | Description | Board (GSM) | Annual qty | Unit |", "|---|---|---|---|---|---|"]
    for l in r["lines"]:
        out.append(f"| {l['line_no']} | {l.get('code', '')} | {l['description']} | {(l.get('spec') or {}).get('board_build_gsm', '')} | {l.get('annual_qty', ''):,} | {l.get('uom', '')} |")
    qs = r.get("questionnaire") or []
    if qs:
        out += ["", "## Supplier questionnaire", "", "| # | Question | Knockout | Points | Scoring |", "|---|---|---|---|---|"]
        for q in qs:
            out.append(f"| {q.get('q_no', '')} | {q.get('text', '')} | {'Yes' if q.get('knockout') else ''} | {q.get('weight', '') or ''} | {q.get('rule') or ''} |")
    open(dest, "w").write("\n".join(out) + "\n")


def main():
    readme = open(os.path.join(OUT, "README.md")).read() if os.path.exists(os.path.join(OUT, "README.md")) else None
    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(OUT)
    if readme:
        open(os.path.join(OUT, "README.md"), "w").write(readme)

    # 1. RFQ to upload
    d = os.path.join(OUT, "1_RFQ")
    os.makedirs(d)
    shutil.copy2(os.path.join(ROOT, "public/samples/Sample_RFQ_Corrugated_Packaging.xlsx"), d)
    rfq_md(json.load(open(os.path.join(ROOT, "dataset/out/world.json"))), os.path.join(d, "Demo_event_RFQ_summary.md"))

    # 2. the demo event's replies
    dw = json.load(open(os.path.join(ROOT, "dataset/out/world.json")))
    names = {v["key"]: v["short"] for v in dw["vendors"]}
    base = os.path.join(OUT, "2_Demo_event_quotations")
    for k, (n, fmt) in DEMO.items():
        copy_reply(os.path.join(ROOT, "dataset/out/vendors", k), os.path.join(base, f"{n}_{slug(names[k])}_{fmt}"))
    rep = os.path.join(ROOT, "dataset/out/replies")
    for k in sorted(os.listdir(rep)):
        copy_reply(os.path.join(rep, k), os.path.join(base, "Clarification_replies", slug(names.get(k, k))))

    # 3. the 50-quotation test suite, by format
    ts = os.path.join(OUT, "3_Test_suite_50_quotations")
    index = []
    for t in sorted(x for x in os.listdir(os.path.join(ROOT, "testsuite/out")) if x.startswith("T")):
        tdir = os.path.join(ROOT, "testsuite/out", t)
        world = json.load(open(os.path.join(tdir, "world.json")))
        key = json.load(open(os.path.join(tdir, "answer_key.json")))
        os.makedirs(os.path.join(ts, "RFQs"), exist_ok=True)
        os.makedirs(os.path.join(ts, "answer_keys"), exist_ok=True)
        rfq_md(world, os.path.join(ts, "RFQs", f"{t}_RFQ.md"))
        shutil.copy2(os.path.join(tdir, "answer_key.json"), os.path.join(ts, "answer_keys", f"{t}_answer_key.json"))
        n = int(t[1:])
        for vk, k in sorted(key.items()):
            cond = STYLE[k["format"]][n - 1]
            dest = os.path.join(ts, FORMAT[k["format"]], f"{t}_{slug(cond)}__{slug(k['short'])}")
            copy_reply(os.path.join(tdir, "vendors", vk), dest)
            index.append({"test": t, "format": FORMAT[k["format"]].replace("_", " "), "condition": cond, "supplier": k["vendor"],
                          "planted_quirks": ", ".join(e for e in (k.get("edges") or []) if e != "clean"), "planted_risk": k.get("risk") or "",
                          "folder": os.path.relpath(dest, ts), "files": ", ".join(sorted(f for f in os.listdir(dest)))})
    with open(os.path.join(ts, "index.csv"), "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(index[0].keys()))
        w.writeheader()
        w.writerows(index)
    print(f"{len(index)} test quotations, demo replies and RFQ written to {OUT}")


if __name__ == "__main__":
    main()
