# Quote Desk: kill the quote spreadsheet

A prototype for the Aerchain product take-home. A buyer drafts an RFx with a co-pilot, vendors reply in whatever shape they like, the system reads every response into one comparable basis, and the buyer interrogates the result in plain language, all the way to a signed award memo.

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
vendor email + attachments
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

Next.js 16 (App Router) on Vercel, Supabase (Postgres + storage), Claude via the Anthropic SDK for the demo (Opus 5.5 extraction, Sonnet 5.5 analyst), Gemini free tier via its OpenAI-compatible endpoint during development. `LLM_PROVIDER=claude|gemini` switches.

## Run locally

```
npm install
npx tsx scripts/seed.mts --reset --with-cached   # seeds Supabase; cached = real AI extractions computed earlier
npm run dev
```

Env: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `LLM_PROVIDER`, `ANTHROPIC_API_KEY` and/or `GEMINI_API_KEY`.
