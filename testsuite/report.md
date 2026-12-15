# Test suite report

10 events, 6 formats. No AI calls.

| Format | parse | reading | normalized | confidence | risk_caught | no_false_risk | grounding_false_alarm | doc_inconsistency_flagged |
|---|---|---|---|---|---|---|---|---|
| email | 76/76 | 80/80 | 80/80 | 78/78 | 1/1 | 9/9 | - | - |
| xlsx | 78/78 | 80/80 | 80/80 | 78/78 | 2/2 | 8/8 | - | 1/1 |
| pdf | 78/78 | 80/80 | 80/80 | 79/79 | 2/2 | 8/8 | - | - |
| docx | 77/77 | 80/80 | 80/80 | 80/80 | 3/3 | 7/7 | - | - |
| photo | 77/77 | 80/80 | 80/80 | 78/78 | 2/2 | 8/8 | - | - |

## Misreadings caught (an extraction mistake must never look like a clean price)

- digits transposed: 50/50
- rows misaligned (two prices swapped): 96/100
- decimal point dropped: 46/46
- per-100 read as per piece: 5/5
- USD read as INR: 4/4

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

## Failures (4)

- T04 V2 (xlsx) [misread not caught] line 1: rows misaligned (two prices swapped): shown as 3.93 (high) with no warning
- T04 V2 (xlsx) [misread not caught] line 2: rows misaligned (two prices swapped): shown as 12.84 (high) with no warning
- T07 V2 (xlsx) [misread not caught] line 1: rows misaligned (two prices swapped): shown as 16.39 (high) with no warning
- T07 V2 (xlsx) [misread not caught] line 2: rows misaligned (two prices swapped): shown as 13.13 (high) with no warning
