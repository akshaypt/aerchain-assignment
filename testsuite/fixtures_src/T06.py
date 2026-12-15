from lib import *
# T06: inches + own codes in a pipe table (email), GST-inclusive with numbers stored as text and a bank-name mismatch (Excel),
# scanned PDF without a text layer, conditional free pad in a bullet list (Word), regret on a motion-blurred photo.
EM = "email body"
D = [(1, "3 ply box 200x150x100 mm"), (2, "3 ply box 400x300x200 mm"), (3, "3 ply box 500x350x300 mm"), (4, "5 ply box 400x300x300 mm"),
     (5, "5 ply box 450x350x350 mm"), (6, "5 ply box 600x400x400 mm"), (7, "3 ply pad 500x400 mm"), (8, "3 ply mailer 300x220x80 mm")]
def priced(prices, verb, **kw):
    return [(n, n, d, p, verb(n, d, p), kw) for (n, d), p in zip(D, prices)]
INCH = "Inch sizes rounded to whole inches match this line's mm size, ply and type"

FIX = {
 "V1": {"extraction": extraction(
    rows(EM, [(2, "KC-726", "3 ply box 16 x 12 x 8 in", "16.82", "| KC-726 | 3 ply box 16 x 12 x 8 in | 16.82 |"),
              (8, "CB-804", "3 ply mailer 12 x 9 x 3 in", "11.90", "| CB-804 | 3 ply mailer 12 x 9 x 3 in | 11.90 |"),
              (5, "BX-765", "5 ply box 18 x 14 x 14 in", "49.89", "| BX-765 | 5 ply box 18 x 14 x 14 in | 49.89 |"),
              (7, "PK-791", "3 ply pad 20 x 16 in", "5.51", "| PK-791 | 3 ply pad 20 x 16 in | 5.51 |"),
              (3, "PK-739", "3 ply box 20 x 14 x 12 in", "26.64", "| PK-739 | 3 ply box 20 x 14 x 12 in | 26.64 |"),
              (6, "KC-778", "5 ply box 24 x 16 x 16 in", "71.86", "| KC-778 | 5 ply box 24 x 16 x 16 in | 71.86 |"),
              (1, "BX-713", "3 ply box 8 x 6 x 4 in", "5.15", "| BX-713 | 3 ply box 8 x 6 x 4 in | 5.15 |"),
              (4, "CB-752", "5 ply box 16 x 12 x 12 in", "38.25", "| CB-752 | 5 ply box 16 x 12 x 12 in | 38.25 |")], loc="table row {ref}", reason=INCH),
    identity=("Harihar Cartons Pvt Ltd", None, None, None, "HARIHAR CARTONS PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 10),
    questionnaire=qa(EM, STD_QA(150, 10, 1800, False, 1, True)), documents=cert("Harihar Cartons Pvt Ltd", "QMS/V1/T06/23", "2028-06-30"))},
 "V2": {"extraction": extraction(
    rows("Lingana_Packaging_Quote.xlsx", [(n, n + 6, d, p, f"₹ {p}", {}) for (n, d), p in zip(D, ["5.51", "18.25", "28.60", "40.71", "54.21", "76.23", "5.71", "12.74"])],
         loc="Quotation!F{ref}", tax="tax_inclusive"),
    identity=("Lingana Packaging Pvt Ltd", None, None, None, "ACME TRADING CO."), tax=("tax_inclusive", 18, "Prices per piece, inclusive of GST @18%."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "30 days", 30, None, "Till 31-03-2028", 21),
    questionnaire=qa(EM, STD_QA(300, 7, 1800, False, 1, True)), documents=cert("Lingana Packaging Pvt Ltd", "QMS/V2/T06/25", "2028-06-30"),
    unresolved=["Bank account name 'ACME TRADING CO.' differs from the quoting company"])},
 "V3": {"extraction": extraction(
    rows("Kalsubai_Box_Works_Quotation.pdf", priced(["4.73", "15.73", "23.64", "34.94", "46.28", "64.12", "4.93", "10.78"], lambda n, d, p: f"{n} {d} {p}"),
         loc="page 1 table row 'Item {ref}' (scanned image)"),
    identity=("Kalsubai Box Works Pvt Ltd", "27AAADC9862S1ZP", None, "Ranjangaon, Pune", "KALSUBAI BOX WORKS PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "30 days", 30, None, "Till 31-03-2028", 10),
    questionnaire=qa(EM, STD_QA(300, 7, 600, True, 1, True)), documents=cert("Kalsubai Box Works Pvt Ltd", "QMS/V3/T06/26", "2028-06-30")),
   "second_reads": {1: 4.73, 2: 15.73, 3: 23.64, 4: 34.94, 5: 46.28, 6: 64.12, 7: 4.93, 8: 10.78}},
 "V4": {"extraction": extraction(
    rows("Salher_Cartons_Offer.docx", priced(["4.80", "16.34", "23.92", "35.06", "47.94", "66.96"], lambda n, d, p: f"{d}: {p}") +
         [(7, 7, D[6][1], "FREE*", "3 ply pad 500x400 mm: FREE*", {"notes": "* Pads supplied FREE with 5-ply box orders."}),
          (8, 8, D[7][1], "11.28", "3 ply mailer 300x220x80 mm: 11.28", {})], loc="para {line}"),
    identity=("Salher Cartons Pvt Ltd", None, None, None, "SALHER CARTONS PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "30 days", 30, None, "Till 31-03-2028", 12),
    questionnaire=qa(EM, STD_QA(220, 12, 1200, True, 4, False)), documents=cert("Salher Cartons Pvt Ltd", "QMS/V4/T06/22", "2028-06-30"),
    unresolved=["Pad (line 7) is free only with 5-ply box orders: ask for a standalone price"])},
 "V5": {"extraction": extraction(
    rows("IMG_20261210_435394.jpg", priced(["4.99", "16.98", "26.03", "38.15", "48.28", "68.44", "5.41"], lambda n, d, p: f"{n} | {d} | {p}") +
         [(8, 8, D[7][1], "Regret", "8 | 3 ply mailer 300x220x80 mm | Regret")], loc="photo row Sr {ref}", legib="clear"),
    identity=("Mahuli Packaging Pvt Ltd", "27AAWKZ9600F1Z8", None, "Waluj, Aurangabad"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "30 days", 30, None, "Till 31-03-2028", 7),
    questionnaire=qa(EM, STD_QA(450, 7, 1800, False, 1, False)), documents=cert("Mahuli Packaging Pvt Ltd", "QMS/V5/T06/24", "2028-06-30")),
   "second_reads": {1: 4.99, 2: 16.98, 3: 26.03, 4: 38.15, 5: 48.28, 6: 68.44, 7: 5.41}},
}
