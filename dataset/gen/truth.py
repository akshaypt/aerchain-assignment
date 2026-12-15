"""
Builds the fictional world for the demo:
  - world.json      : what the BUYER legitimately knows (RFx, vendor master, registry
                      lookups (simulated), price history, FX, freight lanes). Seeded into the app.
  - answer_key.json : the true values hidden inside the vendor files. NEVER loaded by the app.
                      Used only by the eval script to measure extraction accuracy.
All companies, people, registrations and records are fictional.
"""
import json, random, math, os

random.seed(42)
OUT = os.path.join(os.path.dirname(__file__), "..", "out")
os.makedirs(OUT, exist_ok=True)

TODAY = "2026-12-15"
USD_INR = 88.40

# ---------------------------------------------------------------- board builds
BOARD = {
    3: {"build": "150/120/150", "liners": [150, 150], "flutes": [120]},
    5: {"build": "180/120/150/120/180", "liners": [180, 150, 180], "flutes": [120, 120]},
    7: {"build": "200/140/180/140/180/140/200", "liners": [200, 180, 180, 200], "flutes": [140, 140, 140]},
}
TAKE_UP = 1.45  # flute take-up factor (B/C flute)


def board_gsm(ply):
    b = BOARD[ply]
    return round(sum(b["liners"]) + sum(f * TAKE_UP for f in b["flutes"]), 1)


def rsc_area(L, W, H):
    # Regular slotted carton blank: (2(L+W) + 40mm glue flap) x (H + W)
    return ((2 * (L + W) + 40) * (H + W)) / 1e6


# ---------------------------------------------------------------- RFx lines
raw = [
    # (type, ply, dims or blank/area, qty, extra)
    ("RSC", 3, (250, 200, 150), 60000), ("RSC", 3, (300, 200, 150), 80000),
    ("RSC", 3, (300, 250, 200), 60000), ("RSC", 3, (350, 250, 200), 50000),
    ("RSC", 3, (400, 300, 200), 40000), ("RSC", 3, (400, 300, 250), 40000),
    ("RSC", 3, (450, 350, 250), 30000), ("RSC", 3, (500, 350, 300), 25000),
    ("RSC", 3, (200, 150, 100), 100000), ("RSC", 3, (350, 350, 350), 20000),
    ("RSC", 5, (400, 300, 300), 40000), ("RSC", 5, (450, 350, 350), 35000),
    ("RSC", 5, (500, 400, 350), 30000), ("RSC", 5, (550, 400, 400), 25000),
    ("RSC", 5, (600, 400, 400), 25000), ("RSC", 5, (600, 450, 450), 20000),
    ("RSC", 5, (650, 450, 400), 15000), ("RSC", 5, (700, 500, 500), 12000),
    ("RSC", 5, (500, 500, 500), 15000), ("RSC", 5, (800, 600, 500), 8000),
    ("RSC", 7, (800, 600, 600), 6000), ("RSC", 7, (1000, 600, 600), 4000),
    ("RSC", 7, (1200, 800, 600), 3000),
    ("MAILER", 3, {"box": (300, 220, 80), "blank": (760, 560)}, 50000),
    ("MAILER", 3, {"box": (350, 250, 100), "blank": (900, 650)}, 40000),
    ("PARTITION", 5, {"cells": 12, "for_line": 13, "area_m2": 0.62}, 15000),
    ("PARTITION", 5, {"cells": 6, "for_line": 15, "area_m2": 0.48}, 12000),
    ("PAD", 3, {"sheet": (600, 400)}, 50000),
    ("PAD", 3, {"sheet": (500, 400)}, 40000),
    ("SLEEVE", 5, {"box": (800, 600, 500)}, 8000),
]

RATE_KG = {("RSC", 3): 41, ("RSC", 5): 45, ("RSC", 7): 47, ("MAILER", 3): 52,
           ("PARTITION", 5): 55, ("PAD", 3): 40, ("SLEEVE", 5): 46}
ADDER = {"RSC": 0.6, "MAILER": 0.6, "PARTITION": 1.0, "PAD": 0.2, "SLEEVE": 0.6}

lines = []
for i, (typ, ply, d, qty) in enumerate(raw, start=1):
    gsm = board_gsm(ply)
    spec = {"type": typ, "ply": ply, "board_build_gsm": BOARD[ply]["build"], "board_gsm": gsm,
            "bf": 18 if ply == 3 else 20, "print": "1-colour flexo" if typ in ("RSC", "MAILER", "SLEEVE") else "plain"}
    if typ == "RSC":
        L, W, H = d
        area = rsc_area(L, W, H)
        spec.update({"L_mm": L, "W_mm": W, "H_mm": H})
        desc = f"Corrugated box RSC {ply}-ply {L}x{W}x{H} mm"
    elif typ == "MAILER":
        L, W, H = d["box"]; bl, bw = d["blank"]
        area = bl * bw / 1e6
        spec.update({"L_mm": L, "W_mm": W, "H_mm": H, "blank_mm": [bl, bw], "flute": "E"})
        desc = f"Die-cut mailer box {ply}-ply E-flute {L}x{W}x{H} mm"
    elif typ == "PARTITION":
        area = d["area_m2"]
        spec.update({"cells": d["cells"], "for_line": d["for_line"], "board_area_m2": area})
        desc = f"Partition set {d['cells']}-cell {ply}-ply (for line {d['for_line']})"
    elif typ == "PAD":
        a, b = d["sheet"]
        area = a * b / 1e6
        spec.update({"sheet_mm": [a, b]})
        desc = f"Corrugated pad {ply}-ply {a}x{b} mm"
    elif typ == "SLEEVE":
        L, W, H = d["box"]
        area = ((2 * (L + W) + 40) * H) / 1e6
        spec.update({"L_mm": L, "W_mm": W, "H_mm": H})
        desc = f"Open sleeve {ply}-ply {L}x{W}x{H} mm"
    weight = round(area * gsm / 1000, 4)
    market = round(weight * RATE_KG[(typ, ply)] + ADDER[typ], 2)
    lines.append({"line_no": i, "code": f"PKG-{1000 + i}", "description": desc, "uom": "piece" if typ != "PARTITION" else "set",
                  "annual_qty": qty, "spec": spec, "_area_m2": round(area, 4), "_weight_kg": weight, "_market": market})

# scale quantities so annual spend at market ~ INR 4.0 crore
total = sum(l["annual_qty"] * l["_market"] for l in lines)
scale = 4.0e7 / total
for l in lines:
    l["annual_qty"] = int(round(l["annual_qty"] * scale / 500.0) * 500)
total = sum(l["annual_qty"] * l["_market"] for l in lines)

# ---------------------------------------------------------------- vendors
def gstin_checksum(g14):
    chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    s = 0
    for i, c in enumerate(g14):
        v = chars.index(c) * (1 if i % 2 == 0 else 2)
        s += v // 36 + v % 36
    return chars[(36 - s % 36) % 36]


def gstin(state, pan):
    g = f"{state}{pan}1Z"
    return g + gstin_checksum(g)


vendors = [
    {"key": "A", "name": "Deccan Corrufab Pvt Ltd", "short": "Deccan Corrufab", "city": "Bhosari, Pune", "state": "Maharashtra",
     "pan": "AAHCD4821K", "country": "IN", "contact": "Vikram Joshi", "email": "sales@deccancorrufab.example",
     "format": "Excel (own layout)"},
    {"key": "B", "name": "Zentrix Packaging Solutions Pvt Ltd", "short": "Zentrix Packaging", "city": "Wagholi, Pune", "state": "Maharashtra",
     "pan": "AAKCZ7730M", "country": "IN", "contact": "Rohit Malhotra", "email": "rohit@zentrixpack.example",
     "format": "PDF on letterhead"},
    {"key": "C", "name": "Mekong Boardworks Co., Ltd.", "short": "Mekong Boardworks", "city": "Binh Duong", "state": "Vietnam",
     "pan": None, "country": "VN", "contact": "Nguyen Thi Lan", "email": "export@mekongboard.example",
     "format": "Word doc (USD)"},
    {"key": "D", "name": "Kesarwadi Carton Works", "short": "Kesarwadi Carton", "city": "Chakan, Pune", "state": "Maharashtra",
     "pan": "BQRPK6614L", "country": "IN", "contact": "Santosh Kesarwadi", "email": "kesarwadicartons@gmail.example",
     "format": "Phone photo of rate card"},
    {"key": "E", "name": "Indrayani Corrupack Pvt Ltd", "short": "Indrayani Corrupack", "city": "Talegaon, Pune", "state": "Maharashtra",
     "pan": "AADCI2290F", "country": "IN", "contact": "Meera Deshpande", "email": "meera@indrayanicorrupack.example",
     "format": "One-line email"},
]
for v in vendors:
    v["gstin"] = gstin("27", v["pan"]) if v["pan"] else None
vendors[2]["tax_id"] = "VN 3702581946"

# ---------------------------------------------------------------- prices
def noise(p):
    return 1 + random.uniform(-p, p)

E_WEIGHT_FACTOR = 1.04   # Indrayani's actual box weights vs spec estimate
E_FREIGHT_ACTUAL = 2.80  # INR/kg, revealed in clarification reply
FREIGHT_DEFAULT = 3.00   # buyer's lane assumption, INR/kg Talegaon/Chakan corridor
GST = 0.18
DUTY = 0.11              # BCD 10% + SWS on BCD (assumption, editable)
CLEARING = 0.03          # clearing, port, inland haulage JNPT->Chakan (assumption)

prices = {}  # vendor -> line -> dict
for l in lines:
    n, m = l["line_no"], l["_market"]
    typ, ply = l["spec"]["type"], l["spec"]["ply"]
    # A: delivered, ex-GST; lines 24-29 quoted per 100
    a = round(m * noise(0.04), 2)
    per100 = n in (24, 25, 26, 27, 28, 29)
    prices.setdefault("A", {})[n] = {"status": "quoted", "unit_price_inr": a, "quoted_value": round(a * 100, 0) if per100 else a,
                                     "quoted_basis": "per 100" if per100 else "per piece", "currency": "INR"}
    # B: list price, 3.5% trade discount in footnote; regrets 22,23
    if n in (22, 23):
        prices.setdefault("B", {})[n] = {"status": "not_quoted"}
    else:
        bl = round(m * 0.91 * noise(0.02), 2)
        prices.setdefault("B", {})[n] = {"status": "quoted", "quoted_value": bl, "quoted_basis": "per piece", "currency": "INR",
                                         "unit_price_inr": round(bl * (1 - 0.035), 2)}
    # C: USD CIF Nhava Sheva
    usd = round(m * 0.80 * noise(0.05) / USD_INR, 3)
    landed = usd * USD_INR * (1 + DUTY + CLEARING)
    if l["annual_qty"] >= 50000:
        landed_cond = landed * 0.98
    else:
        landed_cond = landed
    prices.setdefault("C", {})[n] = {"status": "quoted", "quoted_value": usd, "quoted_basis": "per piece", "currency": "USD",
                                     "unit_price_inr": round(landed, 2), "unit_price_inr_if_volume_disc": round(landed_cond, 2)}
    # D: GST-inclusive rate card, 27 priced; 24,25 absent; 28 free with 5-ply
    if n in (24, 25):
        prices.setdefault("D", {})[n] = {"status": "not_quoted"}
    elif n == 28:
        prices.setdefault("D", {})[n] = {"status": "included", "note": "Pads FREE with 5-ply carton orders"}
    else:
        dx = round(m * 0.96 * noise(0.05), 2)
        printed = round(dx * (1 + GST) * 2) / 2  # rate card rounded to 50 paise
        prices.setdefault("D", {})[n] = {"status": "quoted", "quoted_value": printed, "quoted_basis": "per piece incl. GST",
                                         "currency": "INR", "unit_price_inr": round(printed / (1 + GST), 2)}
    # E: per-kg for 3-ply & 5-ply RSC, ex-works; rest = last year
    if typ == "RSC" and ply in (3, 5):
        rate = 38 if ply == 3 else 42
        est = l["_weight_kg"] * rate
        prices.setdefault("E", {})[n] = {"status": "quoted", "quoted_value": rate, "quoted_basis": "per kg", "currency": "INR",
                                         "unit_price_inr_ex_works_est": round(est, 2),
                                         "unit_price_inr": round(est + l["_weight_kg"] * FREIGHT_DEFAULT, 2),
                                         "after_clarification": round(l["_weight_kg"] * E_WEIGHT_FACTOR * (rate + E_FREIGHT_ACTUAL), 2)}
    else:
        prices.setdefault("E", {})[n] = {"status": "inferred_last_year"}

# handwritten correction on D line 7, blurry cell on D line 15
d7 = prices["D"][7]
d7["printed_struck"] = d7["quoted_value"]
d7["quoted_value"] = round(d7["quoted_value"] * 0.93 * 2) / 2
d7["unit_price_inr"] = round(d7["quoted_value"] / (1 + GST), 2)
d7["note"] = "handwritten correction overrides printed value"
prices["D"][15]["note"] = "cell is blurred in photo"

# last year's contract (Indrayani, FY 2025-26), delivered prices
history = []
for l in lines:
    ly = round(l["_market"] * 0.965 * noise(0.015), 2)
    history.append({"vendor_key": "E", "line_no": l["line_no"], "unit_price_inr": ly, "uom": l["uom"], "basis": "delivered, ex-GST",
                    "contract_ref": "VAL/PKG/RC-2025-014", "valid_from": "2025-04-01", "valid_to": "2026-03-31",
                    "annual_qty_awarded": int(l["annual_qty"] * 0.7 // 500 * 500)})
    if prices["E"][l["line_no"]]["status"] == "inferred_last_year":
        prices["E"][l["line_no"]]["unit_price_inr"] = ly
# Deccan was secondary supplier for a few lines last year
for n in (5, 6, 11, 12, 13):
    l = lines[n - 1]
    history.append({"vendor_key": "A", "line_no": n, "unit_price_inr": round(l["_market"] * 0.98, 2), "uom": l["uom"],
                    "basis": "delivered, ex-GST", "contract_ref": "VAL/PKG/RC-2025-019", "valid_from": "2025-04-01",
                    "valid_to": "2026-03-31", "annual_qty_awarded": int(l["annual_qty"] * 0.3 // 500 * 500)})

# ---------------------------------------------------------------- questionnaire
questionnaire = [
    {"q_no": 1, "text": "Do you hold a valid ISO 9001:2015 certificate? Attach a copy.", "type": "yes_no_doc", "knockout": True, "weight": 0},
    {"q_no": 2, "text": "Do you have an in-house lab for Box Compression (BCT), Edge Crush (ECT) and Burst Strength testing?", "type": "yes_no", "knockout": True, "weight": 0},
    {"q_no": 3, "text": "Are you registered for GST and filing returns regularly? (Overseas suppliers: equivalent tax registration)", "type": "yes_no", "knockout": True, "weight": 0},
    {"q_no": 4, "text": "Monthly converting capacity (tonnes/month)", "type": "number", "knockout": False, "weight": 15, "rule": ">=200 full marks, 100-199 half"},
    {"q_no": 5, "text": "Standard lead time from PO to delivery at Chakan (days)", "type": "number", "knockout": False, "weight": 20, "rule": "<=10 full, 11-15 half, >15 zero"},
    {"q_no": 6, "text": "Customer complaint / defect rate over last 12 months (PPM)", "type": "number", "knockout": False, "weight": 20, "rule": "<=1500 full, 1501-3000 half, >3000 zero"},
    {"q_no": 7, "text": "Do you have a backup plant or documented business continuity plan?", "type": "yes_no", "knockout": False, "weight": 15},
    {"q_no": 8, "text": "Maximum flexo printing colours", "type": "number", "knockout": False, "weight": 10, "rule": ">=2 full"},
    {"q_no": 9, "text": "Recycled fibre content (%) or FSC certification", "type": "text", "knockout": False, "weight": 10, "rule": "any disclosed = full"},
    {"q_no": 10, "text": "Are you registered as an MSME (Udyam)? Provide Udyam number.", "type": "yes_no", "knockout": False, "weight": 10, "rule": "disclosed either way = full"},
]
PASS_RULE = {"knockouts_must_be_verified_yes": True, "min_score": 60, "max_score": 100}

answers_truth = {
    "A": {1: "Yes (cert attached, valid to 2028-06-30)", 2: "Yes", 3: "Yes", 4: 900, 5: 10, 6: 1200, 7: "Yes", 8: 4, 9: "65% recycled", 10: "No (medium enterprise, above MSME threshold)"},
    "B": {1: "Yes (cert attached)", 2: "Yes", 3: "Yes", 4: 1500, 5: 7, 6: 300, 7: "Yes", 8: 4, 9: "FSC certified", 10: "No"},
    "C": {1: "Yes (cert attached, but EXPIRED 2026-03-31)", 2: "Yes", 3: "Yes (VN tax code)", 4: 3000, 5: 45, 6: 800, 7: "Yes", 8: 6, 9: "FSC Mix 70%", 10: "Not applicable (overseas)"},
    "D": {1: "Yes (cert attached, valid to 2027-09-14)", 2: "Yes (BCT + burst tester; ECT outsourced)", 3: "Yes", 4: 250, 5: 12, 6: 2500, 7: "No", 8: 2, 9: "about 80% recycled", 10: "Yes, UDYAM-MH-26-0178342"},
    "E": None,  # not submitted in original response; arrives in clarification reply
}
answers_truth_E_after = {1: "Yes (cert attached, valid to 2027-11-30)", 2: "Yes", 3: "Yes", 4: 600, 5: 7, 6: 900, 7: "Yes", 8: 3, 9: "70% recycled", 10: "No"}

certificates = {
    "A": {"holder": "Deccan Corrufab Pvt Ltd", "cert_no": "QMS/IN/21/44817", "issued": "2025-07-01", "valid_until": "2028-06-30", "body": "Bharat Quality Assurance Services (fictional)"},
    "B": {"holder": "Zentrix Packaging Solutions Pvt Ltd", "cert_no": "ZQ-9001-2024-0871", "issued": "2024-02-10", "valid_until": "2027-02-09", "body": "Global Cert Registrar Ltd (fictional)"},
    "C": {"holder": "Mekong Boardworks Co., Ltd.", "cert_no": "VN-QMS-2023-11902", "issued": "2023-04-01", "valid_until": "2026-03-31", "body": "Asia Pacific Certification JSC (fictional)"},
    "D": {"holder": "Kesarwadi Carton Works", "cert_no": "QMS/IN/24/90215", "issued": "2024-09-15", "valid_until": "2027-09-14", "body": "Bharat Quality Assurance Services (fictional)"},
    "E": {"holder": "Indrayani Corrupack Pvt Ltd", "cert_no": "QMS/IN/24/77310", "issued": "2024-12-01", "valid_until": "2027-11-30", "body": "Bharat Quality Assurance Services (fictional)"},
}

# ---------------------------------------------------------------- registry (SIMULATED)
registry = {
    "A": {
        "gst": {"gstin": vendors[0]["gstin"], "legal_name": "DECCAN CORRUFAB PRIVATE LIMITED", "status": "Active", "registered_on": "2017-07-01",
                "returns_filed_last_12m": 12, "state": "Maharashtra"},
        "mca": {"cin": "U21012PN2009PTC134412", "status": "Active", "incorporated_on": "2009-03-18", "paid_up_capital_inr": 25000000,
                "directors": ["Vikram Joshi", "Anita Joshi"], "director_disqualified": False},
        "udyam": None,
        "litigation": [{"case_no": "COMS/412/2025", "court": "Commercial Court, Pune", "parties": "Saffron Home Appliances Pvt Ltd vs Deccan Corrufab Pvt Ltd",
                        "nature": "Commercial suit: alleged delivery default and recovery of INR 18.6 lakh", "status": "Pending, next hearing 2027-01-21",
                        "matched_on": "CIN"}],
        "debarment": [],
    },
    "B": {
        "gst": {"gstin": vendors[1]["gstin"], "legal_name": "ZENTRIX PACKAGING SOLUTIONS PRIVATE LIMITED", "status": "Cancelled",
                "cancelled_on": "2026-10-09", "cancellation_reason": "Suo moto cancellation: returns not filed for continuous six months",
                "registered_on": "2026-05-22", "returns_filed_last_12m": 1, "state": "Maharashtra"},
        "mca": {"cin": "U22219PN2026PTC229871", "status": "Active", "incorporated_on": "2026-05-11", "paid_up_capital_inr": 100000,
                "directors": ["Rohit Malhotra", "Sameer Kale"], "director_disqualified": False},
        "udyam": None,
        "litigation": [],
        "debarment": [],
    },
    "C": {"gst": None, "mca": None, "udyam": None, "litigation": [], "debarment": [],
          "note": "Overseas entity: Indian registries not applicable. Verify via VN business registry, D&B report or trade references."},
    "D": {
        "gst": {"gstin": vendors[3]["gstin"], "legal_name": "SANTOSH RAMDAS KESARWADI", "trade_name": "KESARWADI CARTON WORKS", "status": "Active",
                "registered_on": "2019-08-12", "returns_filed_last_12m": 12, "state": "Maharashtra"},
        "mca": None,
        "udyam": {"udyam_no": "UDYAM-MH-26-0178342", "category": "Micro", "registered_on": "2021-02-03"},
        "litigation": [{"case_no": "CC/2214/2023", "court": "JMFC, Nashik", "parties": "Shree Traders vs Kesarwadi Box Udyog",
                        "nature": "Cheque dishonour (NI Act s.138)", "status": "Disposed 2024",
                        "matched_on": "name only (similar name, different city, no GSTIN/PAN match)"}],
        "debarment": [],
    },
    "E": {
        "gst": {"gstin": vendors[4]["gstin"], "legal_name": "INDRAYANI CORRUPACK PRIVATE LIMITED", "status": "Active", "registered_on": "2017-07-01",
                "returns_filed_last_12m": 12, "state": "Maharashtra"},
        "mca": {"cin": "U21015PN2012PTC145590", "status": "Active", "incorporated_on": "2012-06-04", "paid_up_capital_inr": 40000000,
                "directors": ["Meera Deshpande", "Arun Deshpande"], "director_disqualified": False},
        "udyam": None, "litigation": [], "debarment": [],
    },
}

internal_history = {
    "A": {"vendor_since": "2023-04-01", "pos_last_24m": 46, "otif_pct": 91.5, "quality_rejections_24m": 3, "open_disputes": 0, "spend_last_fy_inr": 5900000},
    "B": None,
    "C": None,
    "D": None,
    "E": {"vendor_since": "2020-09-01", "pos_last_24m": 188, "otif_pct": 96.2, "quality_rejections_24m": 2, "open_disputes": 0, "spend_last_fy_inr": 26800000},
}

vendor_master_bank = {  # what's on file / registered; B's quote shows a different account name
    "A": "Deccan Corrufab Pvt Ltd", "E": "Indrayani Corrupack Pvt Ltd"}

world = {
    "today": TODAY,
    "buyer": {"company": "Vardhan Appliances Ltd (fictional)", "plant": "Chakan Plant, Pune", "buyer": "Priya Kulkarni, Category Manager - Packaging",
              "approver": "Rajesh Menon, VP Procurement"},
    "rfx": {"ref": "VAL/RFQ/PKG/2026-031", "title": "Corrugated packaging annual rate contract FY 2027-28 (Chakan plant)",
            "category": "Corrugated packaging", "currency": "INR", "issued_on": "2026-12-01", "due_on": "2026-12-10",
            "terms": {"delivery": "Delivered to Chakan plant (DAP)", "price_basis": "Ex-GST, per piece / per set", "payment": "60 days from GRN",
                      "validity": "Rate contract 2027-04-01 to 2028-03-31", "quality": "BCT and burst test report with every lot"},
            "lines": [{k: v for k, v in l.items() if not k.startswith("_")} for l in lines],
            "questionnaire": questionnaire, "pass_rule": PASS_RULE},
    "vendors": [{k: v for k, v in vv.items() if k != "format"} for vv in vendors],
    "registry_simulated": registry,
    "internal_history": internal_history,
    "vendor_master_bank_account_name": vendor_master_bank,
    "price_history": history,
    "fx": [{"pair": "USD/INR", "rate": USD_INR, "as_of": "2026-12-12", "source": "Reference rate (simulated)"}],
    "assumptions": {"freight_inr_per_kg_default": FREIGHT_DEFAULT, "gst_rate": GST, "import_duty_rate": DUTY, "import_clearing_rate": CLEARING,
                    "kraft_board_floor_inr_per_kg": 33.0},
}

answer_key = {"prices": prices, "answers": answers_truth, "answers_E_after": answers_truth_E_after, "certificates": certificates,
              "market": {l["line_no"]: l["_market"] for l in lines}, "weights": {l["line_no"]: l["_weight_kg"] for l in lines},
              "constants": {"E_WEIGHT_FACTOR": E_WEIGHT_FACTOR, "E_FREIGHT_ACTUAL": E_FREIGHT_ACTUAL}}

json.dump(world, open(os.path.join(OUT, "world.json"), "w"), indent=2)
json.dump(answer_key, open(os.path.join(OUT, "answer_key.json"), "w"), indent=2)
json.dump({"vendors": vendors, "lines": lines, "certificates": certificates, "answers": answers_truth,
           "answers_E_after": answers_truth_E_after, "prices": prices},
          open(os.path.join(OUT, "_render_input.json"), "w"), indent=2)
print(f"lines={len(lines)} annual market spend INR {total/1e7:.2f} cr")
for l in lines:
    print(l["line_no"], l["description"], l["annual_qty"], l["_weight_kg"], l["_market"])
for v in vendors:
    print(v["key"], v["name"], v.get("gstin"))
