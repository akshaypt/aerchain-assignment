from lib import *
# T03: per-kg (email, Word), terms and trade discount on a second sheet + no questionnaire (Excel), regret (PDF), hand-corrected angled photo.
EM = "email body"
D = [(1, "3 ply box 200x150x100 mm"), (2, "5 ply box 600x400x400 mm"), (3, "5 ply box 600x450x450 mm"), (4, "5 ply box 700x500x500 mm"),
     (5, "7 ply box 800x600x600 mm"), (6, "7 ply box 1000x600x600 mm"), (7, "3 ply pad 600x400 mm"), (8, "3 ply pad 500x400 mm")]
def priced(prices, verb, **kw):
    return [(n, n, d, p, verb(n, d, p), kw) for (n, d), p in zip(D, prices)]

FIX = {
 "V1": {"extraction": extraction(
    rows(EM, priced(["53.80", "46.00", "47.90", "47.70", "47.40", "49.10", "52.20", "52.80"], lambda n, d, p: f"{n}. {d} - {p}"), loc="line {ref}", unit="kg",
         reason="Same size and ply; rate is per kg as stated under the list"),
    identity=("Mula Packaging Pvt Ltd",), tax=("ex_tax", None, "Prices per kg, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "60 days from invoice", 60, None, "Till 31-03-2028", 10),
    questionnaire=qa(EM, STD_QA(220, 10, 600, False, 2, False)), documents=cert("Mula Packaging Pvt Ltd", "QMS/V1/T03/23", "2028-06-30"),
    unresolved=["Prices are per kg and no box weights are given: ask for the weight per box"])},
 "V2": {"extraction": extraction(
    rows("Wainganga_Boxes_Quote.xlsx", [(n, n + 6, d, p, p, {}) for (n, d), p in zip(D, ["5.03", "71.03", "84.85", "102.68", "236.23", "278.04", "6.4", "5.47"])], loc="Quotation!F{ref}"),
    identity=("Wainganga Boxes Pvt Ltd",), tax=("ex_tax", None, "Terms!A1: Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Terms!A2: Delivered to your Chakan plant, freight included."),
    discounts=[("trade", 3, None, "none", None, "A trade discount of 3% applies on all invoices.", "Wainganga_Boxes_Quote.xlsx", "Terms!A6")],
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 21),
    questionnaire=[], documents=cert("Wainganga Boxes Pvt Ltd", "QMS/V2/T03/23", "2028-06-30"),
    unresolved=["Questionnaire not answered"])},
 "V3": {"extraction": extraction(
    rows("Penganga_Cartons_Quotation.pdf", priced(["4.83", "68.26", "79.21", "100.87", "234.80", "264.15", "5.87"], lambda n, d, p: f"{n} {d} {p}") +
         [(8, 8, D[7][1], "Regret", "8 3 ply pad 500x400 mm Regret")], loc="page 1 table row 'Item {ref}'"),
    identity=("Penganga Cartons Pvt Ltd", "27AALFE7609G1Z8", None, "Shirwal, Satara", "PENGANGA CARTONS PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 7),
    questionnaire=qa(EM, STD_QA(150, 12, 1200, True, 2, True)), documents=cert("Penganga Cartons Pvt Ltd", "QMS/V3/T03/23", "2028-06-30"))},
 "V4": {"extraction": extraction(
    rows("Varna_Packaging_Offer.docx", [(n, n, d, p, p, {}) for (n, d), p in zip(D, ["55.00", "49.20", "47.50", "48.80", "48.10", "49.00", "53.30", "55.00"])], loc="para {line}", unit="kg",
         reason="Same size and ply; rates are per kg (para 32)"),
    identity=("Varna Packaging Pvt Ltd",), tax=("ex_tax", None, "Prices per kg, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "30 days", 30, None, "Till 31-03-2028", 21),
    questionnaire=qa(EM, STD_QA(220, 7, 600, False, 2, True)), documents=cert("Varna Packaging Pvt Ltd", "QMS/V4/T03/23", "2028-06-30"),
    unresolved=["Table header says Rate (INR) but the terms say prices are per kg: confirm the unit and ask for box weights"])},
 "V5": {"extraction": extraction(
    rows("IMG_20261211_515282.jpg", [
        (1, 1, D[0][1], "4.80", "1 | 3 ply box 200x150x100 mm | 4.80", {}),
        (2, 2, D[1][1], "66.42", "2 | 5 ply box 600x400x400 mm | 66.42", {}),
        (3, 3, D[2][1], "76.03", "3 | 5 ply box 600x450x450 mm | 76.03", {}),
        (4, 4, D[3][1], "100.42", "4 | 5 ply box 700x500x500 mm | 100.42", {}),
        (5, 5, D[4][1], "240.42", "5 | 7 ply box 800x600x600 mm | 240.42 (226.81 struck out)", {"legib": "corrected", "notes": "Printed 226.81 struck out; 240.42 handwritten. Photo is angled: rates matched to rows by following the grid."}),
        (6, 6, D[5][1], "263.25", "6 | 7 ply box 1000x600x600 mm | 263.25", {}),
        (7, 7, D[6][1], "5.87", "7 | 3 ply pad 600x400 mm | 5.87", {}),
        (8, 8, D[7][1], "5.06", "8 | 3 ply pad 500x400 mm | 5.06", {})], loc="photo row Sr {ref}", legib="clear"),
    identity=("Panchganga Corrugates Pvt Ltd", "27AATAH5161B1ZM", None, "Ambad, Nashik"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 10),
    questionnaire=qa(EM, STD_QA(150, 15, 1200, True, 4, False)), documents=cert("Panchganga Corrugates Pvt Ltd", "QMS/V5/T03/23", "2028-06-30")),
   "second_reads": {1: 4.80, 2: 66.42, 3: 76.03, 4: 100.42, 5: 240.42, 6: 263.25, 7: 5.87, 8: 5.06}},
}
