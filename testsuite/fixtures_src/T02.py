from lib import *
# T02: per-100 (email, Excel), trade discount + cancelled GSTIN (PDF), USD CIF (Word), blurred angled photo.
EM = "email body"
D = [(1, "3 ply box 200x150x100 mm"), (2, "3 ply box 500x350x300 mm"), (3, "5 ply box 400x300x300 mm"), (4, "5 ply box 450x350x350 mm"),
     (5, "5 ply box 500x400x350 mm"), (6, "5 ply box 600x400x400 mm"), (7, "7 ply box 800x600x600 mm"), (8, "3 ply pad 600x400 mm")]
def priced(prices, verb, **kw):
    return [(n, n, d, p, verb(n, d, p), kw) for (n, d), p in zip(D, prices)]

FIX = {
 "V1": {"extraction": extraction(
    rows(EM, priced(["484.00", "2,528.00", "3,604.00", "4,719.00", "5,907.00", "6,741.00", "22,969.00", "591.00"], lambda n, d, p: f"{n}. {d} - {p}"), loc="line {ref}", per=100,
         reason="Same size and ply; prices are per 100 nos as stated under the list"),
    identity=("Indus Boxboard Pvt Ltd",), tax=("ex_tax", None, "Prices per 100 nos, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 10),
    questionnaire=qa(EM, STD_QA(220, 15, 1200, False, 1, True)), documents=cert("Indus Boxboard Pvt Ltd", "QMS/V1/T02/22", "2028-06-30"))},
 "V2": {"extraction": extraction(
    rows("Ganga_Paper_Products_Quote.xlsx", [(n, n + 6, d, p, p, {}) for (n, d), p in zip(D, ["463", "2395", "3514", "4653", "5559", "6578", "22182", "575"])], loc="Quotation!F{ref}", per=100),
    identity=("Ganga Paper Products Pvt Ltd",), tax=("ex_tax", None, "Prices per 100 nos, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 15),
    questionnaire=qa(EM, STD_QA(300, 12, 1800, True, 2, False)), documents=cert("Ganga Paper Products Pvt Ltd", "QMS/V2/T02/28", "2028-06-30"))},
 "V3": {"extraction": extraction(
    rows("Narmada_Packwell_Quotation.pdf", priced(["5.08", "27.35", "39.08", "51.12", "60.69", "70.75", "252.62", "6.24"], lambda n, d, p: f"{n} {d} {p}"), loc="page 1 table row 'Item {ref}'"),
    identity=("Narmada Packwell Pvt Ltd", "27AABWF6100Z1ZV", None, "Hinjewadi, Pune", "NARMADA PACKWELL PVT LTD"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    discounts=[("trade", 3, None, "none", None, "A trade discount of 3% applies on all invoices.", "Narmada_Packwell_Quotation.pdf", "page 1 terms")],
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 12),
    questionnaire=qa(EM, STD_QA(150, 15, 1800, False, 1, True)), documents=cert("Narmada Packwell Pvt Ltd", "QMS/V3/T02/24", "2028-06-30"))},
 "V4": {"extraction": extraction(
    rows("Saigon_Board_Offer.docx", [(n, n, d, p, p, {}) for (n, d), p in zip(D, ["USD 0.046", "USD 0.249", "USD 0.363", "USD 0.455", "USD 0.571", "USD 0.661", "USD 2.309", "USD 0.060"])],
         loc="para {line}", cur="USD", deliv="cif"),
    identity=("Saigon Board Co., Ltd.",), tax=("ex_tax", None, None),
    freight=(None, None, None, "CIF Nhava Sheva"),
    com=commercial("CIF Nhava Sheva", "30% advance, balance against B/L", None, 30, "Till 31-03-2028", 45, currency="USD"),
    questionnaire=qa(EM, STD_QA(220, 12, 1800, True, 1, True, q3="Registered with our national tax authority")),
    documents=cert("Saigon Board Co., Ltd.", "QMS/V4/T02/22", "2028-06-30"))},
 "V5": {"extraction": extraction(
    rows("IMG_20261214_249443.jpg", [
        (1, 1, D[0][1], "4.90", "1 | 3 ply box 200x150x100 mm | 4.90", {}),
        (2, 2, D[1][1], "24.17", "2 | 3 ply box 500x350x300 mm | 24.17", {}),
        (3, 3, D[2][1], "36.53", "3 | 5 ply box 400x300x300 mm | 36.53", {"legib": "unclear", "notes": "Rate cell is blurred; best reading 36.53, could be 38.53. The photo is angled: rates were matched to rows by following the grid."}),
        (4, 4, D[3][1], "47.99", "4 | 5 ply box 450x350x350 mm | 47.99", {}),
        (5, 5, D[4][1], "55.57", "5 | 5 ply box 500x400x350 mm | 55.57", {}),
        (6, 6, D[5][1], "65.58", "6 | 5 ply box 600x400x400 mm | 65.58", {}),
        (7, 7, D[6][1], "222.31", "7 | 7 ply box 800x600x600 mm | 222.31", {}),
        (8, 8, D[7][1], "5.84", "8 | 3 ply pad 600x400 mm | 5.84", {})], loc="photo row Sr {ref}", legib="clear"),
    identity=("Koyna Corrugated Pvt Ltd", "27AAFAS2271T1ZR", None, "Bhosari, Pune"), tax=("ex_tax", None, "Prices per piece, exclusive of GST."),
    freight=(True, None, None, "Delivered to your Chakan plant, freight included."),
    com=commercial("Delivered Chakan plant", "45 days", 45, None, "Till 31-03-2028", 15),
    questionnaire=qa(EM, STD_QA(300, 10, 1200, False, 1, False)), documents=cert("Koyna Corrugated Pvt Ltd", "QMS/V5/T02/24", "2028-06-30"),
    unresolved=["Sr 3 rate is blurred (36.53 or 38.53): confirm with the supplier"]),
   "second_reads": {1: 4.90, 2: 24.17, 3: None, 4: 47.99, 5: 55.57, 6: 65.58, 7: 222.31, 8: 5.84}},
}
