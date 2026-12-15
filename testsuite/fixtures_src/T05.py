from lib import *
# T05: "rest as per current contract" (email), USD CIF (Excel, PDF), GST-inclusive + partly met knockout (Word), missing line (photo).
EM = "email body"
D = [(1, "3 ply box 250x200x150 mm"), (2, "3 ply box 300x250x200 mm"), (3, "3 ply box 450x350x250 mm"), (4, "5 ply box 600x400x400 mm"),
     (5, "5 ply box 700x500x500 mm"), (6, "7 ply box 800x600x600 mm"), (7, "3 ply pad 600x400 mm"), (8, "3 ply pad 500x400 mm")]
def priced(prices, verb, **kw):
    return [(n, n, d, p, verb(n, d, p), kw) for (n, d), p in zip(D, prices)]
USD_COM = commercial("CIF Nhava Sheva", "30% advance, balance against B/L", None, 30, "Till 31-03-2028", 45, currency="USD")

FIX = {
 "V1": {"extraction": extraction(
    rows(EM, priced(["7.62", "11.26", "20.51", "63.79", "93.22", "216.69"], lambda n, d, p: f"{n}. {d} - {p}"), loc="line {ref}"),
    identity=("Lohagad Packaging Pvt Ltd",), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "60 days from invoice", 60, None, "Till 31-03-2028", 7),
    prev={"present": True, "applies_to": "remaining_lines", "lines": [], "verbatim": "Items not listed above: rates as per our current contract with you."},
    questionnaire=qa(EM, STD_QA(150, 7, 600, True, 2, False)), documents=cert("Lohagad Packaging Pvt Ltd", "QMS/V1/T05/25", "2028-06-30"),
    unresolved=["Lines 7 and 8 (pads) have no price: supplier refers to the current contract"])},
 "V2": {"extraction": extraction(
    rows("Mekhala_Packaging_Quote.xlsx", [(n, n + 6, d, p, p, {}) for (n, d), p in zip(D, ["0.074", "0.107", "0.202", "0.606", "0.9", "2.169", "0.056", "0.048"])],
         loc="Quotation!F{ref}", cur="USD", deliv="cif"),
    identity=("Mekhala Packaging Co., Ltd.",), tax=("ex_tax", None, None), freight=(None, None, None, "CIF Nhava Sheva"), com=USD_COM,
    questionnaire=qa(EM, STD_QA(150, 12, 1800, True, 1, True, q3="Registered with our national tax authority")),
    documents=cert("Mekhala Packaging Co., Ltd.", "QMS/V2/T05/27", "2028-06-30"))},
 "V3": {"extraction": extraction(
    rows("Saigon_Board_Quotation.pdf", priced(["USD 0.072", "USD 0.106", "USD 0.195", "USD 0.630", "USD 0.930", "USD 2.172", "USD 0.054", "USD 0.047"], lambda n, d, p: f"{n} {d} {p}"),
         loc="page 1 table row 'Item {ref}'", cur="USD", deliv="cif"),
    identity=("Saigon Board Co., Ltd.", None, "TAX-00022", "Binh Duong, Vietnam", "SAIGON BOARD CO., LTD."), tax=("ex_tax", None, None),
    freight=(None, None, None, "CIF Nhava Sheva"), com=USD_COM,
    questionnaire=qa(EM, STD_QA(450, 12, 1200, True, 1, True, q3="Registered with our national tax authority")),
    documents=cert("Saigon Board Co., Ltd.", "QMS/V3/T05/22", "2028-06-30"))},
 # V4: the price table is a screenshot pasted into the Word file; the parser now passes embedded pictures to the model.
 "V4": {"extraction": extraction(
    rows("Pratapgad_Packaging_Offer.docx (picture 1)", [(n, n, d, p, f"{n} | {d} | {p}", {}) for (n, d), p in zip(D, ["8.87", "14.04", "25.13", "79.17", "114.50", "266.42", "6.79", "6.16"])],
         loc="table picture row {ref}", tax="tax_inclusive", legib="clear"),
    identity=("Pratapgad Packaging Pvt Ltd", None, None, None, "PRATAPGAD PACKAGING PVT LTD"), tax=("tax_inclusive", 18, "Prices per piece, inclusive of GST @18%."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 21),
    questionnaire=qa(EM, STD_QA(150, 15, 600, True, 1, True, q2="We have BCT and burst testers; ECT is done at an outside lab")),
    documents=cert("Pratapgad Packaging Pvt Ltd", "QMS/V4/T05/27", "2028-06-30"),
    unresolved=["Q2: ECT testing is outsourced"]),
   "second_reads": {1: 8.87, 2: 14.04, 3: 25.13, 4: 79.17, 5: 114.50, 6: 266.42, 7: 6.79, 8: 6.16}},
 "V5": {"extraction": extraction(
    rows("IMG_20261211_862359.jpg", priced(["7.41", "11.37", "20.71", "63.80", "92.78", "222.98"], lambda n, d, p: f"{n} | {d} | {p}") +
         [(8, 7, D[7][1], "4.95", "7 | 3 ply pad 500x400 mm | 4.95", {"reason": "Supplier's Sr 7 is the 500x400 pad, RFx line 8"})],
         loc="photo row Sr {ref}", legib="clear"),
    identity=("Vasota Corrugated Pvt Ltd", "27AAASN6295T1ZK", None, "Chakan, Pune"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 12),
    questionnaire=qa(EM, STD_QA(450, 10, 2600, True, 1, False)), documents=cert("Vasota Corrugated Pvt Ltd", "QMS/V5/T05/24", "2028-06-30"),
    unresolved=["Line 7 (pad 600x400) is not quoted"]),
   "second_reads": {1: 7.41, 2: 11.37, 3: 20.71, 4: 63.80, 5: 92.78, 6: 222.98, 8: 4.95}},
}
