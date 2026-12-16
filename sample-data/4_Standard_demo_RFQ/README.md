# Standard demo: RFQ and supplier responses

## 1_RFQ
`RFQ_VAL-RFQ-PKG-2026-041_Corrugated_boxes.pdf`: upload this in **New sourcing event**. It states every term, 8 line items, and a questionnaire (Q1 and Q2 mandatory, Q3 to Q6 for information only), so Publish should be enabled straight after upload.

When publishing, invite: Deccan Corrufab, Indrayani Corrupack, Kesarwadi Carton Works, Zentrix Packaging.

## 2_Supplier_responses
For each supplier: **Responses > Add response**, choose the supplier, paste `email.txt` into Email text, attach the file in the folder (if any).

| Folder | Format | What should happen |
|---|---|---|
| 1_Deccan_Corrufab_Excel | Excel attachment | Clean. Qualifies. |
| 2_Indrayani_Corrupack_Email | Email text only (no attachment) | Clean. Qualifies. |
| 3_Kesarwadi_Carton_Photo | Phone photo | Asks for 30-day payment instead of 60 and answers No to Q2, so it fails the mandatory question. |
| 4_Zentrix_Packaging_PDF | PDF | Cheapest, but says GST is registered while the GST registry shows it cancelled, so it is blocked. |

Expected award: split between Deccan and Indrayani (each is cheapest on some lines).
