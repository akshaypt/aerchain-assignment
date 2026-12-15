from lib import *
# T01: control event. All five quotes are clean apart from V5's partly met knockout (ECT outsourced).
EM = "email body"
D = [(1, "3 ply box 450x350x250 mm"), (2, "5 ply box 400x300x300 mm"), (3, "5 ply box 500x400x350 mm"), (4, "5 ply box 600x450x450 mm"),
     (5, "5 ply box 600x400x400 mm"), (6, "7 ply box 800x600x600 mm"), (7, "3 ply pad 600x400 mm"), (8, "3 ply mailer 300x220x80 mm")]
def priced(prices, verb):
    return [(n, n, d, p, verb(n, d, p)) for (n, d), p in zip(D, prices)]

FIX = {
 "V1": {"extraction": extraction(
    rows(EM, priced(["19.92", "34.85", "52.99", "72.41", "61.66", "217.84", "5.77", "10.53"], lambda n, d, p: f"{n}. {d} - {p}"), loc="line {ref}"),
    identity=("Sahyadri Corrupack Pvt Ltd",), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "60 days from invoice", 60, None, "Till 31-03-2028", 12),
    questionnaire=qa(EM, STD_QA(450, 12, 600, True, 2, True)), documents=cert("Sahyadri Corrupack Pvt Ltd", "QMS/V1/T01/26", "2028-06-30"))},
 "V2": {"extraction": extraction(
    rows("Godavari_Box_Works_Quote.xlsx", [(n, n, d, p, p) for (n, d), p in zip(D, ["21.2", "35.91", "55.56", "77.71", "66.24", "220.35", "5.97", "11.08"])], loc="Quotation!F{ref}"),
    identity=("Godavari Box Works Pvt Ltd",), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 7),
    questionnaire=qa(EM, STD_QA(300, 7, 1200, True, 4, False)), documents=cert("Godavari Box Works Pvt Ltd", "QMS/V2/T01/26", "2028-06-30"))},
 "V3": {"extraction": extraction(
    rows("Bhima_Packaging_Quotation.pdf", priced(["20.51", "34.47", "54.11", "75.30", "63.01", "211.76", "5.57", "10.70"], lambda n, d, p: f"{n} {d} {p}"), loc="page 1 table row 'Item {ref}'"),
    identity=("Bhima Packaging Pvt Ltd", "27AATWP4619E1ZY", None, "Talegaon, Pune", "BHIMA PACKAGING PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 15),
    questionnaire=qa(EM, STD_QA(150, 10, 2600, False, 2, False)), documents=cert("Bhima Packaging Pvt Ltd", "QMS/V3/T01/23", "2028-06-30"))},
 "V4": {"extraction": extraction(
    rows("Krishna_Cartons_Offer.docx", [(n, n, d, p, p, {}) for (n, d), p in zip(D, ["21.42", "34.77", "55.65", "77.70", "65.99", "222.10", "5.85", "10.90"])], loc="para {line}"),
    identity=("Krishna Cartons Pvt Ltd",), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 10),
    questionnaire=qa(EM, STD_QA(220, 15, 1200, True, 2, True)), documents=cert("Krishna Cartons Pvt Ltd", "QMS/V4/T01/23", "2028-06-30"))},
 "V5": {"extraction": extraction(
    rows("IMG_20261219_441192.jpg", priced(["22.33", "37.51", "59.38", "81.55", "67.59", "228.61", "6.20", "11.58"], lambda n, d, p: f"{n} | {d} | {p}"), loc="photo row Sr {ref}", legib="clear"),
    identity=("Pavana Corrugators Pvt Ltd", "27AAPDW9842Z1ZG", None, "Shirwal, Satara"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "60 days from invoice", 60, None, "Till 31-03-2028", 10),
    questionnaire=qa(EM, STD_QA(150, 15, 1200, False, 4, True, q2="We have BCT and burst testers; ECT is done at an outside lab")),
    documents=cert("Pavana Corrugators Pvt Ltd", "QMS/V5/T01/26", "2028-06-30"),
    unresolved=["Q2: ECT testing is outsourced, so the in-house lab requirement is only partly met"]),
   "second_reads": {1: 22.33, 2: 37.51, 3: 59.38, 4: 81.55, 5: 67.59, 6: 228.61, 7: 6.20, 8: 11.58}},
}
