from lib import *
# T08: freight extra with no rate under a noisy signature (email), price per bundle of 25 (Excel), prices split between prose and a
# renumbered table, GST-inclusive with a rebate (PDF), inch sizes + expired certificate (Word), handwritten per-kg list (photo).
EM = "email body"
D = [(1, "3 ply box 200x150x100 mm"), (2, "3 ply box 300x200x150 mm"), (3, "3 ply box 400x300x200 mm"), (4, "3 ply box 500x350x300 mm"),
     (5, "5 ply box 500x400x350 mm"), (6, "7 ply box 1000x600x600 mm"), (7, "3 ply pad 600x400 mm"), (8, "3 ply mailer 300x220x80 mm")]
def priced(prices, verb, **kw):
    return [(n, n, d, p, verb(n, d, p), kw) for (n, d), p in zip(D, prices)]
PDF = "Baramati_Box_Works_Quotation.pdf"

FIX = {
 "V1": {"extraction": extraction(
    rows(EM, priced(["4.23", "7.55", "13.86", "21.29", "49.20", "226.91", "5.30", "9.65"], lambda n, d, p: f"{n}. {d} - {p}"), loc="line {ref}", deliv="ex_works"),
    identity=("Dehu Packaging Pvt Ltd", "27AAXRE5311F1ZM", None, "Plot 14/2, Sector 10, PCNTDA, Pune 411026", "DEHU PACKAGING PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(False, None, None, "Delivery basis: Ex-works, freight extra at actuals."),
    com=commercial("Ex-works", "30 days", 30, None, "Till 31-03-2028", 12),
    questionnaire=qa(EM, STD_QA(450, 15, 600, True, 2, True)), documents=cert("Dehu Packaging Pvt Ltd", "QMS/V1/T08/22", "2028-06-30"),
    unresolved=["Freight is extra 'at actuals' with no rate: ask for the freight charge to Chakan"])},
 "V2": {"extraction": extraction(
    rows("Saswad_Corrugated_Quote.xlsx", [(n, n + 6, d, p, p, {}) for (n, d), p in zip(D, ["111.5", "196.25", "373", "583", "1293.75", "6118.75", "142.25", "255.5"])],
         loc="Quotation!F{ref}", per=25, reason="Same size and ply; 'Rate per bundle' with 25 pieces per bundle"),
    identity=("Saswad Corrugated Pvt Ltd", None, None, None, "SASWAD CORRUGATED PVT LTD"), tax=("ex_tax", None, "Prices per bundle of 25, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 7),
    questionnaire=qa(EM, STD_QA(220, 12, 600, True, 4, True)), documents=cert("Saswad Corrugated Pvt Ltd", "QMS/V2/T08/25", "2028-06-30"))},
 "V3": {"extraction": extraction(
    rows(PDF, [(1, "prose", D[0][1], "5.20", "For your 3 ply box 200x150x100 mm we offer 5.20."), (2, "prose", D[1][1], "9.66", "For your 3 ply box 300x200x150 mm we offer 9.66."),
               (3, 1, D[2][1], "18.03", "1 3 ply box 400x300x200 mm 18.03"), (4, 2, D[3][1], "27.81", "2 3 ply box 500x350x300 mm 27.81"),
               (5, 3, D[4][1], "64.66", "3 5 ply box 500x400x350 mm 64.66"), (6, 4, D[5][1], "296.69", "4 7 ply box 1000x600x600 mm 296.69"),
               (7, 5, D[6][1], "6.67", "5 3 ply pad 600x400 mm 6.67"), (8, 6, D[7][1], "12.48", "6 3 ply mailer 300x220x80 mm 12.48")],
         loc="page 1 (item {ref})", tax="tax_inclusive", reason="Matched by size and ply: the table restarts numbering after the two items priced in the letter text"),
    identity=("Baramati Box Works Pvt Ltd", "27AACRY9071Y1Z3", None, "Waluj, Aurangabad", "BARAMATI BOX WORKS PVT LTD"), tax=("tax_inclusive", 18, "Prices per piece, inclusive of GST @18%."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    discounts=[("volume", 2, "total annual business exceeds Rs 40 lakh, credited quarterly", "award_value_threshold", 4000000, "Volume rebate 2% if total annual business exceeds Rs 40 lakh, credited quarterly.", PDF, "page 1 terms")],
    com=commercial("Delivered Chakan plant", "60 days from invoice", 60, None, "Till 31-03-2028", 21),
    questionnaire=qa(EM, STD_QA(150, 10, 1800, True, 4, False)), documents=cert("Baramati Box Works Pvt Ltd", "QMS/V3/T08/26", "2028-06-30"))},
 "V4": {"extraction": extraction(
    rows("Daund_Cartons_Offer.docx", [(1, 1, "3 ply box 8 x 6 x 4 in", "4.59", "4.59"), (2, 2, "3 ply box 12 x 8 x 6 in", "8.54", "8.54"),
              (3, 3, "3 ply box 16 x 12 x 8 in", "16.04", "16.04"), (4, 4, "3 ply box 20 x 14 x 12 in", "23.63", "23.63"),
              (5, 5, "5 ply box 20 x 16 x 14 in", "56.00", "56.00"), (6, 6, "7 ply box 39 x 24 x 24 in", "253.48", "253.48"),
              (7, 7, "3 ply pad 24 x 16 in", "6.02", "6.02"), (8, 8, "3 ply mailer 12 x 9 x 3 in", "11.11", "11.11")],
         loc="para {line}", reason="Inch sizes rounded to whole inches match this line's mm size, ply and type"),
    identity=("Daund Cartons Pvt Ltd", None, None, None, "DAUND CARTONS PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "30 days", 30, None, "Till 31-03-2028", 15),
    questionnaire=qa(EM, STD_QA(300, 12, 600, False, 1, True)), documents=cert("Daund Cartons Pvt Ltd", "QMS/V4/T08/21", "2026-03-31"),
    unresolved=["ISO certificate expired on 2026-03-31"])},
 "V5": {"extraction": extraction(
    rows("IMG_20261216_332361.jpg", priced(["51.00", "48.00", "44.20", "42.50", "45.90", "45.00", "48.20", "53.40"], lambda n, d, p: f"{n}) {d} - {p}"),
         loc="handwritten line {ref}", legib="clear", unit="kg", reason="Same size and ply; handwritten list, rates per kg"),
    identity=("Indapur Packaging Pvt Ltd",), tax=("ex_tax", None, "Prices per kg, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 10),
    questionnaire=qa(EM, STD_QA(300, 12, 1800, False, 4, True)), documents=cert("Indapur Packaging Pvt Ltd", "QMS/V5/T08/25", "2028-06-30"),
    unresolved=["Rates are per kg with no box weights"]),
   "second_reads": {1: 51.00, 2: 48.00, 3: 44.20, 4: 42.50, 5: 45.90, 6: 45.00, 7: 48.20, 8: 53.40}},
}
