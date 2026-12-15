from lib import *
# T07: in-mail revision + award-value rebate (email), hidden "Old" column with a missing line and a regret (Excel),
# alternative spec offered under a COPY watermark with a bank mismatch (PDF), terms only in the page footer (Word), glare photo GST-inclusive.
EM = "email body"
D = [(1, "3 ply box 350x250x200 mm"), (2, "3 ply box 400x300x200 mm"), (3, "5 ply box 400x300x300 mm"), (4, "5 ply box 600x450x450 mm"),
     (5, "5 ply box 700x500x500 mm"), (6, "7 ply box 800x600x600 mm"), (7, "7 ply box 1000x600x600 mm"), (8, "3 ply pad 600x400 mm")]
def priced(prices, verb, **kw):
    return [(n, n, d, p, verb(n, d, p), kw) for (n, d), p in zip(D, prices)]

FIX = {
 "V1": {"extraction": extraction(
    rows(EM, [(1, 1, D[0][1], "13.61", "1. 3 ply box 350x250x200 mm - 13.61"),
              (2, 2, D[1][1], "16.78", "- 3 ply box 400x300x200 mm: now 16.78 (instead of 17.62)", {"notes": "Revised in the same mail from 17.62"}),
              (3, 3, D[2][1], "38.58", "- 5 ply box 400x300x300 mm: now 38.58 (instead of 40.51)", {"notes": "Revised in the same mail from 40.51"}),
              (4, 4, D[3][1], "84.24", "4. 5 ply box 600x450x450 mm - 84.24"), (5, 5, D[4][1], "102.86", "5. 5 ply box 700x500x500 mm - 102.86"),
              (6, 6, D[5][1], "233.98", "6. 7 ply box 800x600x600 mm - 233.98"), (7, 7, D[6][1], "276.11", "7. 7 ply box 1000x600x600 mm - 276.11"),
              (8, 8, D[7][1], "6.36", "8. 3 ply pad 600x400 mm - 6.36")], loc="line {ref}"),
    identity=("Ajanta Corrugators Pvt Ltd", None, None, None, "AJANTA CORRUGATORS PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    discounts=[("volume", 2, "total annual business exceeds Rs 40 lakh, credited quarterly", "award_value_threshold", 4000000,
                "Volume rebate 2% if total annual business exceeds Rs 40 lakh, credited quarterly.", EM, "terms")],
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 15),
    questionnaire=qa(EM, STD_QA(300, 7, 600, False, 1, False)), documents=cert("Ajanta Corrugators Pvt Ltd", "QMS/V1/T07/25", "2028-06-30"))},
 "V2": {"extraction": extraction(
    rows("Ellora_Cartons_Quote.xlsx", [(1, 1, D[0][1], "13.13", "13.13"), (2, 2, D[1][1], "16.39", "16.39"), (3, 3, D[2][1], "38.49", "38.49"),
              (4, 4, D[3][1], "81.54", "81.54"), (5, 5, D[4][1], "105.68", "105.68"), (6, 6, D[5][1], "237.25", "237.25"),
              (8, 7, "3 ply pad 600x400", "Regret", "Regret", {"reason": "Supplier's Sr 7 is the 600x400 pad, RFx line 8"})],
         loc="Quotation!F{line}", reason="Same size and ply; 'Rate (INR)' column used, not the 'Old' column"),
    identity=("Ellora Cartons Pvt Ltd", None, None, None, "ELLORA CARTONS PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "60 days from invoice", 60, None, "Till 31-03-2028", 7),
    questionnaire=qa(EM, STD_QA(450, 10, 1200, True, 4, True)), documents=cert("Ellora Cartons Pvt Ltd", "QMS/V2/T07/22", "2028-06-30"),
    unresolved=["Line 7 (7-ply 1000x600x600) is not in the quotation", "Column 'Old' holds different figures; the 'Rate (INR)' column was used"])},
 "V3": {"extraction": extraction(
    rows("Daulatabad_Packaging_Quotation.pdf", [(1, 1, D[0][1], "12.35", "1 3 ply box 350x250x200 mm 12.35",
              {"conf": "low", "reason": "Supplier offers 5-ply instead of the requested 3-ply for this size (note under the table): not the requested specification", "notes": "Alternative offer: 5-ply at the same rate"})] +
         priced(["15.92", "34.30", "75.99", "94.86", "222.65", "249.73", "5.79"], lambda n, d, p: f"{n} {d} {p}")[1:] if False else
         [(1, 1, D[0][1], "12.35", "1 3 ply box 350x250x200 mm 12.35",
           {"conf": "low", "reason": "Supplier offers 5-ply instead of the requested 3-ply for this size (note under the table): not the requested specification", "notes": "Alternative offer: 5-ply at the same rate"})] +
         [(n, n, d, p, f"{n} {d} {p}", {}) for (n, d), p in zip(D[1:], ["15.92", "34.30", "75.99", "94.86", "222.65", "249.73", "5.79"])],
         loc="page 1 table row 'Item {ref}'"),
    identity=("Daulatabad Packaging Pvt Ltd", "27AANXU7944F1ZL", None, "Chakan, Pune", "ACME TRADING CO."), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 21),
    questionnaire=qa(EM, STD_QA(450, 12, 2600, False, 2, True)), documents=cert("Daulatabad Packaging Pvt Ltd", "QMS/V3/T07/27", "2028-06-30"),
    unresolved=["Item 1: 5-ply offered instead of 3-ply", "Bank account name 'ACME TRADING CO.' differs from the quoting company"])},
 # V4: the Word file's terms sit in the page footer; the parser now includes header and footer text.
 "V4": {"extraction": extraction(
    rows("Jejuri_Boxes_Offer.docx", [(n, n, d, p, p, {}) for (n, d), p in zip(D, ["13.03", "16.53", "35.66", "81.91", "98.65", "238.19", "259.72", "5.95"])], loc="para {line}"),
    identity=("Jejuri Boxes Pvt Ltd", None, None, None, "JEJURI BOXES PVT LTD"), tax=("ex_tax", None, "[footer] Prices per piece, exclusive of GST."),
    freight=(True, None, None, "[footer] Delivery basis: Delivered to your Chakan plant, freight included."),
    discounts=[("volume", 2, "total annual business exceeds Rs 40 lakh, credited quarterly", "award_value_threshold", 4000000,
                "Volume rebate 2% if total annual business exceeds Rs 40 lakh, credited quarterly.", "Jejuri_Boxes_Offer.docx", "footer")],
    com=commercial("Delivered Chakan plant", "60 days from invoice", 60, None, "15 days from date of quote", 10),
    questionnaire=qa(EM, STD_QA(150, 15, 1200, True, 4, True)), documents=cert("Jejuri Boxes Pvt Ltd", "QMS/V4/T07/20", "2028-06-30"),
    unresolved=["Validity is only 15 days from the date of quote, shorter than the rate contract period"])},
 "V5": {"extraction": extraction(
    rows("IMG_20261219_973492.jpg", priced(["14.47", "18.54", "43.12", "89.33", "113.65", "260.99", "299.54", "6.91"], lambda n, d, p: f"{n} | {d} | {p}"),
         loc="photo row Sr {ref}", legib="clear", tax="tax_inclusive"),
    identity=("Alandi Cartons Pvt Ltd", "27AABXC2376D1ZR", None, "Talegaon, Pune"), tax=("tax_inclusive", 18, "Prices per piece, inclusive of GST @18%."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 10),
    questionnaire=qa(EM, STD_QA(150, 7, 2600, False, 2, True)), documents=cert("Alandi Cartons Pvt Ltd", "QMS/V5/T07/22", "2028-06-30")),
   "second_reads": {1: 14.47, 2: 18.54, 3: 43.12, 4: 89.33, 5: 113.65, 6: 260.99, 7: 299.54, 8: 6.91}},
}
