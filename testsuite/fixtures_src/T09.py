from lib import *
# T09: mixed currency notations + regret (email), sub-totals with a wrong grand total (Excel), rate table embedded as an image
# inside a text PDF + conditional free pad (PDF), current-contract reference in a letter (Word),
# photo of a computer screen with a blurred cell, a hand correction and the rate column a row out of step (photo; GSTIN cancelled).
EM = "email body"
D = [(1, "3 ply box 200x150x100 mm"), (2, "3 ply box 300x250x200 mm"), (3, "3 ply box 300x200x150 mm"), (4, "3 ply box 400x300x200 mm"),
     (5, "5 ply box 500x400x350 mm"), (6, "5 ply box 700x500x500 mm"), (7, "7 ply box 1000x600x600 mm"), (8, "3 ply pad 500x400 mm")]
def priced(prices, verb, **kw):
    return [(n, n, d, p, verb(n, d, p), kw) for (n, d), p in zip(D, prices)]
XL = "Junnar_Cartons_Quote.xlsx"

FIX = {
 "V1": {"extraction": extraction(
    rows(EM, [(1, 1, D[0][1], "4.82", "1. 3 ply box 200x150x100 mm - ₹4.82"), (2, 2, D[1][1], "11.35", "2. 3 ply box 300x250x200 mm - INR 11.35"),
              (3, 3, D[2][1], "8.57", "3. 3 ply box 300x200x150 mm - Rs 8.57"), (4, 4, D[3][1], "15.89", "4. 3 ply box 400x300x200 mm - 15.89/- per pc"),
              (5, 5, D[4][1], "54.96", "5. 5 ply box 500x400x350 mm - Rs.54.96/-"), (6, 6, D[5][1], "99.51", "6. 5 ply box 700x500x500 mm - ₹99.51"),
              (7, 7, D[6][1], "260.90", "7. 7 ply box 1000x600x600 mm - INR 260.90"), (8, 8, D[7][1], "Regret", "8. 3 ply pad 500x400 mm - Regret")], loc="line {ref}"),
    identity=("Shirur Corrugators Pvt Ltd", None, None, None, "SHIRUR CORRUGATORS PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "30 days", 30, None, "Till 31-03-2028", 21),
    questionnaire=qa(EM, STD_QA(220, 12, 600, False, 1, True)), documents=cert("Shirur Corrugators Pvt Ltd", "QMS/V1/T09/26", "2028-06-30"))},
 "V2": {"extraction": extraction(
    rows(XL, [(1, 1, D[0][1], "4.5", "4.5", {"amount": 27000}), (2, 2, D[1][1], "11.4", "11.4", {"amount": 684000}), (3, 3, D[2][1], "8.35", "8.35", {"amount": 501000}),
              (4, 4, D[3][1], "15.55", "15.55", {"amount": 699750}), (5, 5, D[4][1], "55.18", "55.18", {"amount": 1103600}), (6, 6, D[5][1], "97.72", "97.72", {"amount": 5863200}),
              (7, 7, D[6][1], "256.43", "256.43", {"amount": 7692900}), (8, 8, D[7][1], "4.83", "4.83", {"amount": 217350})], loc="Quotation row Sr {ref}, column F"),
    stated_total=(18803456, "Quotation!H20: Grand total 18803456"),
    identity=("Junnar Cartons Pvt Ltd", None, None, None, "JUNNAR CARTONS PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "60 days from invoice", 60, None, "Till 31-03-2028", 12),
    questionnaire=qa(EM, STD_QA(220, 12, 2600, False, 1, False)), documents=cert("Junnar Cartons Pvt Ltd", "QMS/V2/T09/22", "2028-06-30"),
    unresolved=["Grand total (Quotation!H20: 18,803,456) does not equal the sum of the sub-totals (16,788,800)"])},
 "V3": {"extraction": extraction(
    rows("Ambegaon_Packaging_Quotation.pdf", priced(["5.06", "12.71", "9.17", "16.91", "58.47", "104.94", "279.13"], lambda n, d, p: f"{n} {d} {p}") +
         [(8, 8, D[7][1], "FREE*", "8 3 ply pad 500x400 mm FREE*", {"notes": "* Pads supplied FREE with 5-ply box orders."})],
         loc="page 1 table image, row {ref}"),
    identity=("Ambegaon Packaging Pvt Ltd", "27AAHEM1900L1ZD", None, "Talegaon, Pune", "AMBEGAON PACKAGING PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 21),
    questionnaire=qa(EM, STD_QA(220, 12, 1200, True, 2, True)), documents=cert("Ambegaon Packaging Pvt Ltd", "QMS/V3/T09/26", "2028-06-30"),
    unresolved=["Pad (line 8) free only with 5-ply box orders"]),
   "second_reads": {1: 5.06, 2: 12.71, 3: 9.17, 4: 16.91, 5: 58.47, 6: 104.94, 7: 279.13}},
 "V4": {"extraction": extraction(
    rows("Khed_Box_Works_Offer.docx", [(1, 1, D[0][1], "5.05", "5.05"), (2, 2, D[1][1], "11.89", "11.89"), (4, 3, D[3][1], "16.74", "16.74"),
              (5, 4, D[4][1], "59.00", "59.00"), (7, 5, D[6][1], "271.85", "271.85"), (8, 6, D[7][1], "5.19", "5.19")], loc="table row {ref}",
         reason="Matched by size and ply; the supplier numbers only the lines it prices"),
    identity=("Khed Box Works Pvt Ltd", None, None, None, "KHED BOX WORKS PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "30 days", 30, None, "Till 31-03-2028", 21),
    prev={"present": True, "applies_to": "remaining_lines", "lines": [], "verbatim": "Items not listed above: rates as per our current contract with you."},
    questionnaire=qa(EM, STD_QA(150, 7, 600, True, 2, False)), documents=cert("Khed Box Works Pvt Ltd", "QMS/V4/T09/22", "2028-06-30"),
    unresolved=["Lines 3 and 6 not priced: supplier refers to the current contract"])},
 "V5": {"extraction": extraction(
    rows("IMG_20261215_201016.jpg", [(1, 1, D[0][1], "5.12", "1 | 3 ply box 200x150x100 mm | 5.12"), (2, 2, D[1][1], "12.34", "2 | 3 ply box 300x250x200 mm | 12.34"),
              (3, 3, D[2][1], "9.19", "3 | 3 ply box 300x200x150 mm | 9.19", {"legib": "unclear", "notes": "Rate cell blurred; best reading 9.19"}),
              (4, 4, D[3][1], "16.79", "4 | 3 ply box 400x300x200 mm | 16.79"),
              (5, 5, D[4][1], "62.48", "5 | 5 ply box 500x400x350 mm | 62.48 (58.94 struck out)", {"legib": "corrected", "notes": "Printed 58.94 struck out, 62.48 handwritten"}),
              (6, 6, D[5][1], "100.03", "6 | 5 ply box 700x500x500 mm | 100.03"), (7, 7, D[6][1], "278.48", "7 | 7 ply box 1000x600x600 mm | 278.48"),
              (8, 8, D[7][1], "5.28", "8 | 3 ply pad 500x400 mm | 5.28")], loc="photo row Sr {ref}", legib="clear",
         reason="Photo of a screen; the rate column is a row out of step with the item text, so rates were paired with rows by following the grid"),
    identity=("Maval Cartons Pvt Ltd", "27AAHMR8312W1ZT", None, "Shirwal, Satara"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "60 days from invoice", 60, None, "Till 31-03-2028", 21),
    questionnaire=qa(EM, STD_QA(450, 12, 600, False, 4, True)), documents=cert("Maval Cartons Pvt Ltd", "QMS/V5/T09/26", "2028-06-30"),
    unresolved=["Sr 3 rate is blurred", "Sr 5 printed rate struck out and replaced by hand"]),
   "second_reads": {1: 5.12, 2: 12.34, 3: None, 4: 16.79, 5: 62.48, 6: 100.03, 7: 278.48, 8: 5.28}},
}
