"""
Test suite generator: 10 test RFQs x 5 suppliers = 50 quotations, 10 per format
(email body only, Excel, PDF, Word, phone photo). Every quotation carries a known set of
"ugly edges" and an answer key, so each layer of the pipeline can be scored without an AI call.

Outputs (testsuite/out/<event>/):
  world.json        same shape as dataset/out/world.json (what the buyer legitimately knows)
  vendors/<key>/    email.json + attachments, exactly as a supplier would send them
  answer_key.json   NEVER read by the app: per supplier, the raw facts on the page and the
                    expected per-piece price under the app's published method
All companies, people and records are fictional.
"""
import json, os, random, math, shutil, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

random.seed(20261215)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT = os.path.join(ROOT, "out")
TOOLS = os.path.abspath(os.path.join(ROOT, "..", "dataset", "tools"))
KALAM = os.path.join(TOOLS, "node_modules/@fontsource/kalam/files/kalam-latin-400-normal.woff2")
FX = 88.40
A = {"freight_inr_per_kg_default": 3.0, "gst_rate": 0.18, "import_duty_rate": 0.11, "import_clearing_rate": 0.03, "kraft_board_floor_inr_per_kg": 33.0}
FORMATS = ["email", "xlsx", "pdf", "docx", "photo"]

BOARD = {3: ("150/120/150", [150, 150], [120]), 5: ("180/120/150/120/180", [180, 150, 180], [120, 120]), 7: ("200/140/180/140/180/140/200", [200, 180, 180, 200], [140, 140, 140])}
def board_gsm(ply):
    _, l, f = BOARD[ply]
    return round(sum(l) + sum(x * 1.45 for x in f), 1)

# ---------------------------------------------------------------- item pool
POOL = []
for ply, sizes in {3: [(250, 200, 150), (300, 200, 150), (300, 250, 200), (350, 250, 200), (400, 300, 200), (200, 150, 100), (450, 350, 250), (500, 350, 300)],
                   5: [(400, 300, 300), (450, 350, 350), (500, 400, 350), (600, 400, 400), (600, 450, 450), (700, 500, 500)],
                   7: [(800, 600, 600), (1000, 600, 600)]}.items():
    for L, W, H in sizes:
        POOL.append({"type": "RSC", "ply": ply, "L_mm": L, "W_mm": W, "H_mm": H})
POOL += [{"type": "PAD", "ply": 3, "sheet_mm": [600, 400]}, {"type": "PAD", "ply": 3, "sheet_mm": [500, 400]},
         {"type": "MAILER", "ply": 3, "L_mm": 300, "W_mm": 220, "H_mm": 80, "blank_mm": [760, 560]}]

def spec_of(p):
    s = dict(p)
    s["board_build_gsm"], s["board_gsm"] = BOARD[p["ply"]][0], board_gsm(p["ply"])
    s["bf"] = 18 if p["ply"] == 3 else 20
    s["print"] = "1-colour flexo"
    return s

def desc(s):
    if s["type"] == "RSC": return f'Corrugated box RSC {s["ply"]}-ply {s["L_mm"]}x{s["W_mm"]}x{s["H_mm"]} mm'
    if s["type"] == "PAD": return f'Corrugated pad {s["ply"]}-ply {s["sheet_mm"][0]}x{s["sheet_mm"][1]} mm'
    return f'Die-cut mailer box {s["ply"]}-ply {s["L_mm"]}x{s["W_mm"]}x{s["H_mm"]} mm'

def weight(s):  # mirrors lib/normalize.ts specWeight
    if s["type"] == "RSC": area = ((2 * (s["L_mm"] + s["W_mm"]) + 40) * (s["H_mm"] + s["W_mm"])) / 1e6
    elif "blank_mm" in s: area = s["blank_mm"][0] * s["blank_mm"][1] / 1e6
    else: area = s["sheet_mm"][0] * s["sheet_mm"][1] / 1e6
    return round(area * s["board_gsm"] / 1000, 4)

def inch(mm): return round(mm / 25.4)
def size_txt(s, inches=False):
    if "sheet_mm" in s: a, b = s["sheet_mm"]; return f"{inch(a)} x {inch(b)}" if inches else f"{a}x{b}"
    return f'{inch(s["L_mm"])} x {inch(s["W_mm"])} x {inch(s["H_mm"])}' if inches else f'{s["L_mm"]}x{s["W_mm"]}x{s["H_mm"]}'
def kind_txt(s): return {"RSC": f'{s["ply"]} ply box', "PAD": f'{s["ply"]} ply pad', "MAILER": f'{s["ply"]} ply mailer'}[s["type"]]

# ---------------------------------------------------------------- the 50 quotations: (event, format) -> edges
# Each format gets 10 different edge sets; each event mixes formats like a real RFQ.
EDGES = {
    "email": [["clean"], ["per_100"], ["per_kg"], ["gst_incl", "missing"], ["refer_previous"], ["inches", "own_codes"], ["rebate"], ["freight_no_rate"], ["slash_dash", "regret"], ["eur"]],
    "xlsx":  [["clean"], ["per_100"], ["terms_sheet", "trade_discount"], ["per_kg", "weights_given"], ["usd_cif"], ["gst_incl"], ["missing", "regret"], ["per_25"], ["totals_wrong"], ["freight_rate"]],
    "pdf":   [["clean"], ["trade_discount"], ["regret"], ["per_100"], ["usd_cif"], ["scanned"], ["alt_offer"], ["gst_incl", "rebate"], ["conditional_free"], ["inches", "lossy_text_layer"]],
    "docx":  [["clean"], ["usd_cif"], ["per_kg"], ["prose_prices"], ["gst_incl"], ["conditional_free"], ["rebate", "short_validity"], ["inches"], ["refer_previous"], ["freight_no_rate"]],
    "photo": [["clean"], ["blur"], ["hand_corrected"], ["per_100"], ["missing"], ["regret"], ["gst_incl"], ["per_kg"], ["blur", "hand_corrected"], ["conditional_free"]],
}
# supplier-level risks, spread across events (format index, event index) -> risk
RISK = {("pdf", 1): "gst_cancelled", ("email", 3): "expired_cert", ("xlsx", 5): "bank_mismatch", ("docx", 7): "expired_cert", ("photo", 8): "gst_cancelled",
        ("xlsx", 2): "no_questionnaire", ("docx", 4): "partial_knockout", ("docx", 9): "new_company_claim", ("pdf", 6): "bank_mismatch", ("photo", 0): "partial_knockout"}

NAMES = ["Sahyadri Corrupack", "Godavari Box Works", "Bhima Packaging", "Krishna Cartons", "Pavana Corrugators", "Indus Boxboard", "Ganga Paper Products", "Narmada Packwell",
         "Tapi Carton Industries", "Koyna Corrugated", "Mula Packaging", "Wainganga Boxes", "Penganga Cartons", "Varna Packaging", "Panchganga Corrugates", "Kaveri Boxes",
         "Shivneri Packaging", "Sinhagad Cartons", "Rajgad Corrugators", "Torna Box Co", "Lohagad Packaging", "Purandar Cartons", "Raigad Boxboard", "Pratapgad Packaging",
         "Vasota Corrugated", "Harihar Cartons", "Lingana Packaging", "Kalsubai Box Works", "Salher Cartons", "Mahuli Packaging", "Ajanta Corrugators", "Ellora Cartons",
         "Daulatabad Packaging", "Jejuri Boxes", "Alandi Cartons", "Dehu Packaging", "Saswad Corrugated", "Baramati Box Works", "Daund Cartons", "Indapur Packaging",
         "Shirur Corrugators", "Junnar Cartons", "Ambegaon Packaging", "Khed Box Works", "Maval Cartons", "Mulshi Packaging", "Velhe Corrugated", "Bhor Cartons", "Purna Packaging", "Wardha Boxboard"]
CITIES = ["Chakan, Pune", "Bhosari, Pune", "Talegaon, Pune", "Ranjangaon, Pune", "Shirwal, Satara", "Waluj, Aurangabad", "Ambad, Nashik", "Hinjewadi, Pune"]
FOREIGN = [("Saigon Board Co., Ltd.", "Binh Duong, Vietnam", "VN"), ("Mekhala Packaging Co., Ltd.", "Rayong, Thailand", "TH")]
EU = ("Rheinwerk Verpackung GmbH", "Duisburg, Germany", "DE")

PAN_CH = "ABCDEFGHJKLMNPRSTUVWXYZ"
def gstin_for(i):
    random.seed(1000 + i)
    pan = "AA" + "".join(random.choice(PAN_CH) for _ in range(3)) + f"{random.randint(1000, 9999)}" + random.choice(PAN_CH)
    body = f"27{pan}1Z"
    # mod-36 checksum, as validated by the app
    cs = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"; tot = 0
    for k, ch in enumerate(body):
        v = cs.index(ch) * (2 if k % 2 else 1); tot += v // 36 + v % 36
    return pan, body + cs[(36 - tot % 36) % 36]

QUESTIONS = json.load(open(os.path.join(ROOT, "..", "dataset", "out", "world.json")))["rfx"]["questionnaire"]

def r2(x): return round(x + 1e-9, 2)

def build_event(e):
    random.seed(500 + e)
    eid = f"T{e + 1:02d}"
    items = random.sample(POOL, 8)
    # keep at least one 5-ply box (for conditional-free conditions) and one pad (to be offered free)
    if not any(x["type"] == "RSC" and x["ply"] == 5 for x in items): items[0] = next(x for x in POOL if x["type"] == "RSC" and x["ply"] == 5)
    if not any(x["type"] == "PAD" for x in items): items[-1] = POOL[-3]
    items.sort(key=lambda x: (x["type"] != "RSC", x["ply"], x.get("L_mm", 0)))
    lines = []
    for n, p in enumerate(items, 1):
        s = spec_of(p)
        lines.append({"line_no": n, "code": f"TS{e + 1:02d}-{100 + n}", "description": desc(s), "uom": "piece", "annual_qty": random.choice([6000, 12000, 20000, 30000, 45000, 60000, 80000]), "spec": s})
    rfx = {"ref": f"VAL/RFQ/TEST/2026-{e + 1:03d}", "title": f"Test RFQ {e + 1:02d}: corrugated packaging", "category": "Corrugated packaging", "currency": "INR",
           "issued_on": "2026-12-01", "due_on": "2026-12-10", "terms": {"delivery": "Delivered to Chakan plant (DAP)", "price_basis": "Ex-GST, per piece", "payment": "60 days from GRN", "validity": "Rate contract 2027-04-01 to 2028-03-31", "qty_basis": "annual"},
           "lines": lines, "questionnaire": QUESTIONS, "pass_rule": {"knockouts_must_be_verified_yes": True, "min_score": 60, "max_score": 100}}
    vendors, key, files = [], {}, {}
    registry, internal, bank_master, history = {}, {}, {}, []
    for f_i, fmt in enumerate(FORMATS):
        idx = e * 5 + f_i
        edges = EDGES[fmt][e]
        risk = RISK.get((fmt, e))
        vk = f"V{f_i + 1}"
        if "eur" in edges: nm, city, ctry = EU
        elif "usd_cif" in edges: nm, city, ctry = FOREIGN[idx % 2]
        else: nm, city, ctry = NAMES[idx], CITIES[idx % len(CITIES)], "IN"
        short = nm.replace(", Ltd.", "").replace(" Co.", "").replace(" GmbH", "")
        pan, gstin = gstin_for(idx) if ctry == "IN" else (None, None)
        legal = f"{nm} Pvt Ltd" if ctry == "IN" else nm
        vendors.append({"key": vk, "name": legal, "short": short, "city": city, "state": "Maharashtra" if ctry == "IN" else city.split(", ")[-1], "pan": pan, "country": ctry,
                        "contact": f"Sales {short.split()[0]}", "email": f"sales@{short.split()[0].lower()}.example", "gstin": gstin, "tax_id": None if ctry == "IN" else f"TAX-{idx:05d}"})
        # registry (simulated)
        if ctry == "IN":
            registry[vk] = {"gst": {"gstin": gstin, "legal_name": legal.upper(), "status": "Cancelled" if risk == "gst_cancelled" else "Active", "registered_on": "2018-07-01",
                                    "returns_filed_last_12m": 4 if risk == "gst_cancelled" else 12, "state": "Maharashtra", **({"cancelled_on": "2026-10-20", "cancellation_reason": "Returns not filed for six months"} if risk == "gst_cancelled" else {})},
                            "mca": {"cin": f"U21012PN20{10 + idx % 15}PTC{100000 + idx}", "status": "Active", "incorporated_on": "2026-06-01" if risk == "new_company_claim" else f"20{10 + idx % 12}-04-01", "paid_up_capital_inr": 5000000, "directors": [f"Director {idx}"], "director_disqualified": False},
                            "udyam": None, "litigation": [], "debarment": []}
        internal[vk] = None
        bank_master[vk] = None
        # true per-piece price: board at Rs/kg by ply, conversion, supplier level
        level = random.uniform(0.94, 1.08)
        truth = {}
        for l in lines:
            s = l["spec"]; kg = weight(s)
            base = kg * {3: 44, 5: 46, 7: 48}[s["ply"]] + {3: 0.9, 5: 1.6, 7: 3.2}[s["ply"]] + (1.2 if s["type"] == "MAILER" else 0)
            truth[l["line_no"]] = r2(base * level * random.uniform(0.97, 1.03))
        key[vk] = {"vendor": legal, "short": short, "format": fmt, "edges": edges, "risk": risk, "lines": {}}
        files[vk] = (fmt, edges, risk, truth)
    # incumbent: V1 holds a current contract for most lines (vendor-agnostic baseline needs history)
    for l in lines:
        holder = "V1" if l["line_no"] % 3 else "V4"
        tp = files[holder][3][l["line_no"]]
        history.append({"vendor_key": holder, "line_no": l["line_no"], "line_code": l["code"], "unit_price_inr": r2(tp * random.uniform(0.95, 1.02)), "uom": "piece", "basis": "delivered, ex-GST",
                        "contract_ref": f"VAL/PKG/RC-2026-T{e + 1:02d}", "valid_from": "2026-04-01", "valid_to": "2027-03-31", "annual_qty_awarded": int(l["annual_qty"] * 0.9)})
    world = {"today": "2026-12-15", "buyer": {"company": "Vardhan Appliances Ltd (fictional)", "plant": "Chakan Plant, Pune", "buyer": "Priya Kulkarni, Category Manager - Packaging", "approver": "Rajesh Menon, VP Procurement"},
             "rfx": rfx, "vendors": vendors, "registry_simulated": registry, "internal_history": internal, "vendor_master_bank_account_name": bank_master,
             "price_history": history, "fx": [{"pair": "USD/INR", "rate": FX, "as_of": "2026-12-12", "source": "Reference rate (simulated)"}], "assumptions": A}
    return eid, world, key, files

# ---------------------------------------------------------------- quotation rendering
def plan_lines(lines, edges, truth, hist_vendor_lines):
    """Decide, per RFQ line, what the supplier puts on the page and what the pipeline should produce."""
    rows, exp = [], {}
    n = len(lines)
    missing = {lines[-2]["line_no"]} if "missing" in edges else set()
    regret = {lines[-1]["line_no"]} if "regret" in edges else set()
    pad = next((l["line_no"] for l in lines if l["spec"]["type"] == "PAD"), None)
    free = {pad} if "conditional_free" in edges and pad else set()
    prev = set(hist_vendor_lines[-2:]) if "refer_previous" in edges and hist_vendor_lines else set()
    alt = {next((l["line_no"] for l in lines if l["spec"]["type"] == "RSC" and l["spec"]["ply"] == 3), lines[0]["line_no"])} if "alt_offer" in edges else set()
    blur = {lines[2]["line_no"]} if "blur" in edges else set()
    hand = {lines[4]["line_no"]} if "hand_corrected" in edges else set()
    for l in lines:
        ln = l["line_no"]; s = l["spec"]; t = truth[ln]; kg = weight(s)
        e = {"status": "quoted", "per_qty": 1, "unit": "piece", "currency": "INR", "tax": "ex_tax", "expected_inr": t, "expected_conf": "high", "flags": []}
        if ln in missing: exp[ln] = {"status": "not_mentioned"}; continue
        if ln in regret: rows.append({"ln": ln, "status": "regret"}); exp[ln] = {"status": "regret"}; continue
        if ln in free: rows.append({"ln": ln, "status": "free"}); exp[ln] = {"status": "included_free", "expected_conf": "low"}; continue
        if ln in prev: exp[ln] = {"status": "inferred", "expected_conf": "medium"}; continue
        q = t  # what is printed, per unit stated
        if "trade_discount" in edges: q = r2(t / 0.97); e["flags"].append("unconditional 3% trade discount")
        if "freight_no_rate" in edges: q = r2(q - 3.0 * kg); e["expected_inr"] = r2(q + 3.0 * kg); e["expected_conf"] = "medium"
        if "freight_rate" in edges: q = r2(q - 2.5 * kg); e["expected_inr"] = r2(q + 2.5 * kg)
        if "per_kg" in edges:
            q = round(q / kg, 1); e["unit"] = "kg"
            e["expected_inr"] = r2(q * kg); e["expected_conf"] = "high" if "weights_given" in edges else "medium"
            if "freight_no_rate" in edges: e["expected_inr"] = r2(q * kg + 3.0 * kg)
        if "gst_incl" in edges: q = r2(q * 1.18); e["tax"] = "tax_inclusive"; e["expected_inr"] = r2(q / 1.18) if e["unit"] != "kg" else e["expected_inr"]
        if "usd_cif" in edges:
            q = round(t / (FX * 1.14), 3); e["currency"] = "USD"; e["expected_inr"] = r2(q * FX * 1.14); e["expected_conf"] = "medium"
        if "eur" in edges:
            q = round(t / 96.0, 3); e["currency"] = "EUR"; e["expected_inr"] = None; e["expected_conf"] = "low"
        if "per_100" in edges: q = round(q * 100); e["per_qty"] = 100; e["expected_inr"] = r2(q / 100 / (1.18 if e["tax"] == "tax_inclusive" else 1))
        if "per_25" in edges: q = r2(q * 25); e["per_qty"] = 25; e["expected_inr"] = r2(q / 25)
        if "trade_discount" in edges and e["unit"] == "piece" and e["currency"] == "INR": e["expected_inr"] = r2(q * 0.97 / e["per_qty"])
        if ln in alt: e["alt_offer"] = f'{s["ply"] + 2}-ply offered instead of {s["ply"]}-ply'; e["expected_conf"] = "low"
        if ln in blur: e["blur"] = True; e["expected_conf"] = "low"
        if ln in hand:
            e["hand"] = r2(q * 1.06); e["expected_conf"] = "medium"  # printed value struck out; the handwritten (revised) value applies
        e["quoted"] = q
        rows.append({"ln": ln, "status": "quoted", "q": q, "e": e})
        exp[ln] = e
    return rows, exp

def money(x, cur="INR"):
    if cur == "INR": return f"{x:,.2f}"
    return f"{x:.3f}"

def render_vendor(eid, world, vk, fmt, edges, risk, truth, jobs):
    v = next(x for x in world["vendors"] if x["key"] == vk)
    lines = world["rfx"]["lines"]
    vdir = os.path.join(OUT, eid, "vendors", vk); os.makedirs(vdir, exist_ok=True)
    hist_lines = [h["line_no"] for h in world["price_history"] if h["vendor_key"] == vk]
    rows, exp = plan_lines(lines, edges, truth, hist_lines)
    L = {l["line_no"]: l for l in lines}
    inches = "inches" in edges
    own = "own_codes" in edges
    if own: random.shuffle(rows)
    cur = "USD" if "usd_cif" in edges else "EUR" if "eur" in edges else "INR"
    unit_word = "per kg" if "per_kg" in edges else "per 100 nos" if "per_100" in edges else "per bundle of 25" if "per_25" in edges else "per piece"
    tax_word = "inclusive of GST @18%" if "gst_incl" in edges else "exclusive of GST"
    if "usd_cif" in edges: deliv = "CIF Nhava Sheva"
    elif "eur" in edges: deliv = "CIF Nhava Sheva"
    elif "freight_no_rate" in edges: deliv = "Ex-works, freight extra at actuals"
    elif "freight_rate" in edges: deliv = "Ex-works; freight Rs 2.50 per kg extra"
    else: deliv = "Delivered to your Chakan plant, freight included"
    pay = random.choice(["30 days", "45 days", "60 days from invoice"]) if cur == "INR" else "30% advance, balance against B/L"
    lead = random.choice([7, 10, 12, 15, 21]) if cur == "INR" else 45
    validity = "15 days from date of quote" if "short_validity" in edges else "Till 31-03-2028"
    terms = [f"Prices {unit_word}, {tax_word}." if cur == "INR" else f"Prices in {cur} per piece, {deliv}.", f"Delivery basis: {deliv}.", f"Payment: {pay}.", f"Lead time: {lead} days from PO.", f"Validity: {validity}."]
    discounts = []
    if "trade_discount" in edges: terms.append("A trade discount of 3% applies on all invoices."); discounts.append({"kind": "trade", "percent": 3, "condition_type": "none"})
    if "rebate" in edges: terms.append("Volume rebate 2% if total annual business exceeds Rs 40 lakh, credited quarterly."); discounts.append({"kind": "volume", "percent": 2, "condition_type": "award_value_threshold", "threshold_value": 4000000})
    if "refer_previous" in edges: terms.append("Items not listed above: rates as per our current contract with you.")
    if "conditional_free" in edges: terms.append("* Pads supplied FREE with 5-ply box orders.")
    if "regret" in edges: terms.append("We regret the item(s) marked Regret: outside our machine range.")
    if risk == "new_company_claim": terms = terms + ["Serving Indian industry since 1998."]
    bank = f"Bank: {('ACME TRADING CO.' if risk == 'bank_mismatch' else v['name'].upper())}  A/c 5020007{1000 + len(v['short'])}"
    weights = {}
    if "weights_given" in edges: weights = {r["ln"]: weight(L[r["ln"]]["spec"]) for r in rows if r["status"] == "quoted"}

    def item_name(ln):
        s = L[ln]["spec"]; sz = size_txt(s, inches)
        return f"{kind_txt(s)} {sz}{' in' if inches else ' mm'}"
    def ref(ln, i):
        return f"{['CB', 'BX', 'KC', 'PK'][ln % 4]}-{700 + ln * 13}" if own else str(i)
    def rate_txt(r, html=False):
        if r["status"] == "regret": return "Regret"
        if r["status"] == "free": return "FREE*"
        e = r["e"]; q = r["q"]
        t = f"{cur} {money(q, cur)}" if cur != "INR" else (f"Rs.{q:,.0f}/-" if "slash_dash" in edges and q == int(q) else f"Rs.{money(q)}/-" if "slash_dash" in edges else money(q))
        if html and e.get("blur"): t = f'<span class="blur">{t}</span>'
        if html and e.get("hand"): t = f'<span class="hw">{money(e["hand"])}</span>&nbsp;<span class="struck">{money(e["struck"])}</span>'
        return t
    # hand-corrected: the handwritten value is what applies
    for r in rows:
        if r["status"] == "quoted" and r["e"].get("hand"):
            r["e"]["struck"] = r["q"]; r["q"] = r["e"]["hand"]; r["e"]["quoted"] = r["q"]
            r["e"]["expected_inr"] = r2(r["q"] / (1.18 if r["e"]["tax"] == "tax_inclusive" else 1) / r["e"]["per_qty"]) if r["e"]["unit"] == "piece" else r["e"]["expected_inr"]
    # questionnaire answers
    qa = qa_answers(risk, cur != "INR", fmt)
    total_wrong = "totals_wrong" in edges
    sender = v["contact"]
    subj = f"Quotation - {world['rfx']['ref']} - {v['short']}"
    import styles
    style = styles.STYLES[fmt][int(eid[1:]) - 1]
    def rate(r, html=False, _i=[0]):
        t = rate_txt(r, html)
        if r["status"] != "quoted" or (html and (r["e"].get("blur") or r["e"].get("hand"))): return t
        q = r["q"]
        if style == "eu_decimal": return f"EUR {q:.3f}".replace(".", ",")
        if style == "mixed_symbols":
            _i[0] += 1
            return [f"Rs.{money(q)}/-", f"₹{money(q)}", f"INR {money(q)}", f"Rs {q:g}", f"{money(q)}/- per pc"][_i[0] % 5]
        return t
    ctx = {"fmt": fmt, "style": style, "v": v, "ref_no": world["rfx"]["ref"], "rows": rows, "L": L, "item": item_name, "refc": ref, "rate": rate, "terms": terms,
           "qa": qa, "bank": bank, "cur": cur, "edges": edges, "inches": inches, "weights": weights, "vdir": vdir, "jobs": jobs, "kalam": KALAM, "sender": sender,
           "kind": kind_txt, "size": lambda sp: size_txt(sp, inches)}
    body_lines, atts = styles.render(ctx)
    # certificate (a simple PDF), expired when the risk says so
    cert_html = os.path.join(vdir, "_cert.html")
    exp_date = "2026-03-31" if risk == "expired_cert" else "2028-06-30"
    open(cert_html, "w").write(f"<html><body style='font-family:Inter;font-feature-settings:\"calt\" 0;padding:40px'><h1>CERTIFICATE</h1><p>This is to certify that the Quality Management System of</p><h2>{v['name']}</h2><p>{v['city']}</p><p>conforms to ISO 9001:2015</p><p>Certificate No: QMS/{vk}/{eid}/{len(v['name'])}</p><p>Issued: 2023-07-01 &nbsp; Valid until: {exp_date}</p><p>Issued by: Test Certification Body (fictional)</p></body></html>")
    jobs.append({"html": cert_html, "out": os.path.join(vdir, "ISO_9001_2015_Certificate.pdf"), "kind": "pdf"})
    atts.append("ISO_9001_2015_Certificate.pdf")
    email = {"from": f"{v['contact']} <{v['email']}>", "to": "priya.kulkarni@vardhan.example", "subject": subj, "date": "2026-12-09T11:00:00+05:30", "body": "\n".join(body_lines), "attachments": atts}
    json.dump(email, open(os.path.join(vdir, "email.json"), "w"), indent=1)
    return {"style": style, "lines": exp, "commercial": {"payment": pay, "lead_time_days": lead, "currency": cur, "delivery": deliv, "validity": validity}, "discounts": discounts,
            "weights_given": bool(weights), "questionnaire": dict(qa), "cert_valid_until": exp_date}

def qa_answers(risk, foreign, fmt):
    if risk == "no_questionnaire": return []
    q2 = "We have BCT and burst testers; ECT is done at an outside lab" if risk == "partial_knockout" else "Yes, in-house lab for BCT, ECT and burst"
    q3 = "Yes, registered and filing regularly" if not foreign else "Registered with our national tax authority"
    return [(1, "Yes, certificate attached"), (2, q2), (3, q3), (4, f"{random.choice([150, 220, 300, 450])} tonnes per month"), (5, f"{random.choice([7, 10, 12, 15])} days"),
            (6, f"{random.choice([600, 1200, 1800, 2600])} PPM"), (7, random.choice(["Yes, second plant", "No, single plant"])), (8, f"{random.choice([1, 2, 4])} colours"), (9, "About 70% recycled fibre"), (10, random.choice(["Yes, Udyam registered", "No"]))]

def main():
    if os.path.exists(OUT): shutil.rmtree(OUT)
    os.makedirs(OUT)
    jobs = []
    manifest = []
    for e in range(10):
        eid, world, key, files = build_event(e)
        os.makedirs(os.path.join(OUT, eid), exist_ok=True)
        for vk, (fmt, edges, risk, truth) in files.items():
            k = render_vendor(eid, world, vk, fmt, edges, risk, truth, jobs)
            key[vk].update(k)
            manifest.append({"event": eid, "vendor": vk, "format": fmt, "style": k["style"], "edges": edges, "risk": risk})
        json.dump(world, open(os.path.join(OUT, eid, "world.json"), "w"), indent=1)
        json.dump(key, open(os.path.join(OUT, eid, "answer_key.json"), "w"), indent=1)
    json.dump(jobs, open(os.path.join(OUT, "_render_jobs.json"), "w"), indent=1)
    json.dump(manifest, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)
    print(len(manifest), "quotations,", len(jobs), "render jobs")

if __name__ == "__main__":
    main()
