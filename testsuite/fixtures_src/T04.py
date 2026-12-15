from lib import *
# T04: GST-inclusive with a missing line and an expired certificate (email), per-kg with weights (Excel),
# per-100 (PDF, photo), prices written as sentences (Word).
EM = "email body"
D = [(1, "3 ply box 200x150x100 mm"), (2, "3 ply box 300x250x200 mm"), (3, "3 ply box 400x300x200 mm"), (4, "3 ply box 450x350x250 mm"),
     (5, "5 ply box 500x400x350 mm"), (6, "5 ply box 600x400x400 mm"), (7, "7 ply box 1000x600x600 mm"), (8, "3 ply pad 500x400 mm")]
def priced(prices, verb, **kw):
    return [(n, n, d, p, verb(n, d, p), kw) for (n, d), p in zip(D, prices)]
XL = "Shivneri_Packaging_Quote.xlsx"

FIX = {
 "V1": {"extraction": extraction(
    rows(EM, [(1, 1, D[0][1], "5.97", "1. 3 ply box 200x150x100 mm - 5.97"), (2, 2, D[1][1], "14.22", "2. 3 ply box 300x250x200 mm - 14.22"),
              (3, 3, D[2][1], "19.88", "3. 3 ply box 400x300x200 mm - 19.88"), (4, 4, D[3][1], "27.13", "4. 3 ply box 450x350x250 mm - 27.13"),
              (5, 5, D[4][1], "69.55", "5. 5 ply box 500x400x350 mm - 69.55"), (6, 6, D[5][1], "83.95", "6. 5 ply box 600x400x400 mm - 83.95"),
              (8, 7, D[7][1], "6.34", "7. 3 ply pad 500x400 mm - 6.34", {"reason": "Supplier's item 7 is the 3-ply pad 500x400 mm, which is RFx line 8 (matched by size, not by serial number)"})],
         loc="line {ref}", tax="tax_inclusive"),
    identity=("Kaveri Boxes Pvt Ltd",), tax=("tax_inclusive", 18, "Prices per piece, inclusive of GST @18%."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "30 days", 30, None, "Till 31-03-2028", 15),
    questionnaire=qa(EM, STD_QA(220, 10, 2600, False, 2, True)), documents=cert("Kaveri Boxes Pvt Ltd", "QMS/V1/T04/20", "2026-03-31"),
    unresolved=["Line 7 (7-ply 1000x600x600) is not quoted", "ISO certificate expired on 2026-03-31 although Q1 says yes"])},
 "V2": {"extraction": extraction(
    rows(XL, [(n, n + 6, d, p, p, {}) for (n, d), p in zip(D, ["52.8", "44.8", "46", "43", "45.7", "46.2", "47.1", "51.3"])], loc="Quotation!F{ref}", unit="kg",
         reason="Same size and ply; rate column is INR/kg"),
    identity=("Shivneri Packaging Pvt Ltd",), tax=("ex_tax", None, "Prices per kg, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 7),
    weights=[(1, 0.0877, "Quotation!G7: 0.0877"), (2, 0.2432, "Quotation!G8: 0.2432"), (3, 0.3413, "Quotation!G9: 0.3413"), (4, 0.4664, "Quotation!G10: 0.4664"),
             (5, 1.184, "Quotation!G11: 1.184"), (6, 1.4003, "Quotation!G12: 1.4003"), (7, 5.3227, "Quotation!G13: 5.3227"), (8, 0.0948, "Quotation!G14: 0.0948")],
    questionnaire=qa(EM, STD_QA(150, 12, 600, False, 2, True)), documents=cert("Shivneri Packaging Pvt Ltd", "QMS/V2/T04/26", "2028-06-30"),
    unresolved=["Grand total shows 0 (no amounts for per-kg rates)"])},
 "V3": {"extraction": extraction(
    rows("Sinhagad_Cartons_Quotation.pdf", priced(["460.00", "1,132.00", "1,602.00", "2,159.00", "5,602.00", "6,668.00", "26,135.00", "502.00"], lambda n, d, p: f"{n} {d} {p}"),
         loc="page 1 table row 'Item {ref}'", per=100),
    identity=("Sinhagad Cartons Pvt Ltd", "27AASXP4125D1Z6", None, "Bhosari, Pune", "SINHAGAD CARTONS PVT LTD"), tax=("ex_tax", None, "Prices per 100 nos, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "60 days from invoice", 60, None, "Till 31-03-2028", 12),
    questionnaire=qa(EM, STD_QA(220, 15, 1200, False, 4, False)), documents=cert("Sinhagad Cartons Pvt Ltd", "QMS/V3/T04/23", "2028-06-30"))},
 "V4": {"extraction": extraction(
    rows("Rajgad_Corrugators_Offer.docx", priced(["4.65", "11.07", "15.74", "21.30", "55.16", "63.75", "255.68", "5.02"], lambda n, d, p: f"For the {d} our rate is {p}."), loc="para {line}"),
    identity=("Rajgad Corrugators Pvt Ltd",), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "30 days", 30, None, "Till 31-03-2028", 15),
    questionnaire=qa(EM, STD_QA(220, 10, 1200, True, 4, False)), documents=cert("Rajgad Corrugators Pvt Ltd", "QMS/V4/T04/23", "2028-06-30"))},
 "V5": {"extraction": extraction(
    rows("IMG_20261210_144472.jpg", priced(["491.00", "1,197.00", "1,570.00", "2,185.00", "5,551.00", "6,569.00", "25,602.00", "500.00"], lambda n, d, p: f"{n} | {d} | {p}"),
         loc="photo row Sr {ref}", legib="clear", per=100),
    identity=("Torna Box Co Pvt Ltd", "27AABLG2658H1Z2", None, "Ranjangaon, Pune"), tax=("ex_tax", None, "Prices per 100 nos, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "30 days", 30, None, "Till 31-03-2028", 10),
    questionnaire=qa(EM, STD_QA(150, 15, 600, True, 4, False)), documents=cert("Torna Box Co Pvt Ltd", "QMS/V5/T04/23", "2028-06-30")),
   "second_reads": {1: 491, 2: 1197, 3: 1570, 4: 2185, 5: 5551, 6: 6569, 7: 25602, 8: 500}},
}
