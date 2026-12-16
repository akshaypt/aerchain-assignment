#!/usr/bin/env python3
"""
Builds the standard demo pack: one plain RFQ (PDF) and four supplier replies in different formats.

  python3 scripts/build-demo-standard.py

Output: sample-data/4_Standard_demo_RFQ/. All companies, people and figures are fictional.
"""
import json, os, random, shutil, subprocess, sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "sample-data", "4_Standard_demo_RFQ")
TMP = os.path.join(ROOT, "testsuite", "out", "_std_tmp")
# reuse the test suite's phone-photo effect (its module runs jobs on import, so load just the functions)
_src = open(os.path.join(ROOT, "testsuite", "gen", "post.py")).read()
exec(_src[: _src.index("def scanned_pdf")])

REF = "VAL/RFQ/PKG/2026-041"
TITLE = "Corrugated boxes for finished goods, rate contract FY 2027-28"
ISSUED, DUE = "16 December 2026", "29 January 2027"
B3, B3H, B5, B5H = "150/120/150", "180/120/180", "180/120/150/120/180", "200/120/150/120/200"
# code, ply, L, W, H, board, annual qty
LINES = [
    ("PKG-2101", 3, 300, 200, 150, B3, 120000),
    ("PKG-2102", 3, 350, 250, 200, B3, 90000),
    ("PKG-2103", 3, 400, 300, 250, B3, 75000),
    ("PKG-2104", 3, 450, 350, 300, B3H, 50000),
    ("PKG-2105", 5, 500, 400, 350, B5, 40000),
    ("PKG-2106", 5, 600, 400, 400, B5, 30000),
    ("PKG-2107", 5, 650, 450, 450, B5H, 24000),
    ("PKG-2108", 5, 700, 500, 500, B5H, 18000),
]
RATE = {B3: 21.0, B3H: 23.5, B5: 37.0, B5H: 40.0}  # rupees per square metre of board
QUESTIONS = [
    ("Q1", "Is your company registered under GST? Give your GSTIN.", "Mandatory", "Yes / No, with GSTIN"),
    ("Q2", "Do you accept the commercial terms in section 3 (price basis, delivery, payment, validity) without deviation?", "Mandatory", "Yes / No"),
    ("Q3", "Standard lead time from purchase order to delivery at our plant (days)", "Information", "Number"),
    ("Q4", "Monthly converting capacity (tonnes per month)", "Information", "Number"),
    ("Q5", "Do you test boxes in-house (BCT, ECT, burst strength)?", "Information", "Yes / No"),
    ("Q6", "Years of experience supplying corrugated boxes", "Information", "Number"),
]

def desc(l):
    return f"RSC {l[1]}-ply box {l[2]} x {l[3]} x {l[4]} mm"

def base(l):
    _, ply, L, W, H, board, _ = l
    return (2 * L + 2 * W + 35) * (W + H) / 1e6 * RATE[board]

SUPPLIERS = [
    dict(id="deccan", folder="1_Deccan_Corrufab_Excel", name="Deccan Corrufab Pvt Ltd", contact="Vikram Joshi", email="sales@deccancorrufab.example", city="Bhosari, Pune", gstin="27AAHCD4821K1ZI",
         mult=[1.02, 1.04, 0.99, 1.03, 1.05, 1.01, 1.04, 1.02], pay="60 days from receipt of goods", accept="Yes", lead=10, cap=900, test="Yes, BCT, ECT and burst tester in-house", years=14, qref="DCF/Q/26-27/0512"),
    dict(id="indrayani", folder="2_Indrayani_Corrupack_Email", name="Indrayani Corrupack Pvt Ltd", contact="Meera Deshpande", email="meera@indrayanicorrupack.example", city="Talegaon, Pune", gstin="27AADCI2290F1ZP",
         mult=[0.99, 1.01, 1.04, 1.00, 0.98, 1.03, 1.00, 1.05], pay="60 days from receipt of goods", accept="Yes", lead=12, cap=650, test="Yes, burst and ECT in-house; BCT through an outside lab", years=11, qref="ICP/RFQ/041"),
    dict(id="kesarwadi", folder="3_Kesarwadi_Carton_Photo", name="Kesarwadi Carton Works", contact="Santosh Kesarwadi", email="kesarwadicartons@gmail.example", city="Chakan, Pune", gstin="27BQRPK6614L1Z7",
         mult=[0.95, 0.96, 0.94, 0.95, 0.96, 0.94, 0.95, 0.96], pay="30 days from receipt of goods", accept="No. We work on 30 days credit, not 60.", lead=7, cap=220, test="Burst tester only", years=6, qref="KCW-118"),
    dict(id="zentrix", folder="4_Zentrix_Packaging_PDF", name="Zentrix Packaging Solutions Pvt Ltd", contact="Rohit Malhotra", email="rohit@zentrixpack.example", city="Wagholi, Pune", gstin="27AAKCZ7730M1ZJ",
         mult=[0.93, 0.92, 0.94, 0.93, 0.92, 0.93, 0.94, 0.92], pay="60 days from receipt of goods", accept="Yes", lead=8, cap=1200, test="Yes, full lab (BCT, ECT, burst, cobb)", years=9, qref="ZPS/QTN/2026/1187"),
]
for s in SUPPLIERS:
    s["prices"] = [round(base(l) * m, 2) for l, m in zip(LINES, s["mult"])]

def answers(s):
    return [f"Yes, GSTIN {s['gstin']}", s["accept"], f"{s['lead']} days", f"{s['cap']} tonnes per month", s["test"], f"{s['years']} years"]

CSS = """
*{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#1d1d1f;font-size:11.5px;margin:0}
.page{padding:34px 40px} h1{font-size:19px;margin:0 0 4px} h2{font-size:13px;margin:18px 0 6px;padding-bottom:3px;border-bottom:1.5px solid #333}
table{border-collapse:collapse;width:100%} td,th{border:1px solid #999;padding:4px 6px;vertical-align:top} th{background:#eee;text-align:left}
.num{text-align:right} .muted{color:#555} .hdr{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #1d1d1f;padding-bottom:10px;margin-bottom:12px}
.co{font-size:17px;font-weight:bold} p{margin:4px 0} ol{margin:4px 0 4px 18px;padding:0} li{margin:2px 0}
"""

def rfq_html():
    rows = "".join(f"<tr><td>{i+1}</td><td>{l[0]}</td><td>{desc(l)}</td><td>{l[1]}</td><td>{l[2]} x {l[3]} x {l[4]}</td><td>{l[5]}</td><td class=num>{l[6]:,}</td><td>pcs</td></tr>" for i, l in enumerate(LINES))
    qrows = "".join(f"<tr><td>{q[0]}</td><td>{q[1]}</td><td>{q[3]}</td><td>{q[2]}</td></tr>" for q in QUESTIONS)
    return f"""<html><head><style>{CSS}</style></head><body><div class=page>
<div class=hdr><div><div class=co>Vardhan Appliances Ltd</div><div class=muted>Plot B-12, MIDC Chakan Phase II, Pune 410501, Maharashtra</div></div>
<div style="text-align:right"><b>REQUEST FOR QUOTATION</b><br>Ref: {REF}<br>Issued: {ISSUED}</div></div>
<h1>{TITLE}</h1>
<p>Category: Corrugated packaging. Buyer: Priya Kulkarni, Category Manager (priya.kulkarni@vardhan.example).</p>
<p><b>Quotations due by {DUE}, 5:00 pm IST.</b> Send your quotation by email to the buyer.</p>
<h2>1. Scope</h2>
<p>Supply of regular slotted container (RSC) corrugated boxes for packing finished goods, under an annual rate contract from 1 April 2027 to 31 March 2028.
Quantities are estimated annual requirements; actual orders may vary by up to &plusmn;20%. Orders will be placed monthly against the rate contract.</p>
<h2>2. Line items</h2>
<table><tr><th>#</th><th>Item code</th><th>Description</th><th>Ply</th><th>Size L x W x H (mm, inside)</th><th>Board (GSM, liner/flute/liner)</th><th class=num>Est. annual qty</th><th>Unit</th></tr>{rows}</table>
<p class=muted>Boxes: natural kraft, no printing, glued joint. Flute: B flute for 3-ply, BC flute for 5-ply.</p>
<h2>3. Commercial terms</h2>
<ol>
<li>Currency: Indian Rupees (INR).</li>
<li>Price basis: unit price per piece, exclusive of GST. Show GST separately.</li>
<li>Delivery: delivered to our Chakan plant (DAP), freight and unloading included in the unit price.</li>
<li>Payment terms: 60 days from receipt of goods.</li>
<li>Quote validity: quotations must remain valid for 90 days from the due date.</li>
<li>Prices are firm for the contract period.</li>
</ol>
<h2>4. Supplier questionnaire</h2>
<p>Answer every question in your quotation. <b>Q1 and Q2 are mandatory (pass/fail): a quotation that does not meet them will not be considered.</b>
Q3 to Q6 are for information only.</p>
<table><tr><th>#</th><th>Question</th><th>Answer</th><th>Use</th></tr>{qrows}</table>
<h2>5. How to respond</h2>
<p>Quote a unit price per piece for every line, in your own format, with your commercial terms and the questionnaire answers. Partial quotations are accepted; mark lines you do not quote as "not quoted".</p>
<p style="margin-top:22px">Priya Kulkarni<br>Category Manager, Procurement<br>Vardhan Appliances Ltd</p>
</div></body></html>"""

def quote_html(s, kind):
    rows = "".join(f"<tr><td>{i+1}</td><td>{l[0]}</td><td>{desc(l)}</td><td>{l[5]}</td><td class=num>{l[6]:,}</td><td class=num>{p:.2f}</td></tr>" for i, (l, p) in enumerate(zip(LINES, s["prices"])))
    qa = "".join(f"<tr><td>{q[0]}</td><td>{q[1]}</td><td>{a}</td></tr>" for q, a in zip(QUESTIONS, answers(s)))
    font = "font-family:'Courier New',monospace;font-size:13px;" if kind == "photo" else ""
    return f"""<html><head><style>{CSS} body{{{font}}}</style></head><body><div class=page id=doc style="width:820px">
<div class=hdr><div><div class=co>{s['name']}</div><div class=muted>{s['city']}, Maharashtra. GSTIN {s['gstin']}</div></div>
<div style="text-align:right"><b>QUOTATION</b><br>No. {s['qref']}</div></div>
<p>To: Priya Kulkarni, Vardhan Appliances Ltd, Chakan. Your ref: {REF}</p>
<table style="margin-top:8px"><tr><th>#</th><th>Item code</th><th>Description</th><th>Board (GSM)</th><th class=num>Annual qty</th><th class=num>Rate (Rs per pc)</th></tr>{rows}</table>
<h2>Terms</h2>
<ol><li>Prices in INR per piece, exclusive of GST. GST 18% extra.</li>
<li>Delivered to your Chakan plant, freight and unloading included.</li>
<li>Payment: {s['pay']}.</li><li>Validity: 90 days from the RFQ due date.</li><li>Prices firm for FY 2027-28.</li></ol>
<h2>Questionnaire</h2><table><tr><th>#</th><th>Question</th><th>Answer</th></tr>{qa}</table>
<p style="margin-top:16px">For {s['name']}<br>{s['contact']}<br>{s['email']}</p>
</div></body></html>"""

def excel(s, path):
    wb = Workbook(); ws = wb.active; ws.title = "Quotation"
    bold, thin = Font(bold=True), Side(style="thin", color="999999")
    ws["A1"] = s["name"]; ws["A1"].font = Font(bold=True, size=14)
    ws["A2"] = f"{s['city']}, Maharashtra | GSTIN {s['gstin']}"
    ws["A4"] = f"Quotation {s['qref']}"; ws["A5"] = f"To: Vardhan Appliances Ltd, Chakan | Ref: {REF}"
    hdr = ["Sr", "Item code", "Description", "Board GSM", "Annual qty", "Rate Rs/pc (ex-GST)", "Annual value Rs"]
    for c, h in enumerate(hdr, 1):
        x = ws.cell(row=7, column=c, value=h); x.font = bold; x.fill = PatternFill("solid", fgColor="DDEBF7"); x.border = Border(thin, thin, thin, thin)
    for i, (l, p) in enumerate(zip(LINES, s["prices"])):
        r = 8 + i
        vals = [i + 1, l[0], desc(l), l[5], l[6], p, None]
        for c, v in enumerate(vals, 1):
            x = ws.cell(row=r, column=c, value=v); x.border = Border(thin, thin, thin, thin)
        ws.cell(row=r, column=6).number_format = "0.00"
        ws.cell(row=r, column=7, value=f"=E{r}*F{r}").number_format = "#,##0"
        ws.cell(row=r, column=5).number_format = "#,##0"
    t = 8 + len(LINES)
    ws.cell(row=t, column=6, value="Total").font = bold
    ws.cell(row=t, column=7, value=f"=SUM(G8:G{t-1})").number_format = "#,##0"
    terms = ["Prices in INR per piece, exclusive of GST. GST 18% extra.", "Delivered to Chakan plant, freight and unloading included.", f"Payment: {s['pay']}.", "Validity: 90 days from the RFQ due date.", "Prices firm for FY 2027-28."]
    ws.cell(row=t + 2, column=1, value="Terms").font = bold
    for i, x in enumerate(terms): ws.cell(row=t + 3 + i, column=1, value=f"{i+1}. {x}")
    for col, w in zip("ABCDEFG", [5, 11, 36, 22, 12, 18, 16]): ws.column_dimensions[col].width = w
    q = wb.create_sheet("Questionnaire")
    q.append(["#", "Question", "Answer"])
    for c in q[1]: c.font = bold
    for qq, a in zip(QUESTIONS, answers(s)): q.append([qq[0], qq[1], a])
    q.column_dimensions["B"].width = 80; q.column_dimensions["C"].width = 45
    for row in q.iter_rows(min_row=2):
        for c in row: c.alignment = Alignment(wrap_text=True, vertical="top")
    wb.save(path)

def email_body(s):
    lines = "\n".join(f"{i+1}. {l[0]}  {desc(l)}  ({l[5]})  -  Rs {p:.2f} per pc" for i, (l, p) in enumerate(zip(LINES, s["prices"])))
    qa = "\n".join(f"{q[0]}. {a}" for q, a in zip(QUESTIONS, answers(s)))
    return f"""From: {s['contact']} <{s['email']}>
To: priya.kulkarni@vardhan.example
Subject: Re: RFQ {REF} - quotation from {s['name'].split(' Pvt')[0]}

Dear Priya ji,

Thank you for the RFQ. Our rates for FY 2027-28 are below.

{lines}

Terms:
- Prices per piece in INR, exclusive of GST (18% extra).
- Delivered to your Chakan plant, freight and unloading included.
- Payment: {s['pay']}.
- Validity: 90 days from the RFQ due date. Prices firm for the contract year.

Questionnaire:
{qa}

Regards,
{s['contact']}
{s['name']}, {s['city']}
GSTIN {s['gstin']}
"""

def cover(s, attachment):
    return f"""From: {s['contact']} <{s['email']}>
To: priya.kulkarni@vardhan.example
Subject: Re: RFQ {REF} - quotation
Attachments: {attachment}

Dear Ms Kulkarni,

Please find attached our quotation for RFQ {REF}, with our terms and the questionnaire answers.

Regards,
{s['contact']}
{s['name']}
"""

def render(jobs):
    jf = os.path.join(TMP, "jobs.json"); json.dump(jobs, open(jf, "w"))
    subprocess.run(["node", os.path.join(ROOT, "testsuite", "gen", "render.cjs"), jf], check=True, cwd=ROOT)

def main():
    shutil.rmtree(OUT, ignore_errors=True); shutil.rmtree(TMP, ignore_errors=True)
    os.makedirs(TMP); os.makedirs(os.path.join(OUT, "1_RFQ")); os.makedirs(os.path.join(OUT, "2_Supplier_responses"))
    jobs = []
    def html(name, content):
        p = os.path.join(TMP, name); open(p, "w").write(content); return p
    jobs.append(dict(kind="pdf", html=html("rfq.html", rfq_html()), out=os.path.join(OUT, "1_RFQ", "RFQ_VAL-RFQ-PKG-2026-041_Corrugated_boxes.pdf")))
    dirs = {}
    for s in SUPPLIERS:
        d = dirs[s["id"]] = os.path.join(OUT, "2_Supplier_responses", s["folder"]); os.makedirs(d)
    deccan, indrayani, kesarwadi, zentrix = SUPPLIERS
    excel(deccan, os.path.join(dirs["deccan"], "Deccan_Quotation_DCF-Q-26-27-0512.xlsx"))
    open(os.path.join(dirs["deccan"], "email.txt"), "w").write(cover(deccan, "Deccan_Quotation_DCF-Q-26-27-0512.xlsx"))
    open(os.path.join(dirs["indrayani"], "email.txt"), "w").write(email_body(indrayani))
    flat = os.path.join(TMP, "kesarwadi_flat.png")
    jobs.append(dict(kind="png", html=html("kes.html", quote_html(kesarwadi, "photo")), out=flat, selector="#doc"))
    jobs.append(dict(kind="pdf", html=html("zen.html", quote_html(zentrix, "pdf")), out=os.path.join(dirs["zentrix"], "Zentrix_Quotation_ZPS-QTN-2026-1187.pdf")))
    render(jobs)
    photo(flat, os.path.join(dirs["kesarwadi"], "Kesarwadi_quotation_photo.jpg"), seed=41, fx="angled")
    open(os.path.join(dirs["kesarwadi"], "email.txt"), "w").write(cover(kesarwadi, "Kesarwadi_quotation_photo.jpg").replace("Dear Ms Kulkarni,\n\nPlease find attached our quotation", "Madam,\n\nPhoto of our quotation attached"))
    open(os.path.join(dirs["zentrix"], "email.txt"), "w").write(cover(zentrix, "Zentrix_Quotation_ZPS-QTN-2026-1187.pdf"))
    key = {s["id"]: {"prices": dict(zip([l[0] for l in LINES], s["prices"])), "payment": s["pay"], "q2": s["accept"]} for s in SUPPLIERS}
    json.dump(key, open(os.path.join(TMP, "answer_key.json"), "w"), indent=1)
    print("built", OUT)

if __name__ == "__main__":
    main()
