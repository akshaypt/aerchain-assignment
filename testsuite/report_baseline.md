# Test suite report

10 events, 5 formats. No AI calls.

| Format | parse | reading | normalized | confidence | risk_caught | no_false_risk | grounding_false_alarm | doc_inconsistency_flagged |
|---|---|---|---|---|---|---|---|---|
| email | 76/76 | 80/80 | 72/80 | 78/78 | 1/1 | 9/9 | 0/8 | - |
| xlsx | 78/78 | 80/80 | 80/80 | 78/78 | 2/2 | 8/8 | - | 0/1 |
| pdf | 63/78 | 80/80 | 80/80 | 79/79 | 2/2 | 8/8 | 0/15 | - |
| docx | 69/77 | 72/80 | 72/80 | 64/80 | 3/3 | 7/7 | - | - |
| photo | 77/77 | 80/80 | 80/80 | 78/78 | 2/2 | 8/8 | - | - |

## Award engine and analyst checks

- awards only to awardable suppliers: 10/10
- no low-confidence price wins by default: 10/10
- total equals the sum of line values: 10/10
- shares add up to 100%: 10/10
- every line awarded or explained: 10/10
- default option is recordable: 10/10
- 60% cap respected or explained: 10/10
- like-for-like totals available: 10/10
- scenario awards queryable: 10/10

## Failures (87)

- T05 V4 (docx) [parse] line 1: printed price 8.87 not found in the docx text layer of Pratapgad_Packaging_Offer.docx
- T05 V4 (docx) [parse] line 2: printed price 14.04 not found in the docx text layer of Pratapgad_Packaging_Offer.docx
- T05 V4 (docx) [parse] line 3: printed price 25.13 not found in the docx text layer of Pratapgad_Packaging_Offer.docx
- T05 V4 (docx) [parse] line 4: printed price 79.17 not found in the docx text layer of Pratapgad_Packaging_Offer.docx
- T05 V4 (docx) [parse] line 5: printed price 114.5 not found in the docx text layer of Pratapgad_Packaging_Offer.docx
- T05 V4 (docx) [parse] line 6: printed price 266.42 not found in the docx text layer of Pratapgad_Packaging_Offer.docx
- T05 V4 (docx) [parse] line 7: printed price 6.79 not found in the docx text layer of Pratapgad_Packaging_Offer.docx
- T05 V4 (docx) [parse] line 8: printed price 6.16 not found in the docx text layer of Pratapgad_Packaging_Offer.docx
- T05 V4 (docx) [reading] line 1: expected INR 8.87 per 1 piece, read nothing
- T05 V4 (docx) [reading] line 2: expected INR 14.04 per 1 piece, read nothing
- T05 V4 (docx) [reading] line 3: expected INR 25.13 per 1 piece, read nothing
- T05 V4 (docx) [reading] line 4: expected INR 79.17 per 1 piece, read nothing
- T05 V4 (docx) [reading] line 5: expected INR 114.5 per 1 piece, read nothing
- T05 V4 (docx) [reading] line 6: expected INR 266.42 per 1 piece, read nothing
- T05 V4 (docx) [reading] line 7: expected INR 6.79 per 1 piece, read nothing
- T05 V4 (docx) [reading] line 8: expected INR 6.16 per 1 piece, read nothing
- T05 V4 (docx) [normalize] line 1: status not_quoted, expected quoted
- T05 V4 (docx) [confidence] line 1: confidence low, expected high
- T05 V4 (docx) [normalize] line 2: status not_quoted, expected quoted
- T05 V4 (docx) [confidence] line 2: confidence low, expected high
- T05 V4 (docx) [normalize] line 3: status not_quoted, expected quoted
- T05 V4 (docx) [confidence] line 3: confidence low, expected high
- T05 V4 (docx) [normalize] line 4: status not_quoted, expected quoted
- T05 V4 (docx) [confidence] line 4: confidence low, expected high
- T05 V4 (docx) [normalize] line 5: status not_quoted, expected quoted
- T05 V4 (docx) [confidence] line 5: confidence low, expected high
- T05 V4 (docx) [normalize] line 6: status not_quoted, expected quoted
- T05 V4 (docx) [confidence] line 6: confidence low, expected high
- T05 V4 (docx) [normalize] line 7: status not_quoted, expected quoted
- T05 V4 (docx) [confidence] line 7: confidence low, expected high
- T05 V4 (docx) [normalize] line 8: status not_quoted, expected quoted
- T05 V4 (docx) [confidence] line 8: confidence low, expected high
- T06 V3 (pdf) [parse] line 1: printed price 4.73 not found in the pdf text layer of Kalsubai_Box_Works_Quotation.pdf
- T06 V3 (pdf) [parse] line 2: printed price 15.73 not found in the pdf text layer of Kalsubai_Box_Works_Quotation.pdf
- T06 V3 (pdf) [parse] line 3: printed price 23.64 not found in the pdf text layer of Kalsubai_Box_Works_Quotation.pdf
- T06 V3 (pdf) [parse] line 4: printed price 34.94 not found in the pdf text layer of Kalsubai_Box_Works_Quotation.pdf
- T06 V3 (pdf) [parse] line 5: printed price 46.28 not found in the pdf text layer of Kalsubai_Box_Works_Quotation.pdf
- T06 V3 (pdf) [parse] line 6: printed price 64.12 not found in the pdf text layer of Kalsubai_Box_Works_Quotation.pdf
- T06 V3 (pdf) [parse] line 7: printed price 4.93 not found in the pdf text layer of Kalsubai_Box_Works_Quotation.pdf
- T06 V3 (pdf) [parse] line 8: printed price 10.78 not found in the pdf text layer of Kalsubai_Box_Works_Quotation.pdf
- T06 V3 (pdf) [grounding] line 1: grounding says price NOT found in Kalsubai_Box_Works_Quotation.pdf although it is printed there
- T06 V3 (pdf) [grounding] line 2: grounding says price NOT found in Kalsubai_Box_Works_Quotation.pdf although it is printed there
- T06 V3 (pdf) [grounding] line 3: grounding says price NOT found in Kalsubai_Box_Works_Quotation.pdf although it is printed there
- T06 V3 (pdf) [grounding] line 4: grounding says price NOT found in Kalsubai_Box_Works_Quotation.pdf although it is printed there
- T06 V3 (pdf) [grounding] line 5: grounding says price NOT found in Kalsubai_Box_Works_Quotation.pdf although it is printed there
- T06 V3 (pdf) [grounding] line 6: grounding says price NOT found in Kalsubai_Box_Works_Quotation.pdf although it is printed there
- T06 V3 (pdf) [grounding] line 7: grounding says price NOT found in Kalsubai_Box_Works_Quotation.pdf although it is printed there
- T06 V3 (pdf) [grounding] line 8: grounding says price NOT found in Kalsubai_Box_Works_Quotation.pdf although it is printed there
- T07 V4 (docx) [confidence] line 1: confidence medium, expected high (GST basis not stated; assumed exclusive; Price and quoted text found in source)
- T07 V4 (docx) [confidence] line 2: confidence medium, expected high (GST basis not stated; assumed exclusive; Price and quoted text found in source)
- T07 V4 (docx) [confidence] line 3: confidence medium, expected high (GST basis not stated; assumed exclusive; Price and quoted text found in source)
- T07 V4 (docx) [confidence] line 4: confidence medium, expected high (GST basis not stated; assumed exclusive; Price and quoted text found in source)
- T07 V4 (docx) [confidence] line 5: confidence medium, expected high (GST basis not stated; assumed exclusive; Price and quoted text found in source)
- T07 V4 (docx) [confidence] line 6: confidence medium, expected high (GST basis not stated; assumed exclusive; Price and quoted text found in source)
- T07 V4 (docx) [confidence] line 7: confidence medium, expected high (GST basis not stated; assumed exclusive; Price and quoted text found in source)
- T07 V4 (docx) [confidence] line 8: confidence medium, expected high (GST basis not stated; assumed exclusive; Price and quoted text found in source)
- T09 V3 (pdf) [parse] line 1: printed price 5.06 not found in the pdf text layer of Ambegaon_Packaging_Quotation.pdf
- T09 V3 (pdf) [parse] line 2: printed price 12.71 not found in the pdf text layer of Ambegaon_Packaging_Quotation.pdf
- T09 V3 (pdf) [parse] line 3: printed price 9.17 not found in the pdf text layer of Ambegaon_Packaging_Quotation.pdf
- T09 V3 (pdf) [parse] line 4: printed price 16.91 not found in the pdf text layer of Ambegaon_Packaging_Quotation.pdf
- T09 V3 (pdf) [parse] line 5: printed price 58.47 not found in the pdf text layer of Ambegaon_Packaging_Quotation.pdf
- T09 V3 (pdf) [parse] line 6: printed price 104.94 not found in the pdf text layer of Ambegaon_Packaging_Quotation.pdf
- T09 V3 (pdf) [parse] line 7: printed price 279.13 not found in the pdf text layer of Ambegaon_Packaging_Quotation.pdf
- T09 V3 (pdf) [grounding] line 1: grounding says price NOT found in Ambegaon_Packaging_Quotation.pdf although it is printed there
- T09 V3 (pdf) [grounding] line 2: grounding says price NOT found in Ambegaon_Packaging_Quotation.pdf although it is printed there
- T09 V3 (pdf) [grounding] line 3: grounding says price NOT found in Ambegaon_Packaging_Quotation.pdf although it is printed there
- T09 V3 (pdf) [grounding] line 4: grounding says price NOT found in Ambegaon_Packaging_Quotation.pdf although it is printed there
- T09 V3 (pdf) [grounding] line 5: grounding says price NOT found in Ambegaon_Packaging_Quotation.pdf although it is printed there
- T09 V3 (pdf) [grounding] line 6: grounding says price NOT found in Ambegaon_Packaging_Quotation.pdf although it is printed there
- T09 V3 (pdf) [grounding] line 7: grounding says price NOT found in Ambegaon_Packaging_Quotation.pdf although it is printed there
- T09 V2 (xlsx) [issues]: grand total that does not match the line amounts is not raised as an issue
- T10 V1 (email) [grounding] line 1: grounding says price NOT found in email body although it is printed there
- T10 V1 (email) [grounding] line 2: grounding says price NOT found in email body although it is printed there
- T10 V1 (email) [grounding] line 3: grounding says price NOT found in email body although it is printed there
- T10 V1 (email) [grounding] line 4: grounding says price NOT found in email body although it is printed there
- T10 V1 (email) [grounding] line 5: grounding says price NOT found in email body although it is printed there
- T10 V1 (email) [grounding] line 6: grounding says price NOT found in email body although it is printed there
- T10 V1 (email) [grounding] line 7: grounding says price NOT found in email body although it is printed there
- T10 V1 (email) [grounding] line 8: grounding says price NOT found in email body although it is printed there
- T10 V1 (email) [normalize] line 1: expected no comparable price (unsupported currency), got 0.06
- T10 V1 (email) [normalize] line 2: expected no comparable price (unsupported currency), got 0.11
- T10 V1 (email) [normalize] line 3: expected no comparable price (unsupported currency), got 0.2
- T10 V1 (email) [normalize] line 4: expected no comparable price (unsupported currency), got 0.26
- T10 V1 (email) [normalize] line 5: expected no comparable price (unsupported currency), got 0.6
- T10 V1 (email) [normalize] line 6: expected no comparable price (unsupported currency), got 1.22
- T10 V1 (email) [normalize] line 7: expected no comparable price (unsupported currency), got 3.19
- T10 V1 (email) [normalize] line 8: expected no comparable price (unsupported currency), got 0.07
