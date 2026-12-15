"""
Helpers for writing extraction fixtures by hand. A fixture is what the extraction model
would return after reading one quotation; here a person (or Claude, standing in for the
model) writes it after reading the rendered document. The expander turns this compact form
into the app's full extraction schema (lib/extract.ts EXTRACTION_SCHEMA).
"""

def item(line, ref, desc, price, verbatim, locator, doc, *, status="quoted", cur="INR", per=1, unit="piece", tax="ex_tax", deliv="delivered",
         legib="not_applicable", conf="high", reason=None, notes=None, amount=None):
    return {
        "vendor_ref": str(ref), "vendor_description": desc, "rfx_line_no": line,
        "match_reason": reason or ("Same size, ply and item type as the RFx line" if line else "No matching RFx line"),
        "match_confidence": conf, "status": status, "price_value": price if status == "quoted" else None,
        "currency": cur if status == "quoted" else None, "price_per_qty": per if status == "quoted" else None,
        "price_unit": unit if status == "quoted" else None, "tax_basis": tax, "delivery_basis": deliv,
        "verbatim": verbatim, "source": {"doc": doc, "locator": locator}, "legibility": legib, "notes": notes, "amount": amount,
    }

def rows(doc, spec, *, loc, **kw):
    """spec: list of (line, ref, desc, printed_price_text, verbatim) ; printed text '-' for regret etc."""
    out = []
    for r in spec:
        line, ref, desc, ptxt, verb = r[:5]
        extra = r[5] if len(r) > 5 else {}
        k = {**kw, **extra}
        if ptxt in ("Regret", "regret"):
            out.append(item(line, ref, desc, None, verb, loc.format(ref=ref, line=line), doc, status="regret", **{x: y for x, y in k.items() if x not in ("status",)}))
        elif ptxt.startswith("FREE"):
            out.append(item(line, ref, desc, None, verb, loc.format(ref=ref, line=line), doc, status="included_free", **{x: y for x, y in k.items() if x not in ("status",)}))
        else:
            val = float(ptxt.replace(",", "").replace("Rs.", "").replace("/-", "").replace("USD", "").replace("EUR", "").strip())
            out.append(item(line, ref, desc, val, verb, loc.format(ref=ref, line=line), doc, **k))
    return out

def commercial(incoterm=None, payment_terms=None, payment_days=None, advance_percent=None, validity=None, lead_time_days=None, moq=None, pvc=None, currency="INR"):
    return {"incoterm": incoterm, "payment_terms": payment_terms, "payment_days": payment_days, "advance_percent": advance_percent, "validity": validity,
            "lead_time_days": lead_time_days, "moq": moq, "price_variation_clause": pvc, "currency": currency}

def qa(doc, answers, loc="Q{n}"):
    """answers: list of (q_no, answer_text, yes_no or None, number or None)"""
    return [{"q_no": n, "answer": a, "value_yes_no": yn, "value_number": num, "verbatim": a, "source": {"doc": doc, "locator": loc.format(n=n)}} for n, a, yn, num in answers]

STD_QA = lambda q4, q5, q6, q7yes, q8, q10yes, q2=None, q3=None: [
    (1, "Yes, certificate attached", "yes", None),
    (2, q2 or "Yes, in-house lab for BCT, ECT and burst", "yes" if not q2 else None, None),
    (3, q3 or "Yes, registered and filing regularly", "yes", None),
    (4, f"{q4} tonnes per month", None, q4), (5, f"{q5} days", None, q5), (6, f"{q6} PPM", None, q6),
    (7, "Yes, second plant" if q7yes else "No, single plant", "yes" if q7yes else "no", None),
    (8, f"{q8} colours", None, q8), (9, "About 70% recycled fibre", None, 70),
    (10, "Yes, Udyam registered" if q10yes else "No", "yes" if q10yes else "no", None)]

def cert(holder, cert_no, valid_until, issued="2023-07-01"):
    return [{"doc": "ISO_9001_2015_Certificate.pdf", "type": "iso_certificate", "holder": holder, "cert_no": cert_no, "standard": "ISO 9001:2015", "issued_on": issued, "valid_until": valid_until, "issuer": "Test Certification Body (fictional)"}]

def extraction(items, *, identity, com, stated_total=None, tax=("ex_tax", None, None), freight=(True, None, None, None), discounts=(), questionnaire=(), documents=(), weights=(), prev=None, unresolved=()):
    return {
        "vendor_identity": {"name_on_document": identity[0], "gstin": identity[1] if len(identity) > 1 else None, "tax_id": identity[2] if len(identity) > 2 else None,
                            "address": identity[3] if len(identity) > 3 else None, "bank_account_name": identity[4] if len(identity) > 4 else None, "claims": list(identity[5]) if len(identity) > 5 else []},
        "items": items, "stated_total": {"value": stated_total[0], "verbatim": stated_total[1]} if stated_total else {"value": None, "verbatim": None},
        "previous_contract_reference": prev or {"present": False, "applies_to": "none", "lines": [], "verbatim": None},
        "discounts": [{"kind": d[0], "percent": d[1], "condition": d[2], "condition_type": d[3], "threshold_value": d[4], "verbatim": d[5], "source": {"doc": d[6], "locator": d[7]}} for d in discounts],
        "freight": {"included": freight[0], "rate_value": freight[1], "rate_unit": freight[2], "verbatim": freight[3]},
        "tax": {"basis": tax[0], "gst_percent": tax[1], "verbatim": tax[2]},
        "commercial": com, "questionnaire": list(questionnaire), "documents": list(documents),
        "weights": [{"rfx_line_no": w[0], "weight_kg": w[1], "verbatim": w[2]} for w in weights], "unresolved": list(unresolved),
    }
