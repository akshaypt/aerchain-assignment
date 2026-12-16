# Sample data

Everything prepared to demo and test the app: an RFQ to upload, the five supplier replies behind the demo event, and the 50-quotation test suite. All companies, people and figures are fictional.

## 4_Standard_demo_RFQ

A plain, standard RFQ (PDF) and four supplier replies (Excel, email, photo, PDF) for the live demo. See its README.

## 1_RFQ

| File | Use |
|---|---|
| `Sample_RFQ_Corrugated_Packaging.xlsx` | Upload it in **New sourcing event** to see the assistant read an existing RFQ (30 items, terms, questionnaire). |
| `Demo_event_RFQ_summary.md` | The demo event's RFQ (VAL/RFQ/PKG/2026-031) in readable form: terms, 30 line items, questionnaire. |

## 2_Demo_event_quotations

The five replies to the demo event, one per format. Each folder has the supplier's email (`email.txt`) and its attachments.

| Folder | What makes it hard |
|---|---|
| `1_Deccan_Corrufab_Excel` | Own layout; terms on a second sheet; partitions priced per 100. |
| `2_Zentrix_Packaging_PDF` | Trade discount in a footnote; two lines declined; GST registration cancelled (registry check). |
| `3_Mekong_Boardworks_Word_in_USD` | CIF Nhava Sheva in US dollars; attached ISO certificate has expired. |
| `4_Kesarwadi_Carton_Phone_photo` | Angled photo of a rate card; one rate blurred, one corrected by hand. |
| `5_Indrayani_Corrupack_Email_only` | "₹42/kg for the 5-ply, 38 for the 3-ply, rest same as last year", no attachment. |
| `Clarification_replies/` | The suppliers' answers to the buyer's clarification questions. |

## 3_Test_suite_50_quotations

Ten test events (T01 to T10), each with five suppliers, one per format. Every quotation has a different real-world condition, so the same reader is tested on 50 different messes.

| Folder | Contents |
|---|---|
| `Email_only/`, `Excel/`, `PDF/`, `Word/`, `Phone_photo/` | 10 quotations each, named `T<event>_<condition>__<supplier>`, e.g. `PDF/T06_Scanned_no_text_layer__...`. |
| `RFQs/` | The RFQ each test event's suppliers answered (`T01_RFQ.md` ...). |
| `answer_keys/` | The true value of every price, term and planted problem, per test event. |
| `index.csv` | One row per quotation: test, format, condition, supplier, planted quirks and risks, folder and files. |

**Conditions by format**

| Email only | Excel | PDF | Word | Phone photo |
|---|---|---|---|---|
| Plain list | Simple sheet | Clean | Table | Angled |
| Pasted tab table | Letterhead and merged cells | Terms on page 2 | Merged header, USD | Angled, blurred cell |
| Hinglish shorthand | One sheet per ply | Borderless table | Two tables, per kg | Steep angle, hand fix |
| Forward with old prices | Transposed table | Landscape, many columns | Prices in prose | Dark and noisy |
| Prices in sentences | Last year vs offered | Proforma in USD | Table as a picture | Rotated 90 degrees |
| Pipe table | Numbers stored as text | Scanned, no text layer | Bullets, free pad | Motion blur |
| Revised in same mail | Hidden old column | COPY watermark | Terms in the footer | Glare |
| Noisy signature | Price per bundle | Prose plus table | Inch sizes | Handwritten list |
| Mixed Rs and INR symbols | Wrong grand total | Table pasted as picture | Current-contract letter | Photo of a screen |
| EUR with decimal comma | L B H columns | Broken text layer | Freight in remarks | Crumpled, low resolution |

Planted quirks (per-kg prices, trade discounts, declined lines, hand corrections and so on) and planted supplier risks (cancelled GST, expired certificates, mismatched bank accounts) are listed per quotation in `index.csv` and in the answer keys.

## Rebuilding

The folder is generated from the sources in the repository:

```bash
python3 scripts/build-sample-data.py
```
