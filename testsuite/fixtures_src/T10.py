from lib import *
# T10: EUR prices with decimal commas from a newly incorporated company (email), L/B/H columns with a stated freight rate (Excel),
# inch sizes in a PDF whose text layer drops characters, "freight extra" only in a remarks column and terms (Word),
# crumpled low-resolution photo with a conditional free pad.
EM = "email body"
D = [(1, "3 ply box 200x150x100 mm"), (2, "3 ply box 300x200x150 mm"), (3, "3 ply box 400x300x200 mm"), (4, "3 ply box 450x350x250 mm"),
     (5, "5 ply box 450x350x350 mm"), (6, "5 ply box 700x500x500 mm"), (7, "7 ply box 1000x600x600 mm"), (8, "3 ply pad 600x400 mm")]
def priced(prices, verb, **kw):
    return [(n, n, d, p, verb(n, d, p), kw) for (n, d), p in zip(D, prices)]
INCH = "Inch sizes rounded to whole inches match this line's mm size, ply and type"

FIX = {
 "V1": {"extraction": extraction(
    rows(EM, [(n, n, d, p.replace(",", "."), f"{n}. {d}: EUR {p}") for (n, d), p in zip(D, ["0,051", "0,093", "0,177", "0,232", "0,523", "1,066", "2,794", "0,064"])],
         loc="line {ref}", cur="EUR", deliv="cif", reason="Same size and ply; prices in EUR with decimal commas"),
    identity=("Rheinwerk Verpackung GmbH", None, None, None, "RHEINWERK VERPACKUNG GMBH"), tax=("ex_tax", None, None),
    freight=(None, None, None, "CIF Nhava Sheva"),
    com=commercial("CIF Nhava Sheva", "30% advance, balance against B/L", None, 30, "Till 31-03-2028", 45, currency="EUR"),
    questionnaire=qa(EM, STD_QA(150, 12, 600, False, 1, True, q3="Registered with our national tax authority")),
    documents=cert("Rheinwerk Verpackung GmbH", "QMS/V1/T10/25", "2028-06-30"),
    unresolved=["Prices are in EUR, which the RFQ does not allow (INR requested); no EUR exchange rate is set"])},
 "V2": {"extraction": extraction(
    rows("Velhe_Corrugated_Quote.xlsx", [(n, n, d, p, p, {}) for (n, d), p in zip(D, ["4.41", "8.17", "15.24", "20.52", "44.44", "89.91", "236.49", "5.49"])],
         loc="Quotation!G{ref}", deliv="ex_works", reason="L, B, H and ply columns match this line"),
    identity=("Velhe Corrugated Pvt Ltd", None, None, None, "VELHE CORRUGATED PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(False, 2.5, "per_kg", "Delivery basis: Ex-works; freight Rs 2.50 per kg extra."),
    com=commercial("Ex-works", "60 days from invoice", 60, None, "Till 31-03-2028", 12),
    questionnaire=qa(EM, STD_QA(300, 12, 2600, False, 4, True)), documents=cert("Velhe Corrugated Pvt Ltd", "QMS/V2/T10/23", "2028-06-30"))},
 "V3": {"extraction": extraction(
    rows("Bhor_Cartons_Quotation.pdf", [(1, 1, "3 ply box 8 x 6 x 4 in", "4.65", "1 3 ply box 8 x 6 x 4 in 4.65"), (2, 2, "3 ply box 12 x 8 x 6 in", "8.48", "2 3 ply box 12 x 8 x 6 in 8.48"),
              (3, 3, "3 ply box 16 x 12 x 8 in", "15.53", "3 3 ply box 16 x 12 x 8 in 15.53"), (4, 4, "3 ply box 18 x 14 x 10 in", "20.85", "4 3 ply box 18 x 14 x 10 in 20.85"),
              (5, 5, "5 ply box 18 x 14 x 14 in", "45.68", "5 5 ply box 18 x 14 x 14 in 45.68"), (6, 6, "5 ply box 28 x 20 x 20 in", "99.85", "6 5 ply box 28 x 20 x 20 in 99.85"),
              (7, 7, "7 ply box 39 x 24 x 24 in", "260.57", "7 7 ply box 39 x 24 x 24 in 260.57"), (8, 8, "3 ply pad 24 x 16 in", "5.84", "8 3 ply pad 24 x 16 in 5.84")],
         loc="page 1 table row 'Item {ref}'", reason=INCH),
    identity=("Bhor Cartons Pvt Ltd", "27AACJN5247R1ZE", None, "Hinjewadi, Pune", "BHOR CARTONS PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "30 days", 30, None, "Till 31-03-2028", 7),
    questionnaire=qa(EM, STD_QA(220, 12, 2600, False, 4, False)), documents=cert("Bhor Cartons Pvt Ltd", "QMS/V3/T10/20", "2028-06-30"))},
 "V4": {"extraction": extraction(
    rows("Purna_Packaging_Offer.docx", [(n, n, d, p, p, {}) for (n, d), p in zip(D, ["4.59", "8.19", "14.99", "20.58", "44.29", "91.82", "245.08", "5.81"])],
         loc="para {line}", deliv="ex_works", notes="Remarks: Ex-works, freight extra"),
    identity=("Purna Packaging Pvt Ltd", None, None, None, "PURNA PACKAGING PVT LTD", ["Serving Indian industry since 1998"]), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(False, None, None, "Delivery basis: Ex-works, freight extra at actuals."),
    com=commercial("Ex-works", "60 days from invoice", 60, None, "Till 31-03-2028", 7),
    questionnaire=qa(EM, STD_QA(300, 10, 1800, True, 1, False)), documents=cert("Purna Packaging Pvt Ltd", "QMS/V4/T10/23", "2028-06-30"),
    unresolved=["Freight extra at actuals with no rate"])},
 "V5": {"extraction": extraction(
    rows("IMG_20261218_987655.jpg", priced(["4.59", "8.29", "15.57", "20.29", "44.54", "97.81", "246.03"], lambda n, d, p: f"{n} | {d} | {p}") +
         [(8, 8, D[7][1], "FREE*", "8 | 3 ply pad 600x400 mm | FREE*", {"notes": "* Pads supplied FREE with 5-ply box orders."})],
         loc="photo row Sr {ref}", legib="clear"),
    identity=("Wardha Boxboard Pvt Ltd", "27AAYYV8408B1ZM", None, "Bhosari, Pune"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "30 days", 30, None, "Till 31-03-2028", 12),
    questionnaire=qa(EM, STD_QA(150, 12, 600, True, 4, True)), documents=cert("Wardha Boxboard Pvt Ltd", "QMS/V5/T10/23", "2028-06-30")),
   "second_reads": {1: 4.59, 2: 8.29, 3: 15.57, 4: 20.29, 5: 44.54, 6: 97.81, 7: 246.03}},
}
