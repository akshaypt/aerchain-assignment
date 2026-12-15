# Quotation test suite (no AI calls)

50 supplier quotations across 10 test RFQs, 10 per format (email body, Excel, PDF, Word, phone photo).
Every quotation has its own real-world condition (forwarded thread with old prices, hidden column, scanned PDF,
table pasted as a picture, terms in a Word footer, dark/rotated/glare/screen/crumpled photos, handwritten list...)
on top of a pricing edge (per 100, per kg, bundles of 25, USD/EUR, GST-inclusive, freight extra, regrets,
free-with-conditions, "same as current contract", inch sizes, alternative spec, wrong totals) and supplier risks
(cancelled GSTIN, expired certificate, bank-name mismatch, partly met knockout, no questionnaire, new company claims).

- `gen/build.py`, `gen/styles.py`, `gen/render.cjs`, `gen/post.py`: generator (deterministic). `out/<event>/answer_key.json` holds the truth.
- `fixtures_src/Txx.py` -> `fixtures/`: the extraction a model returns for each quotation, written by reading the rendered
  documents exactly as the model receives them (`npx tsx testsuite/show.mts T03 V2`). Expand with `python3 testsuite/fixtures_src/expand.py`.
- `run.mts`: runs the real pipeline around the model and scores each layer against the answer key:
  1. does every price reach the model (text layer or visual)?
  2. reading (fixture vs the raw facts on the page)
  3. normalization and confidence (per-piece INR, ex-GST, delivered) and supplier risk checks
  4. misreadings: typical model mistakes are injected; each must be flagged, never shown as a clean price
  5. award engine invariants and analyst tools per RFQ

Regenerate documents:
    python3 testsuite/gen/build.py && node testsuite/gen/render.cjs testsuite/out/_render_jobs.json && python3 testsuite/gen/post.py testsuite/out/_render_jobs.json
Run:
    npx tsx testsuite/run.mts            # all events -> testsuite/report.md
    npx tsx testsuite/run.mts T06 T09    # some events

What it does not measure: the reading accuracy of a live model. That needs a paid run of the extraction prompt on these files.
