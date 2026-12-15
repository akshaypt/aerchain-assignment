"""
Ten different real-world conditions per format, one per test event, so the suite does not test
the same template fifty times. Each renderer writes the supplier's files and returns the email body.
Traps that put a WRONG price on the page next to the right one (old prices in a forwarded thread,
a revised line, last year's column, a hidden column) never change the truth: the answer key keeps
the price that actually applies.
"""
import os, random
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment, PatternFill

EMAIL = ["plain", "tab_table", "hinglish", "forwarded_old", "sentences", "pipe_table", "revision", "long_signature", "mixed_symbols", "eu_decimal"]
XLSX = ["simple", "letterhead_merged", "sheet_per_ply", "transposed", "lastyear_vs_offered", "text_numbers", "hidden_old_column", "bundle_column", "subtotals", "lbh_columns"]
PDF = ["clean", "two_page", "borderless", "landscape_many_cols", "proforma", "scanned", "watermark", "letter_mixed", "table_image", "lossy"]
DOCX = ["table", "merged_header", "two_tables", "prose", "table_image", "bullets", "footer_terms", "codes_inches", "letter", "remarks_col"]
PHOTO = ["angled", "angled", "steep_angle", "dark_noisy", "rot90", "motion", "glare", "handwritten_ruled", "screen", "crumple_lowres"]
STYLES = {"email": EMAIL, "xlsx": XLSX, "pdf": PDF, "docx": DOCX, "photo": PHOTO}

def fmt_inr(x): return f"{x:,.2f}"

def render(c):
    """c: dict with v, ref_no, rows, L, item, refc, rate, terms, qa, bank, cur, edges, inches, weights, vdir, jobs, style, kalam, sender"""
    if c["fmt"] == "email": return email(c), []
    return {"xlsx": xlsx, "pdf": pdf, "docx": docx, "photo": photo}[c["fmt"]](c)

def qa_lines(c): return [f"Q{k}. {a}" for k, a in c["qa"]]
def sign(c): return ["", "Regards,", c["sender"], c["v"]["name"], c["bank"]]
def attach_body(c, extra=""):
    return ["Dear Ms Kulkarni,", "", f"Please find our quotation for {c['ref_no']} attached.{extra}", "", "Questionnaire answers:"] + qa_lines(c) + ["", "Regards,", c["sender"], c["v"]["name"]]

# ---------------------------------------------------------------- email (body only)
def email(c):
    s, rows, it, rt = c["style"], c["rows"], c["item"], c["rate"]
    head = ["Dear Ms Kulkarni,", "", f"Thank you for RFQ {c['ref_no']}. Our rates are as below:", ""]
    if s == "tab_table":
        body = head + ["Sr\tItem\tRate"] + [f"{c['refc'](r['ln'], i)}\t{it(r['ln'])}\t{rt(r)}" for i, r in enumerate(rows, 1)]
    elif s == "hinglish":
        body = ["Namaste madam,", "", "rates below as discussed, pls check", ""] + [f"{it(r['ln']).replace(' mm', '').replace('ply box', 'ply').lower()} -- {rt(r)}" for r in rows]
    elif s == "forwarded_old":
        old = [f"{i}. {it(r['ln'])} - {fmt_inr(round(r['q'] * 0.93, 2)) if r['status'] == 'quoted' else rt(r)}" for i, r in enumerate(rows, 1)]
        body = head + [f"{i}. {it(r['ln'])} - {rt(r)}" for i, r in enumerate(rows, 1)]
        tail = ["", "", "-----Original Message-----", "From: " + c["sender"], "Sent: 12 December 2025", "Subject: Rates for FY 2026-27", "",
                *["> " + x for x in ["Dear Sir,", "Our rates for last year:"] + old + ["Regards"]]]
        return body + [""] + c["terms"] + [""] + qa_lines(c) + sign(c) + tail
    elif s == "sentences":
        body = ["Dear Ms Kulkarni,", "", f"Thank you for RFQ {c['ref_no']}. " + " ".join(
            (f"For the {it(r['ln'])} our rate is {rt(r)}." if r["status"] == "quoted" else f"The {it(r['ln'])} is {rt(r)}.") for r in rows), ""]
    elif s == "pipe_table":
        body = head + ["| Sr | Item | Rate |", "|---|---|---|"] + [f"| {c['refc'](r['ln'], i)} | {it(r['ln'])} | {rt(r)} |" for i, r in enumerate(rows, 1)]
    elif s == "revision":
        # first list has two lines at an older, higher rate; the revision below gives the applicable rate
        rev = [r for r in rows if r["status"] == "quoted"][1:3]
        listed = [f"{i}. {it(r['ln'])} - {fmt_inr(round(r['q'] * 1.05, 2)) if r in rev else rt(r)}" for i, r in enumerate(rows, 1)]
        body = head + listed + ["", "REVISED after our call this morning:"] + [f"- {it(r['ln'])}: now {rt(r)} (instead of {fmt_inr(round(r['q'] * 1.05, 2))})" for r in rev]
    elif s == "long_signature":
        body = head + [f"{c['refc'](r['ln'], i)}. {it(r['ln'])} - {rt(r)}" for i, r in enumerate(rows, 1)]
        return body + [""] + c["terms"] + [""] + qa_lines(c) + sign(c) + ["Mob: +91 98220 41077 | Off: 020-2713 4455 | Fax: 020-2713 4456", "Plot 14/2, Sector 10, PCNTDA, Pune 411026",
                f"GST {c['v']['gstin']} | CIN U25202PN2011PTC139922 | Udyam UDYAM-MH-26-0011223", "DISCLAIMER: This e-mail and attachments are confidential. Rates are subject to our standard terms of sale (Rev 3, 2019), clause 7.2 and 12.5 apply. Please consider the environment before printing."]
    elif s == "eu_decimal":
        body = ["Dear Ms Kulkarni,", "", f"Re: {c['ref_no']}. Please find our offer below (prices in EUR, decimal comma):", ""] + [f"{c['refc'](r['ln'], i)}. {it(r['ln'])}: {rt(r)}" for i, r in enumerate(rows, 1)]
    else:  # plain, mixed_symbols
        body = head + [f"{c['refc'](r['ln'], i)}. {it(r['ln'])} - {rt(r)}" for i, r in enumerate(rows, 1)]
    return body + [""] + c["terms"] + [""] + qa_lines(c) + sign(c)

# ---------------------------------------------------------------- Excel
def xlsx(c):
    s, rows, L, edges = c["style"], c["rows"], c["L"], c["edges"]
    v = c["v"]; wb = Workbook(); ws = wb.active; ws.title = "Quotation"
    per = "100 nos" if "per_100" in edges else "bundle of 25" if "per_25" in edges else "kg" if "per_kg" in edges else "pc"
    def num(r): return r["q"] if r["status"] == "quoted" else c["rate"](r)
    def put_terms(sheet, start):
        for i, t in enumerate(c["terms"]): sheet.cell(row=start + i, column=1, value=t)
        sheet.cell(row=start + len(c["terms"]) + 1, column=1, value=c["bank"])
    if s == "transposed":
        ws["A1"] = v["name"]; ws["A2"] = f"Offer for {c['ref_no']}"
        labels = ["Item", "Size", "Ply", "Rate (INR/kg)" if "per_kg" in edges else "Rate", "Wt/box (kg)" if c["weights"] else None]
        labels = [x for x in labels if x]
        for j, lab in enumerate(labels): ws.cell(row=4 + j, column=1, value=lab)
        for i, r in enumerate(rows, 2):
            s_ = L[r["ln"]]["spec"]
            vals = [c["kind"](s_), c["size"](s_), s_["ply"], num(r)] + ([c["weights"].get(r["ln"])] if c["weights"] else [])
            for j, x in enumerate(vals): ws.cell(row=4 + j, column=i, value=x)
        put_terms(ws, 12)
    elif s == "sheet_per_ply":
        wb.remove(ws)
        for ply in sorted({L[r["ln"]]["spec"]["ply"] for r in rows}):
            sh = wb.create_sheet(f"{ply} Ply")
            sh.append(["Sr", "Item", "Size", "Rate (INR)"])
            for i, r in enumerate([r for r in rows if L[r["ln"]]["spec"]["ply"] == ply], 1):
                sh.append([i, c["kind"](L[r["ln"]]["spec"]), c["size"](L[r["ln"]]["spec"]), num(r)])
        t2 = wb.create_sheet("Terms"); put_terms(t2, 1)
    else:
        top = 6
        if s == "letterhead_merged":
            ws.merge_cells("A1:H2"); ws["A1"] = v["name"].upper(); ws["A1"].font = Font(size=16, bold=True); ws["A1"].alignment = Alignment(horizontal="center")
            ws.merge_cells("A3:H3"); ws["A3"] = f"{v['city']}  |  {c['bank']}"
            ws.merge_cells("A5:H5"); ws["A5"] = f"QUOTATION  -  {c['ref_no']}  -  09 Dec 2026"; top = 11
        else:
            ws["A1"] = v["name"]; ws["A2"] = f"Quotation against {c['ref_no']}"; ws["A3"] = "Date: 09-Dec-2026"
        if s == "lbh_columns":
            hdr = ["Sr", "Item", "L (mm)", "B (mm)", "H (mm)", "Ply", "Rate (INR)", "Per"]
        elif s == "lastyear_vs_offered":
            hdr = ["Sr", "Item", "Size", "Ply", "Last year rate", "Offered rate", "Per"]
        elif s == "hidden_old_column":
            hdr = ["Sr", "Item", "Size", "Ply", "Old", "Rate (INR)", "Per"]
        elif s == "bundle_column":
            hdr = ["Sr", "Item", "Size", "Ply", "Pcs/bundle", "Rate per bundle", "Qty/yr (bundles)"]
        else:
            hdr = ["Sr", "Item", "Size", "Ply", "Qty/yr", "Rate (INR/kg)" if "per_kg" in edges else f"Rate ({c['cur']})", "Per", "Amount"]
            if c["weights"]: hdr.insert(6, "Wt/box (kg)")
        for j, h in enumerate(hdr, 1): ws.cell(row=top, column=j, value=h).font = Font(bold=True)
        rr = top + 1; grand = 0.0; sub = 0.0; prev_ply = None
        for i, r in enumerate(rows, 1):
            l = L[r["ln"]]; sp = l["spec"]
            if s == "subtotals" and prev_ply is not None and sp["ply"] != prev_ply:
                ws.cell(row=rr, column=2, value=f"Sub-total {prev_ply} ply"); ws.cell(row=rr, column=len(hdr), value=round(sub, 2)); rr += 1; sub = 0
            prev_ply = sp["ply"]
            q = num(r)
            if s == "lbh_columns":
                dims = [sp.get("L_mm"), sp.get("W_mm"), sp.get("H_mm")] if "L_mm" in sp else [sp["sheet_mm"][0], sp["sheet_mm"][1], None]
                vals = [i, c["kind"](sp), *dims, sp["ply"], q, per]
            elif s == "lastyear_vs_offered":
                vals = [i, c["kind"](sp), c["size"](sp), sp["ply"], round(q * 0.95, 3) if isinstance(q, float) else "", q, per]
            elif s == "hidden_old_column":
                vals = [i, c["kind"](sp), c["size"](sp), sp["ply"], round(q * 0.9, 2) if isinstance(q, float) else "", q, per]
            elif s == "bundle_column":
                vals = [i, c["kind"](sp), c["size"](sp), sp["ply"], 25, q, round(l["annual_qty"] / 25)]
            elif s == "text_numbers":
                vals = [i, c["kind"](sp), c["size"](sp), sp["ply"], f"{l['annual_qty']:,}", f"₹ {q:,.2f}" if isinstance(q, float) else q, per, None]
            else:
                amt = q * l["annual_qty"] / (100 if "per_100" in edges else 1) if isinstance(q, float) and "per_kg" not in edges else None
                vals = [i, c["kind"](sp), c["size"](sp), sp["ply"], l["annual_qty"], q, per] + ([c["weights"].get(r["ln"])] if c["weights"] else []) + [round(amt, 2) if amt else None]
                if c["weights"]: vals = vals[:6] + [c["weights"].get(r["ln"])] + [per, None]
                grand += amt or 0; sub += amt or 0
            for j, x in enumerate(vals, 1): ws.cell(row=rr, column=j, value=x)
            rr += 1
        if s == "subtotals":
            ws.cell(row=rr, column=2, value=f"Sub-total {prev_ply} ply"); ws.cell(row=rr, column=len(hdr), value=round(sub, 2)); rr += 1
        if s in ("simple", "subtotals", "letterhead_merged"):
            ws.cell(row=rr + 1, column=2, value="Grand total"); ws.cell(row=rr + 1, column=len(hdr), value=round(grand * (1.12 if "totals_wrong" in edges else 1), 2))
        if s == "hidden_old_column": ws.column_dimensions["E"].hidden = True
        if "terms_sheet" in edges:
            t2 = wb.create_sheet("Terms"); put_terms(t2, 1)
        else:
            put_terms(ws, rr + 3)
    fn = f"{v['short'].replace(' ', '_')}_Quote.xlsx"; wb.save(os.path.join(c["vdir"], fn))
    return attach_body(c), [fn]

# ---------------------------------------------------------------- HTML pieces
def table_html(c, cls="", cols=("Item", "Description", "Rate"), extra=None):
    trs = "".join(f"<tr><td>{c['refc'](r['ln'], i)}</td><td>{c['item'](r['ln'])}</td>{extra(r) if extra else ''}<td class='r'>{c['rate'](r, True)}</td></tr>" for i, r in enumerate(c["rows"], 1))
    return f"<table class='{cls}'><tr>{''.join(f'<th>{h}</th>' for h in cols)}</tr>{trs}</table>"

def alt_note(c):
    a = next((r for r in c["rows"] if r["status"] == "quoted" and r["e"].get("alt_offer")), None)
    return f"<p>Note: for item {a['ln']} we offer {a['e']['alt_offer']} (stronger board) at the same rate.</p>" if a else ""

CSS = """@page{size:A4;margin:0} body{margin:0;font-family:Inter,sans-serif;FF;font-size:12px;color:#1d2433}
.pg{width:210mm;min-height:297mm;box-sizing:border-box;padding:16mm;position:relative;page-break-after:always} h1{font-size:20px;margin:0}
table{width:100%;border-collapse:collapse;margin-top:10px} th{background:#24466b;color:#fff;text-align:left;padding:5px} td{padding:4px 5px;border-bottom:1px solid #ddd}
.r{text-align:right} p{line-height:1.5} table.nb th{background:none;color:#111;border-bottom:2px solid #111} table.nb td{border:none}
.wm{position:absolute;top:110mm;left:20mm;font-size:120px;font-weight:800;color:rgba(200,30,30,.18);transform:rotate(-30deg)} .small{font-size:8px;color:#666}"""

def pdf(c):
    s, v, edges = c["style"], c["v"], c["edges"]
    ff = "" if "lossy_text_layer" in edges else 'font-feature-settings:"calt" 0,"liga" 0'
    css = CSS.replace("FF", ff)
    head = f"<h1>{v['name'].upper()}</h1><div>{v['city']} &nbsp; {'GSTIN: ' + v['gstin'] if v['gstin'] else 'Tax ID: ' + str(v['tax_id'])}</div>"
    terms = "<br>".join(c["terms"]); fn = f"{v['short'].replace(' ', '_')}_Quotation.pdf"; out = os.path.join(c["vdir"], fn)
    if s == "two_page":
        body = f"<div class='pg'>{head}<h2>QUOTATION</h2><div>Ref: {c['ref_no']} &nbsp; Date: 09-12-2026</div>{table_html(c)}<p>Terms and conditions overleaf.</p></div><div class='pg'><h2>TERMS AND CONDITIONS</h2><p class='small'>{terms}</p><p>{c['bank']}</p><p>For {v['name']}</p></div>"
    elif s == "borderless":
        body = f"<div class='pg'>{head}<h2 style='text-align:right'>Quotation No. Q/26/{len(v['name'])}</h2>{table_html(c, 'nb', ('No.', 'Particulars', 'Rate'))}<p>{terms}</p><p>{c['bank']}</p></div>"
    elif s == "landscape_many_cols":
        css = css.replace("size:A4", "size:A4 landscape").replace("width:210mm;min-height:297mm", "width:297mm;min-height:210mm")
        extra = lambda r: f"<td>{c['L'][r['ln']]['spec']['ply']}</td><td class='r'>{c['L'][r['ln']]['annual_qty']:,}</td><td>{'100 nos' if 'per_100' in edges else 'pc'}</td>"
        body = f"<div class='pg'>{head}<h2>RATE OFFER</h2>{table_html(c, '', ('Sr', 'Item', 'Ply', 'Annual qty', 'Per', 'Rate (INR)'), extra)}<p>{terms}</p><p>{c['bank']}</p></div>"
    elif s == "proforma":
        body = f"<div class='pg'>{head}<h2>PROFORMA INVOICE / OFFER</h2><div>Consignee: Vardhan Appliances Ltd, Chakan &nbsp; Port of discharge: Nhava Sheva &nbsp; Incoterm: CIF</div>{table_html(c, '', ('Line', 'Goods description', 'Unit price'))}<p>{terms}</p><p>{c['bank']}</p></div>"
    elif s == "watermark":
        body = f"<div class='pg'><div class='wm'>COPY</div>{head}<h2>QUOTATION</h2>{table_html(c)}{alt_note(c)}<p>{terms}</p><p>{c['bank']}</p></div>"
    elif s == "letter_mixed":
        q = [r for r in c["rows"] if r["status"] == "quoted"]
        first, rest = q[:2], c["rows"]
        prose = " ".join(f"For your {c['item'](r['ln'])} we offer {c['rate'](r)}." for r in first)
        c2 = dict(c); c2["rows"] = [r for r in rest if r not in first]
        body = f"<div class='pg'>{head}<p>Ref: {c['ref_no']}</p><p>Dear Madam,</p><p>{prose} The remaining items are priced below.</p>{table_html(c2)}<p>{terms}</p><p>{c['bank']}</p></div>"
    elif s == "table_image":
        img = os.path.join(c["vdir"], "_tableimg.png")
        th = os.path.join(c["vdir"], "_tableimg.html")
        open(th, "w").write(f"<html><head><style>{css} body{{background:#fff}} .t{{width:170mm;padding:6px;font-family:Arial}}</style></head><body><div class='t'>{table_html(c)}</div></body></html>")
        c["jobs"].append({"html": th, "out": img, "kind": "png", "selector": ".t"})
        body = f"<div class='pg'>{head}<h2>QUOTATION</h2><div>Ref: {c['ref_no']}</div><p>Our rates are given in the table below (copied from our price system).</p><img src='file://{img}' style='width:170mm'><p>{terms}</p><p>{c['bank']}</p></div>"
    else:  # clean, scanned, lossy
        body = f"<div class='pg'>{head}<h2>QUOTATION</h2><div>Ref: {c['ref_no']} &nbsp; Date: 09-12-2026</div>{table_html(c)}{alt_note(c)}<p>{terms}</p><p>{c['bank']}</p><p>For {v['name']}<br>Authorised signatory</p></div>"
    h = os.path.join(c["vdir"], "_quote.html"); open(h, "w").write(f"<html><head><style>{css}</style></head><body>{body}</body></html>")
    if s == "scanned": c["jobs"].append({"html": h, "out": os.path.join(c["vdir"], "_flat.png"), "kind": "png", "selector": ".pg", "then_pdf_image": out})
    else: c["jobs"].append({"html": h, "out": out, "kind": "pdf"})
    return attach_body(c), [fn]

# ---------------------------------------------------------------- Word
def docx(c):
    from docx import Document
    from docx.shared import Mm
    s, v, rows, it, rt = c["style"], c["v"], c["rows"], c["item"], c["rate"]
    d = Document(); d.add_heading(v["name"], 1); d.add_paragraph(f"Ref: {c['ref_no']}    Date: 09 December 2026"); d.add_paragraph("Dear Madam,")
    def table(rs, hdr=("Item", "Description", f"Rate ({c['cur']})"), remarks=None):
        t = d.add_table(rows=1, cols=len(hdr) + (1 if remarks else 0))
        for j, h in enumerate(list(hdr) + (["Remarks"] if remarks else [])): t.rows[0].cells[j].text = h
        for i, r in enumerate(rs, 1):
            cl = t.add_row().cells; cl[0].text, cl[1].text, cl[2].text = c["refc"](r["ln"], i), it(r["ln"]), rt(r)
            if remarks: cl[3].text = remarks
        return t
    terms_here = True
    if s == "prose":
        d.add_paragraph("We are pleased to offer our rates as follows.")
        for r in rows: d.add_paragraph(f"For the {it(r['ln'])} our rate is {rt(r)}." if r["status"] == "quoted" else f"For the {it(r['ln'])}: {rt(r)}.")
    elif s == "merged_header":
        t = d.add_table(rows=2, cols=3); a = t.rows[0].cells[0].merge(t.rows[0].cells[2]); a.text = "PRICE SCHEDULE (CIF Nhava Sheva)"
        t.rows[1].cells[0].text, t.rows[1].cells[1].text, t.rows[1].cells[2].text = "Item", "Description", "Unit price (USD)"
        for i, r in enumerate(rows, 1):
            cl = t.add_row().cells; cl[0].text, cl[1].text, cl[2].text = c["refc"](r["ln"], i), it(r["ln"]), rt(r)
    elif s == "two_tables":
        for ply in sorted({c["L"][r["ln"]]["spec"]["ply"] for r in rows}):
            d.add_paragraph(f"{ply}-ply items (rate per kg):"); table([r for r in rows if c["L"][r["ln"]]["spec"]["ply"] == ply])
    elif s == "table_image":
        d.add_paragraph("Please see our price table below (screenshot from our ERP).")
        img = os.path.join(c["vdir"], "_tableimg.png"); th = os.path.join(c["vdir"], "_tableimg.html")
        open(th, "w").write(f"<html><head><style>{CSS.replace('FF', '')} body{{background:#fff}} .t{{width:170mm;padding:6px;font-family:Arial}}</style></head><body><div class='t'>{table_html(c)}</div></body></html>")
        c["jobs"].append({"html": th, "out": img, "kind": "png", "selector": ".t"})
        fn = f"{v['short'].replace(' ', '_')}_Offer.docx"
        c["jobs"].append({"kind": "docx_image", "image": img, "out": os.path.join(c["vdir"], fn), "before": [v["name"], f"Ref: {c['ref_no']}    Date: 09 December 2026", "Dear Madam,", "Please see our price table below (screenshot from our ERP)."],
                          "after": c["terms"] + [c["bank"], f"For {v['name']}"]})
        return attach_body(c), [fn]
    elif s == "bullets":
        d.add_paragraph("Our offer:")
        for r in rows: d.add_paragraph(f"{it(r['ln'])}: {rt(r)}", style="List Bullet")
    elif s == "footer_terms":
        d.add_paragraph("We are pleased to offer our rates as follows."); table(rows); terms_here = False
        foot = d.sections[0].footer.paragraphs[0]; foot.text = " | ".join(c["terms"]) + " | " + c["bank"]
    elif s == "letter":
        d.add_paragraph(f"With reference to your RFQ {c['ref_no']}, we are glad to continue our association. Our rates are:"); table(rows)
    elif s == "remarks_col":
        d.add_paragraph("We are pleased to offer our rates as follows."); table(rows, remarks="Ex-works, freight extra")
    else:  # table, codes_inches
        d.add_paragraph("We are pleased to offer our rates as follows."); table(rows)
    if terms_here:
        for tt in c["terms"]: d.add_paragraph(tt)
        d.add_paragraph(c["bank"])
    d.add_paragraph(f"For {v['name']}")
    fn = f"{v['short'].replace(' ', '_')}_Offer.docx"; d.save(os.path.join(c["vdir"], fn))
    return attach_body(c), [fn]

# ---------------------------------------------------------------- photo
def photo(c):
    s, v = c["style"], c["v"]
    if s == "handwritten_ruled":
        lines = "".join(f"<div class='ln'>{i}) {c['item'](r['ln'])} &nbsp;&mdash;&nbsp; {c['rate'](r, True)}</div>" for i, r in enumerate(c["rows"], 1))
        html = f"""<html><head><style>@font-face{{font-family:Hand;src:url('file://{c['kalam']}')}} body{{margin:0}}
.card{{width:760px;padding:28px 40px 40px 70px;background:repeating-linear-gradient(#fdfcf6 0 33px,#9db8e0 33px 34px);font-family:Hand;color:#1b2f7a;font-size:24px;line-height:34px;border-left:3px solid #e39a9a}}
.struck{{text-decoration:line-through}} .hw{{color:#0b1f6a}} .blur{{filter:blur(1.6px);display:inline-block}}</style></head><body><div class="card">
<div style="font-size:30px">{v['name']} - rates</div><div>To: Vardhan Appliances, Chakan</div>{lines}<div>{'<br>'.join(c['terms'])}</div><div>- {c['sender']}</div></div></body></html>"""
    else:
        trs = "".join(f"<tr><td>{c['refc'](r['ln'], i)}</td><td>{c['item'](r['ln'])}</td><td class='r'>{c['rate'](r, True)}</td></tr>" for i, r in enumerate(c["rows"], 1))
        html = f"""<html><head><style>@font-face{{font-family:Hand;src:url('file://{c['kalam']}')}} body{{margin:0;background:#f4f1e8}}
.card{{width:820px;padding:30px 36px;background:#fbfaf4;font-family:'Liberation Mono',monospace;color:#222}} h1{{text-align:center;font-size:26px;margin:0}}
table{{width:100%;border-collapse:collapse;font-size:17px;margin-top:10px}} td,th{{border:1.5px solid #333;padding:5px 8px}} .r{{text-align:right}}
.struck{{text-decoration:line-through;text-decoration-thickness:3px}} .hw{{font-family:Hand;color:#1b3a9a;font-size:26px;display:inline-block;transform:rotate(-5deg);line-height:.8}}
.blur{{filter:blur(1.9px);display:inline-block}} .note{{font-size:15px;margin-top:10px;line-height:1.5}}</style></head><body><div class="card">
<h1>{v['name'].upper()}</h1><div style="text-align:center">{v['city']} &nbsp; GSTIN: {v['gstin']}</div><h2 style="text-align:center">RATE LIST</h2>
<table><tr><th>Sr</th><th>Item</th><th>Rate</th></tr>{trs}</table><div class="note">{'<br>'.join(c['terms'])}</div></div></body></html>"""
    h = os.path.join(c["vdir"], "_card.html"); open(h, "w").write(html)
    fn = f"IMG_2026121{random.randint(0, 9)}_{random.randint(100000, 999999)}.jpg"
    c["jobs"].append({"html": h, "out": os.path.join(c["vdir"], "_flat.png"), "kind": "png", "selector": ".card", "then_photo": os.path.join(c["vdir"], fn), "seed": random.randint(1, 999), "fx": s})
    body = ["Namaste madam,", "", "Rate list photo attached. Sizes as per your RFQ.", "", "Questionnaire:"] + qa_lines(c) + ["", "Thanks", c["sender"], "Sent from my phone"]
    return body, [fn]
