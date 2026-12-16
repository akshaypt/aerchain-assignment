# Quote Desk: kill the quote spreadsheet

A prototype for the Aerchain Senior Product Builder take-home. A buyer drafts an RFQ with a co-pilot, suppliers reply in whatever shape they like, the system reads every reply into one comparable basis, and the buyer asks questions in plain language all the way to a recorded award.

## Links

- **Live app:** https://aerchain-quote-desk-akshaypts-projects.vercel.app (login: `aerchain` / `aerchain@001`)
- **Demo video (5 min):** https://drive.google.com/file/d/17kLSaKLtyhZmrkxSG5xCp9MnfNBSpJPN/view?usp=sharing
- **Slides (what I built, what I left out and why):** https://docs.google.com/presentation/d/1QP6SOOPmkqXLgcDVALpEp1AtXYheCaDBp3f2AIxa9aA/edit
- **Test suite:** [`testsuite/`](testsuite/) with the latest results in [`testsuite/report.md`](testsuite/report.md)
- **Sample files to try:** [`sample-data/`](sample-data/) (an RFQ, the demo quotations, the 50-quotation test set, and a standard RFQ with 4 replies)

How it was built: I designed the product and directed an AI coding agent (Claude Code) to write the code.

## Testing

50 sample quotations in 5 formats (email, Excel, PDF, Word, phone photo), each messy in a different way, with an answer key for every value. The suite runs the real pipeline around the model and checks reading, unit and currency conversion, confidence, supplier risk checks and the award engine. 205 typical reading mistakes are planted; 201 are caught. The 4 that slip through are two neighbouring prices swapped in an Excel quote where the boxes are close in size and price. The suite does not measure a live model's reading accuracy.

All companies, people, registrations and records in the demo are fictional. Registry, court and internal-history lookups are simulated and labelled as such in the UI.

## The demo world

Vardhan Appliances (Chakan plant, Pune) runs an annual rate contract for 30 corrugated packaging lines worth about ₹4 crore. Five vendors replied:

| Vendor | What they sent | What it tests |
|---|---|---|
| Deccan Corrufab | Excel in their own layout, own item codes, some lines per 100 pcs, rebate on a separate sheet | line matching, unit basis, award-dependent rebate |
| Zentrix Packaging | Polished PDF letterhead, 3.5% discount in a footnote, two lines regretted | hidden discounts, regrets vs gaps, and a vendor that looks best but is not genuine (GST cancelled, company 7 months old, "since 2001", bank account in another name) |
| Mekong Boardworks | Word letter, prices in USD prose, CIF port | FX, landed cost (duty, clearing), conditional discount with an ambiguous threshold, expired ISO certificate |
| Kesarwadi Carton | Phone photo of a printed rate card at an angle, sizes in inches, GST-inclusive, a handwritten correction, a blurred cell, 27 of 30 lines | vision reads, uncertainty, conversions |
| Indrayani Corrupack (incumbent) | One email: "₹42/kg for the 5-ply, 38 for the 3-ply, rest same as last year, freight extra." | per-kg to per-box conversion, references to last year's contract, freight estimates, missing questionnaire |

`dataset/gen` generates all of it (`truth.py`, `render.py`, `photo.py`). `dataset/out/answer_key.json` holds the true values; the app never reads it. `scripts/test-normalize.mts` scores the pipeline against it.

## How it works

```
supplier email + attachments
   │  parse (exceljs, mammoth, unpdf) + native PDF/image to the model
   ▼
AI extraction  ── raw facts only, each with verbatim text + document + locator
   │              (never converts units, currency, tax or discounts)
   ├─ grounding check: is the number really in the document text?
   ├─ second independent read for anything taken from a photo
   ▼
deterministic normalization (lib/normalize.ts)
   per-100 → per piece · per kg × weight (vendor-stated, else estimated from spec)
   · USD × rate · GST-inclusive ÷ 1.18 · unconditional discounts
   · CIF + duty + clearing · ex-works + freight (stated, else lane estimate)
   · "same as last year" → contract price history
   every step recorded; assumptions marked; confidence + reasons per cell
   ▼
checks: outliers vs other quotes, below board cost, questionnaire verified
against documents and registry, vendor trust (GSTIN checksum, PAN, registry,
litigation, bank-name mismatch, claims vs incorporation)
   ▼
review queue → AI-drafted clarification email → vendor reply → re-read → re-priced
   ▼
analyst agent (tools: SQL over the comparison, deterministic award scenarios,
price explanations, tables, charts, Excel export) → award memo
```

The model reads and plans; code does all arithmetic. The analyst cannot state a number that did not come from a tool call in the same conversation.

## Stack

- Next.js 16 (App Router) and React 19 on Vercel
- Supabase (Postgres and file storage)
- Gemini for reading documents and the analyst, behind one model layer; `LLM_PROVIDER=gemini|claude` switches it
- Plain TypeScript for every calculation (units, currency, GST, freight, scoring, award rules)
- Email is stubbed, as the brief allows: replies are added by upload or paste

## Run locally

```
npm install
npx tsx scripts/seed.mts --reset --with-cached   # seeds Supabase; cached = real AI extractions computed earlier
npm run dev
```

Env: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `LLM_PROVIDER`, `ANTHROPIC_API_KEY` and/or `GEMINI_API_KEY`.
