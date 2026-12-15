"""Renders the vendor response files (the messy inputs) from _render_input.json.
Outputs go to dataset/out/vendors/<KEY>/ ; HTML intermediates go to dataset/html/ and are
turned into PDF / PNG by tools/render.mjs (Playwright)."""
import json, os, math
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
from docx import Document
from docx.shared import Pt, RGBColor

BASE = os.path.join(os.path.dirname(__file__), "..")
OUT = os.path.join(BASE, "out")
HTML = os.path.join(BASE, "html")
VOUT = os.path.join(OUT, "vendors")
os.makedirs(HTML, exist_ok=True)

R = json.load(open(os.path.join(OUT, "_render_input.json")))
lines = R["lines"]; V = {v["key"]: v for v in R["vendors"]}; P = R["prices"]
P = {k: {int(n): x for n, x in d.items()} for k, d in P.items()}
CERT = R["certificates"]; ANS = {k: ({int(q): a for q, a in d.items()} if d else None) for k, d in R["answers"].items()}
ANS_E = {int(q): a for q, a in R["answers_E_after"].items()}
jobs = []  # html -> pdf/png jobs for node
RFQ = "VAL/RFQ/PKG/2026-031"

for k in V:
    os.makedirs(os.path.join(VOUT, k), exist_ok=True)


def dims(l):
    s = l["spec"]
    return f'{s["L_mm"]}x{s["W_mm"]}x{s["H_mm"]}' if "L_mm" in s else ""


def inch(mm):
    return int(round(mm / 25.4))


def cert_html(k, extra_note=""):
    c = CERT[k]
    return f"""<html><head><style>
body{{margin:0;font-family:'DejaVu Serif',serif;background:#fff}}
.page{{width:794px;height:1123px;box-sizing:border-box;padding:70px;border:18px double #23415f;position:relative}}
h1{{text-align:center;font-size:40px;letter-spacing:6px;color:#23415f;margin:30px 0 4px}}
.sub{{text-align:center;color:#555;letter-spacing:3px;font-size:14px}}
.holder{{text-align:center;font-size:30px;margin:60px 0 10px;font-weight:bold}}
p{{text-align:center;font-size:16px;line-height:1.7}}
table{{margin:50px auto 0;font-size:15px;border-collapse:collapse}} td{{padding:8px 18px;border-bottom:1px solid #ccc}}
.seal{{position:absolute;right:90px;bottom:110px;width:130px;height:130px;border-radius:50%;border:4px solid #b33;color:#b33;
display:flex;align-items:center;justify-content:center;text-align:center;font-size:13px;transform:rotate(-12deg);font-weight:bold}}
.foot{{position:absolute;bottom:40px;left:70px;right:70px;font-size:11px;color:#777;text-align:center}}
</style></head><body><div class="page">
<div class="sub">{c['body'].upper()}</div>
<h1>CERTIFICATE</h1><div class="sub">OF REGISTRATION</div>
<p style="margin-top:40px">This is to certify that the Quality Management System of</p>
<div class="holder">{c['holder']}</div>
<p>has been assessed and found to conform to the requirements of</p>
<p style="font-size:24px;font-weight:bold">ISO 9001:2015</p>
<p>for the following scope:<br><i>Manufacture and supply of corrugated boxes, sheets and allied packaging products</i></p>
<table><tr><td>Certificate No.</td><td><b>{c['cert_no']}</b></td></tr>
<tr><td>Date of original issue</td><td>{c['issued']}</td></tr>
<tr><td>Valid until</td><td><b>{c['valid_until']}</b></td></tr></table>
<div class="seal">CERTIFIED<br>ISO 9001<br>{c['cert_no'][-5:]}</div>
<div class="foot">Fictional certificate generated for a product demo. Validity of this certificate is subject to annual surveillance audits. {extra_note}</div>
</div></body></html>"""


def write_cert(k, folder=None):
    folder = folder or os.path.join(VOUT, k)
    h = os.path.join(HTML, f"cert_{k}.html")
    open(h, "w").write(cert_html(k))
    jobs.append({"html": h, "out": os.path.join(folder, "ISO_9001_2015_Certificate.pdf"), "kind": "pdf"})


def email(k, subject, body, date, attachments, folder=None, frm=None):
    folder = folder or os.path.join(VOUT, k)
    v = V[k]
    msg = {"from": frm or f'{v["contact"]} <{v["email"]}>', "to": "Priya Kulkarni <priya.kulkarni@vardhanappliances.example>",
           "subject": subject, "date": date, "body": body, "attachments": attachments}
    json.dump(msg, open(os.path.join(folder, "email.json"), "w"), indent=2, ensure_ascii=False)


# =========================================================== A : Excel, own layout
def vendor_A():
    wb = Workbook(); ws = wb.active; ws.title = "Quotation"
    bold = Font(bold=True); thin = Side(style="thin", color="999999")
    ws.merge_cells("A1:I1"); ws["A1"] = "DECCAN CORRUFAB PVT LTD"; ws["A1"].font = Font(bold=True, size=16, color="1F4E79")
    ws.merge_cells("A2:I2"); ws["A2"] = "Plot G-14, MIDC Bhosari, Pune 411026  |  GSTIN 27AAHCD4821K1ZI  |  sales@deccancorrufab.example"
    ws.merge_cells("A3:I3"); ws["A3"] = "QUOTATION No. DCF/Q/26-27/0418   Date: 08-Dec-2026   Kind Attn: Ms Priya Kulkarni, Vardhan Appliances Ltd"
    ws.merge_cells("A4:I4"); ws["A4"] = f"Ref: Your enquiry {RFQ} dated 01-Dec-2026"
    hdr = ["Sr", "DCF Item Code", "Description", "Size L x W x H (mm)", "Ply", "Paper (GSM)", "Rate (Rs)", "Per", "Remarks"]
    ws.append([]); ws.append(hdr)
    for c in ws[6]:
        c.font = bold; c.fill = PatternFill("solid", fgColor="DDEBF7"); c.border = Border(top=thin, bottom=thin, left=thin, right=thin)
    # own ordering: by type, then ply desc, then size desc
    order = sorted(lines, key=lambda l: ({"RSC": 0, "SLEEVE": 1, "MAILER": 2, "PARTITION": 3, "PAD": 4}[l["spec"]["type"]], -l["spec"]["ply"], -l["_area_m2"]))
    sr = 0
    for l in order:
        n = l["line_no"]; s = l["spec"]; p = P["A"][n]; sr += 1
        typ = s["type"]
        if typ == "RSC":
            desc = f'{s["ply"]} Ply Brown Corrugated Box (RSC), 1 col print'
            size = dims(l)
        elif typ == "SLEEVE":
            desc = "5 Ply Sleeve (open both ends)"; size = dims(l)
        elif typ == "MAILER":
            desc = "Die Cut Mailer Box, E flute, 3 Ply"; size = dims(l)
        elif typ == "PARTITION":
            host = lines[s["for_line"] - 1]
            desc = f'Partition {s["cells"]} Cell 5 Ply (suits {dims(host)} box)'; size = "as per sample"
        else:
            desc = "3 Ply Pad / Sheet"; size = f'{s["sheet_mm"][0]}x{s["sheet_mm"][1]}'
        per = "100 Nos" if p["quoted_basis"] == "per 100" else "Nos"
        code = f'DCF-{s["ply"]}P-{typ[:3]}-{100 + sr}'
        ws.append([sr, code, desc, size, s["ply"], s["board_build_gsm"], p["quoted_value"], per, ""])
    last = ws.max_row
    ws.append([]); ws.append(["", "", "Rates are EXCLUSIVE of GST (18% extra). Delivered to your Chakan plant. Prices based on current kraft paper rates."])
    ws.append(["", "", "Kindly see 'Terms' sheet for commercial terms."])
    for col, w in zip("ABCDEFGHI", [5, 18, 46, 20, 6, 22, 11, 9, 12]):
        ws.column_dimensions[col].width = w
    t = wb.create_sheet("Terms")
    terms = [["COMMERCIAL TERMS & CONDITIONS"], [],
             ["1", "Prices", "Ex-GST, delivered Chakan (freight included in rates)"],
             ["2", "Payment", "60 days from date of invoice"],
             ["3", "Validity", "Rate contract till 31-Mar-2028, subject to kraft paper price variation clause"],
             ["4", "Price variation", "Rates will be revised if kraft paper index moves by more than +/-5% from Nov-2026 base"],
             ["5", "Volume rebate", "2% rebate on total annual business value exceeding Rs 50 lakh, credited quarterly"],
             ["6", "Delivery", "10 days from PO; call-off schedules accepted"],
             ["7", "MOQ", "1,000 pcs per size per call-off"],
             ["8", "Quality", "BCT & burst test certificate with every lot"]]
    for r in terms:
        t.append(r)
    t["A1"].font = bold; t.column_dimensions["B"].width = 18; t.column_dimensions["C"].width = 90
    q = wb.create_sheet("Questionnaire")
    q.append(["Q", "Response"])
    qa = {1: "Yes, ISO 9001:2015 certified. Certificate copy attached separately.", 2: "Yes - BCT, ECT, Burst & Cobb testers in-house",
          3: "Yes, regular filer", 4: "900 MT / month", 5: "10 days", 6: "Approx 1200 PPM", 7: "Yes, second unit at Chakan MIDC (Phase II)",
          8: "Up to 4 colour flexo", 9: "Approx 65% recycled fibre", 10: "No, we are a medium enterprise"}
    for i in range(1, 11):
        q.append([f"Q{i}", qa[i]])
    q.column_dimensions["B"].width = 70
    fn = "DCF_Quotation_DCF-Q-26-27-0418.xlsx"
    wb.save(os.path.join(VOUT, "A", fn))
    write_cert("A")
    email("A", f"Re: {RFQ} - Quotation from Deccan Corrufab",
          "Dear Priya ji,\n\nGreetings from Deccan Corrufab.\n\nPlease find attached our best quotation against your enquiry for corrugated packaging FY27-28, along with the filled questionnaire (sheet 3) and our ISO certificate.\n\nWe have used our own item codes; descriptions and sizes are as per your requirement. Looking forward to continuing our association.\n\nRegards,\nVikram Joshi\nDirector - Sales\nDeccan Corrufab Pvt Ltd\n+91 98220 41xxx",
          "2026-12-08T17:42:00+05:30", [fn, "ISO_9001_2015_Certificate.pdf"])


# =========================================================== B : PDF letterhead
def vendor_B():
    rows = []
    for l in lines:
        n = l["line_no"]; p = P["B"][n]; s = l["spec"]
        size = dims(l) or (f'{s["sheet_mm"][0]}x{s["sheet_mm"][1]}' if "sheet_mm" in s else f'{s["cells"]}-cell set')
        rate = f'{p["quoted_value"]:,.2f}' if p["status"] == "quoted" else '<span style="color:#999">Regret*</span>'
        rows.append(f'<tr><td>{n}</td><td>{l["description"].replace("Corrugated box ","Carton ")}</td><td>{size}</td><td>{s["ply"]}</td><td class="r">{rate}</td></tr>')
    qa = {1: "Yes - certificate enclosed", 2: "Yes - fully equipped QC lab (BCT/ECT/Burst/Cobb/GSM)", 3: "Yes", 4: "1,500 MT per month", 5: "7 days",
          6: "300 PPM", 7: "Yes - two plants (Wagholi & Ranjangaon)", 8: "4 colour flexo + offset lamination", 9: "FSC certified", 10: "No"}
    qrows = "".join(f'<tr><td>Q{i}</td><td>{q}</td><td>{qa[i]}</td></tr>' for i, q in enumerate([
        "ISO 9001:2015 certificate", "In-house BCT / ECT / Burst lab", "GST registered & filing", "Monthly capacity", "Lead time to Chakan",
        "Defect rate (PPM)", "Backup plant / BCP", "Flexo colours", "Recycled / FSC", "MSME (Udyam)"], start=1))
    html = f"""<html><head><style>
@page{{size:A4;margin:0}}
body{{margin:0;font-family:Inter,sans-serif;color:#1d2433;font-size:11px;font-feature-settings:"calt" 0,"tnum" 0,"liga" 0}}
.pg{{width:210mm;min-height:297mm;box-sizing:border-box;padding:0 16mm 18mm;position:relative;page-break-after:always}}
.lh{{display:flex;justify-content:space-between;align-items:center;padding:14mm 0 6mm;border-bottom:3px solid #0d7a6b}}
.logo{{font-family:'Inter Display';font-weight:800;font-size:26px;letter-spacing:-0.5px;color:#0d7a6b}} .logo span{{color:#1d2433}}
.tag{{font-size:9px;letter-spacing:2px;color:#6b7280;text-transform:uppercase}}
.addr{{text-align:right;font-size:9.5px;color:#4b5563;line-height:1.5}}
h2{{font-size:15px;margin:18px 0 4px}} .meta{{color:#4b5563;margin-bottom:10px}}
table{{width:100%;border-collapse:collapse;margin-top:8px}} th{{background:#0d7a6b;color:#fff;text-align:left;padding:5px 6px;font-weight:600}}
td{{padding:4px 6px;border-bottom:1px solid #e5e7eb}} .r{{text-align:right}}
.fn{{font-size:7.5px;color:#6b7280;margin-top:6px;line-height:1.4}}
.foot{{position:absolute;bottom:8mm;left:16mm;right:16mm;border-top:1px solid #d1d5db;padding-top:4px;font-size:8px;color:#6b7280;display:flex;justify-content:space-between}}
p{{line-height:1.55}}
</style></head><body>
<div class="pg">
<div class="lh"><div><div class="logo">ZENTRIX<span> PACKAGING</span></div><div class="tag">Serving Indian industry since 2001</div></div>
<div class="addr">Zentrix Packaging Solutions Pvt Ltd<br>Gat No. 1142, Wagholi, Pune 412207<br>GSTIN: 27AAKCZ7730M1ZJ<br>rohit@zentrixpack.example</div></div>
<h2>QUOTATION</h2><div class="meta">Our ref: ZPS/QT/1287 &nbsp;|&nbsp; Date: 09 December 2026 &nbsp;|&nbsp; Your ref: {RFQ}</div>
<p>To,<br>Ms Priya Kulkarni, Category Manager - Packaging<br>Vardhan Appliances Ltd, Chakan Plant, Pune</p>
<p>Dear Madam,<br>We thank you for the opportunity and are pleased to submit our most competitive rates for your annual requirement. All rates are per piece (per set for partitions), exclusive of GST, delivered at your Chakan plant.</p>
<table><tr><th>Item</th><th>Description</th><th>Size (mm)</th><th>Ply</th><th class="r">Rate (INR)*</th></tr>{''.join(rows)}</table>
<div class="fn">* Rates shown are list rates. A trade discount of 3.5% shall be applied on all invoices. &nbsp; Regret: 7-ply cartons above 800 mm length are presently outside our machine deckle; we regret items 22 and 23.<br>
Payment: 45 days. Validity: 31-03-2028. Delivery: 7 days from PO. Freight: included. Questionnaire response on following page.</div>
<div class="foot"><span>Bank: HDFC Bank, Wagholi | A/c Name: ZENTRIX TRADING CO. | A/c No. 50200071234567 | IFSC HDFC0004421</span><span>Page 1 of 2</span></div>
</div>
<div class="pg">
<div class="lh"><div><div class="logo">ZENTRIX<span> PACKAGING</span></div><div class="tag">Serving Indian industry since 2001</div></div>
<div class="addr">Zentrix Packaging Solutions Pvt Ltd<br>Gat No. 1142, Wagholi, Pune 412207<br>GSTIN: 27AAKCZ7730M1ZJ</div></div>
<h2>SUPPLIER QUESTIONNAIRE - RESPONSE</h2>
<table><tr><th>#</th><th>Question</th><th>Response</th></tr>{qrows}</table>
<p style="margin-top:24px">We assure you of our best quality and service at all times.<br><br>For Zentrix Packaging Solutions Pvt Ltd<br><br><b>Rohit Malhotra</b><br>Managing Director</p>
<div class="foot"><span>Bank: HDFC Bank, Wagholi | A/c Name: ZENTRIX TRADING CO. | A/c No. 50200071234567 | IFSC HDFC0004421</span><span>Page 2 of 2</span></div>
</div></body></html>"""
    h = os.path.join(HTML, "B_quote.html"); open(h, "w").write(html)
    fn = "Zentrix_Quotation_ZPS-QT-1287.pdf"
    jobs.append({"html": h, "out": os.path.join(VOUT, "B", fn), "kind": "pdf"})
    write_cert("B")
    email("B", f"Quotation against {RFQ} | Zentrix Packaging",
          "Dear Ms Kulkarni,\n\nPlease find enclosed our quotation and questionnaire response. We are confident of offering you the best value in the market with uncompromising quality.\n\nKindly let us know a convenient time for a plant visit.\n\nWarm regards,\nRohit Malhotra\nManaging Director\nZentrix Packaging Solutions Pvt Ltd",
          "2026-12-09T11:05:00+05:30", [fn, "ISO_9001_2015_Certificate.pdf"])


# =========================================================== C : Word, prose, USD
def vendor_C():
    d = Document()
    st = d.styles["Normal"]; st.font.name = "Calibri"; st.font.size = Pt(11)
    h = d.add_paragraph(); r = h.add_run("MEKONG BOARDWORKS CO., LTD."); r.bold = True; r.font.size = Pt(16); r.font.color.rgb = RGBColor(0x1A, 0x5C, 0x3A)
    d.add_paragraph("Lot C7, My Phuoc 3 Industrial Park, Ben Cat, Binh Duong, Vietnam  |  Tax code 3702581946  |  export@mekongboard.example")
    d.add_paragraph("Date: 9 December 2026")
    d.add_paragraph(f"To: Ms Priya Kulkarni, Vardhan Appliances Ltd, Pune, India\nSubject: Our offer for your enquiry {RFQ}")
    d.add_paragraph("Dear Ms Kulkarni,")
    d.add_paragraph("Thank you for including Mekong Boardworks in your sourcing event. We have been exporting corrugated packaging to customers in India, Bangladesh and the Middle East for eleven years and we would be glad to support your Chakan plant.")

    def usd(n):
        return f'USD {P["C"][n]["quoted_value"]:.3f}'

    three = ", ".join(f"item {n} at {usd(n)}" for n in range(1, 11))
    five = ", ".join(f"item {n} at {usd(n)}" for n in range(11, 21))
    d.add_paragraph(f"Our prices are quoted per carton in US Dollars on CIF Nhava Sheva basis. For the three-ply regular slotted cartons, your items 1 through 10, we offer {three}. "
                    f"For the five-ply range, your items 11 through 20, our prices are {five}.")
    d.add_paragraph(f"The heavy duty seven-ply cartons (items 21, 22 and 23) are offered at {usd(21)}, {usd(22)} and {usd(23)} per carton respectively. "
                    f"The E-flute die-cut mailers, items 24 and 25, come to {usd(24)} and {usd(25)}. Partition sets for items 26 and 27 are {usd(26)} and {usd(27)} per set, "
                    f"the three-ply pads (items 28 and 29) are {usd(28)} and {usd(29)} per piece, and the five-ply sleeve, item 30, is {usd(30)}.")
    d.add_paragraph("Commercial terms: prices are CIF Nhava Sheva, exclusive of Indian customs duty, port and clearing charges, which are for the buyer's account. "
                    "Payment terms are 30% advance with the purchase order and the balance 70% against scanned copy of the Bill of Lading. "
                    "Lead time is 45 days from PO including ocean transit. This offer is valid for 90 days. "
                    "For orders above 50,000 units per SKU we are pleased to offer an additional discount of 2%.")
    d.add_paragraph("Regarding your supplier questionnaire: we are ISO 9001:2015 certified and a copy of our certificate is attached. Our quality laboratory performs BCT, ECT, burst and Cobb tests on every production lot. "
                    "We are registered with the Vietnamese tax authority (tax code 3702581946) and are fully compliant. Our monthly capacity is approximately 3,000 tonnes across two corrugators. "
                    "Our complaint rate over the last twelve months was around 800 PPM. We operate two plants (Binh Duong and Dong Nai), which provides business continuity. "
                    "We can print up to six colours flexo. Our board carries FSC Mix certification with roughly 70% recycled fibre. As an overseas company, Indian MSME registration is not applicable to us.")
    d.add_paragraph("We look forward to a long-term partnership.")
    d.add_paragraph("Yours sincerely,\nNguyen Thi Lan\nExport Sales Manager")
    fn = "Mekong_Boardworks_Offer_VAL-RFQ-PKG-2026-031.docx"
    d.save(os.path.join(VOUT, "C", fn))
    write_cert("C")
    email("C", f"Offer - {RFQ} - Mekong Boardworks Vietnam",
          "Dear Ms Kulkarni,\n\nPlease find attached our offer letter in Word format and our ISO certificate.\n\nBest regards,\nNguyen Thi Lan\nExport Sales Manager | Mekong Boardworks Co., Ltd.",
          "2026-12-09T08:30:00+07:00", [fn, "ISO_9001_2015_Certificate.pdf"])


# =========================================================== D : rate card photo
def vendor_D():
    rows = []
    sr = 0
    for l in lines:
        n = l["line_no"]; s = l["spec"]; p = P["D"][n]
        if p["status"] == "not_quoted":
            continue
        sr += 1
        typ = s["type"]
        if typ == "RSC":
            item = f'{inch(s["L_mm"])} x {inch(s["W_mm"])} x {inch(s["H_mm"])}'; kind = f'{s["ply"]} PLY BOX'
        elif typ == "PARTITION":
            host = lines[s["for_line"] - 1]["spec"]
            item = f'{s["cells"]} KHANA PARTITION ({inch(host["L_mm"])}x{inch(host["W_mm"])}x{inch(host["H_mm"])})'; kind = "5 PLY"
        elif typ == "PAD":
            item = f'PAD {inch(s["sheet_mm"][0])} x {inch(s["sheet_mm"][1])}'; kind = "3 PLY"
        elif typ == "SLEEVE":
            item = f'SLEEVE {inch(s["L_mm"])} x {inch(s["W_mm"])} x {inch(s["H_mm"])}'; kind = "5 PLY"
        if p["status"] == "included":
            rate = '<span class="free">FREE*</span>'
        elif n == 7:
            rate = f'<span class="hw" id="hw7">{p["quoted_value"]:.2f}</span>&nbsp;&nbsp;<span class="struck">{p["printed_struck"]:.2f}</span>'
        elif n == 15:
            rate = f'<span id="blur15">{p["quoted_value"]:.2f}</span>'
        else:
            rate = f'{p["quoted_value"]:.2f}'
        rows.append(f"<tr><td>{sr}</td><td>{item}</td><td>{kind}</td><td class='r'>{rate}</td></tr>")
    caveat = os.path.abspath(os.path.join(BASE, "tools/node_modules/@fontsource/kalam/files/kalam-latin-400-normal.woff2"))
    html = f"""<html><head><style>
@font-face{{font-family:Hand;src:url('file://{caveat}')}}
body{{margin:0;background:#f4f1e8}}
.card{{width:900px;padding:34px 40px;background:#fbfaf4;font-family:'Liberation Mono','Courier 10 Pitch',monospace;color:#222}}
h1{{text-align:center;font-size:30px;margin:0;letter-spacing:2px}} .s{{text-align:center;font-size:15px;margin:2px 0}}
h2{{text-align:center;font-size:20px;margin:12px 0;text-decoration:underline}}
table{{width:100%;border-collapse:collapse;font-size:17px}} td,th{{border:1.5px solid #333;padding:5px 8px}} th{{background:#e8e4d4}}
.r{{text-align:right;position:relative}} .struck{{text-decoration:line-through;text-decoration-thickness:3px;color:#333}}
.hw{{font-family:Hand;color:#1b3a9a;font-size:27px;display:inline-block;transform:rotate(-6deg);line-height:0.8}}
.free{{font-weight:bold}} .note{{font-size:15px;margin-top:10px;line-height:1.5}}
.stamp{{font-family:Hand;color:#1b3a9a;font-size:22px;margin-top:8px;transform:rotate(-3deg)}}
</style></head><body><div class="card" id="card">
<h1>KESARWADI CARTON WORKS</h1>
<div class="s">Gat No. 87, Kharabwadi, Chakan, Pune 410501 &nbsp; Mob: 98xxxxxx12</div>
<div class="s">GSTIN: {V['D']['gstin']}</div>
<h2>RATE LIST 2026-27</h2>
<table><tr><th>Sr</th><th>Size (inch) / Item</th><th>Ply</th><th>Rate Rs/pc</th></tr>{''.join(rows)}</table>
<div class="note">* Pads FREE with 5 ply box orders.&nbsp; Rates INCLUSIVE of GST.&nbsp; Delivery Chakan/Talegaon free.<br>
Payment 30 days. Rates subject to change as per paper market.</div>
<div class="stamp">For Kesarwadi Carton Works - S.K.</div>
</div></body></html>"""
    h = os.path.join(HTML, "D_ratecard.html"); open(h, "w").write(html)
    jobs.append({"html": h, "out": os.path.join(HTML, "D_ratecard_flat.png"), "kind": "png", "selector": "#card", "blur_selector": "#blur15"})
    write_cert("D")
    body = ("Namaste madam,\n\nRate list attached (photo). Sizes as per your list. Questionnaire answers below:\n\n"
            "1. ISO - yes, certificate attached\n2. Lab - we have BCT tester and burst tester. ECT we get done outside\n3. GST - yes regular\n"
            "4. Capacity - 250 ton per month\n5. Lead time - 12 days\n6. Complaints - approx 2500 ppm\n7. Backup plant - no, single unit\n"
            "8. Printing - 2 colour\n9. Recycled - around 80%\n10. MSME - yes, Udyam no. UDYAM-MH-26-0178342\n\n"
            "Mailer box (die cut) we are not doing at present.\n\nThanks & regards\nSantosh Kesarwadi\nKesarwadi Carton Works\n\nSent from my phone")
    email("D", f"RATES - {RFQ}", body, "2026-12-10T21:14:00+05:30", ["IMG_20261210_210832.jpg", "ISO_9001_2015_Certificate.pdf"])


# =========================================================== E : one line email
def vendor_E():
    email("E", f"Re: {RFQ}",
          "Hi Priya,\n\n₹42/kg for the 5-ply, 38 for the 3-ply, rest same as last year, freight extra.\n\nMeera\n\n--\nMeera Deshpande | Indrayani Corrupack Pvt Ltd | Talegaon",
          "2026-12-10T18:02:00+05:30", [])


# =========================================================== clarification replies (prepared, delivered only when buyer clicks)
def replies():
    rd = os.path.join(OUT, "replies"); [os.makedirs(os.path.join(rd, k), exist_ok=True) for k in "CDE"]
    wf = R["prices"]  # noqa
    # E: weights + freight + questionnaire
    wt = []
    for l in lines:
        s = l["spec"]
        if s["type"] == "RSC" and s["ply"] in (3, 5):
            wt.append(f'  Item {l["line_no"]:>2}  {dims(l):>13} mm  {s["ply"]}-ply  {l["_weight_kg"] * 1.04:.3f} kg')
    qa = ANS_E
    body = ("Hi Priya,\n\nSorry for the short mail earlier. Answers to your points:\n\n"
            "1) Per-kg rates are on our standard board weight. Actual weight per box for the per-kg items:\n" + "\n".join(wt) +
            "\n\n2) Freight to Chakan works out to Rs 2.80 per kg on full truck loads.\n"
            "3) 'Same as last year' means the rates in our current rate contract VAL/PKG/RC-2025-014 for all other items (7-ply, mailers, partitions, pads, sleeve). Those rates are delivered.\n\n"
            "Questionnaire:\n"
            f"1. ISO 9001 - Yes, certificate attached (valid till Nov 2027)\n2. In-house lab - Yes, BCT, ECT and burst\n3. GST - Yes, regular\n4. Capacity - 600 MT/month\n"
            f"5. Lead time - 7 days\n6. Defects - 900 PPM\n7. Backup - Yes, second corrugator line and tie-up with sister unit\n8. Printing - 3 colour flexo\n9. Recycled - 70%\n10. MSME - No\n\n"
            "Regards,\nMeera")
    email("E", f"Re: Clarification required - {RFQ}", body, "2026-12-16T10:20:00+05:30", ["ISO_9001_2015_Certificate.pdf"], folder=os.path.join(rd, "E"))
    write_cert("E", folder=os.path.join(rd, "E"))
    # D: blurred cell value and confirmation
    d15 = P["D"][15]["quoted_value"]; l15 = lines[14]["spec"]
    body = (f"Madam,\n\nRate for {inch(l15['L_mm'])} x {inch(l15['W_mm'])} x {inch(l15['H_mm'])} 5 ply box is Rs {d15:.2f} per pc (GST included).\n"
            "Item 7 rate is the corrected rate written by hand, that is final.\n"
            "Yes all rates are including GST 18%.\nMailer boxes we cannot supply.\n\nThanks\nSantosh")
    email("D", f"Re: Clarification required - {RFQ}", body, "2026-12-16T09:05:00+05:30", [], folder=os.path.join(rd, "D"))
    # C: volume discount basis
    body = ("Dear Ms Kulkarni,\n\nThank you for your questions. The additional 2% discount applies where the annual contracted quantity per SKU exceeds 50,000 units; individual call-off orders can be smaller.\n"
            "Regarding our ISO certificate, the recertification audit was completed in October and the new certificate is awaited from the certification body. We will share it as soon as it is issued.\n\nBest regards,\nNguyen Thi Lan")
    email("C", f"Re: Clarification required - {RFQ}", body, "2026-12-16T08:10:00+07:00", [], folder=os.path.join(rd, "C"))


vendor_A(); vendor_B(); vendor_C(); vendor_D(); vendor_E(); replies()
json.dump(jobs, open(os.path.join(HTML, "jobs.json"), "w"), indent=2)
print("jobs:", len(jobs))
