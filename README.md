# Quote Desk: kill the quote spreadsheet

A prototype for the Aerchain Senior Product Builder take-home. A buyer drafts an RFQ with an AI co-pilot, suppliers reply in whatever format they like, the app reads every reply into one comparable price, and the buyer asks questions in plain language all the way to a recorded award decision.

## Links

- **Live app:** https://aerchain-quote-desk-akshaypts-projects.vercel.app (login: `aerchain` / `aerchain@001`)
- **Demo video (5 min):** https://drive.google.com/file/d/17kLSaKLtyhZmrkxSG5xCp9MnfNBSpJPN/view?usp=sharing
- **Slides (what I built, what I left out and why):** https://docs.google.com/presentation/d/1QP6SOOPmkqXLgcDVALpEp1AtXYheCaDBp3f2AIxa9aA/edit
- **Test results:** [`testsuite/report.md`](testsuite/report.md)
- **Files to try in the app:** [`sample-data/`](sample-data/)

All companies, people, registrations and figures are fictional. Government registry, court and bank checks use simulated data and are labelled as simulated in the app.

## Try it in five minutes

1. Sign in to the live app and open the event **Corrugated packaging annual rate contract FY 2027-28**. It already has five supplier replies.
2. **Bid analysis:** switch between "As quoted" and "Normalized". Click any price to see what the supplier wrote and each step that turned it into rupees per piece.
3. **Clarifications:** see prices the app would not trust (a blurred cell in a phone photo, an outlier) and the question it drafted for the supplier.
4. **Suppliers:** open Zentrix. It quotes the lowest prices but its GST registration is cancelled, so it cannot win.
5. **AI analyst:** ask "what is the cheapest award under the RFQ's rules?" or "what does a 60% cap per supplier cost?"
6. **Award:** record a decision with a reason.
7. To start from scratch, go to **New sourcing event** and upload `sample-data/4_Standard_demo_RFQ/` files, or describe a requirement in the chat.

## What it does

| Step | What the buyer sees | What happens underneath |
|---|---|---|
| Draft the RFQ | A chat co-pilot, or an uploaded RFQ (Excel, PDF, Word) read into a draft | A checklist of gaps (tax basis, delivery terms, quote unit, quantities, questionnaire rules, deadline and more). Each gap becomes a question with options to click. Publish stays locked until every check passes. Pass/fail and points are only added to questionnaire questions when the buyer asks. |
| Receive replies | Replies by upload or paste; email is stubbed | Each reply (email body plus attachments) is read by the model into raw facts, each with the exact text and where it was found |
| Compare | One grid, as quoted or normalized | Code converts every price to rupees per piece, before GST, delivered to the plant. Each step is recorded; estimates are marked as assumptions; each price gets a confidence level with reasons. |
| Review | A clarifications queue | Unclear reads, outliers and missing items are held, with a drafted question for the supplier. The reply is read again and re-priced. |
| Check suppliers | Supplier pages with onboarding status (Verified, KYB pending, Blocked) | GST, company, MSME, debarment and bank checks (simulated registries), plus questionnaire answers checked against attached documents. A blocking finding removes the supplier from the award. |
| Ask questions | An AI analyst chat | The analyst can only use tools: query the comparison, run award scenarios, explain a price, build tables and charts, export to Excel. It cannot state a number that did not come from a tool. |
| Award | An award page and "How decisions are made" | A fixed award engine applies the RFQ's rules: only qualified, unblocked suppliers win; a low-confidence price does not win by default; ties go to confidence, then onboarding status, then the current supplier; an optional share cap per supplier. The decision is recalculated on the server and saved as a frozen snapshot with the buyer's reason. |
| Export | Excel downloads | The bid analysis pack (comparison, summary, questionnaire, risk and onboarding, assumptions) and the award (line award, supplier split, exclusions). |

## Run locally

Requirements: Node.js 20 or later, a Supabase project, and a Gemini API key (or an Anthropic key).

```bash
npm install
```

Create `.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
LLM_PROVIDER=gemini            # or claude
GEMINI_API_KEY=...             # or ANTHROPIC_API_KEY when LLM_PROVIDER=claude
AUTH_SECRET=any-long-random-string
APP_USERNAME=aerchain          # optional, this is the default
APP_PASSWORD=aerchain@001      # optional, this is the default
```

Apply the SQL files in [`supabase/migrations/`](supabase/migrations/) to your Supabase project in order (SQL editor or `supabase db push`). Then load the demo data and start the app:

```bash
npx tsx scripts/seed.mts --reset --with-cached
```

```bash
npm run dev
```

`--with-cached` loads AI readings of the five demo replies that were saved earlier, so the demo works without spending API calls. Any reply can be read again live from the app.

## How it works

```
supplier email + attachments
   │  parse: Excel (exceljs), Word incl. headers, footers and pictures (mammoth), PDF text (unpdf);
   │  scanned PDFs and photos go to the model as images
   ▼
AI reading: raw facts only, each with the exact text, document and location
   │  (the model never converts units, currency, tax or discounts)
   ├─ grounding check: is the number really in the document?
   ├─ photos and scans are read twice, independently; if the reads disagree, the price is held
   ▼
normalization in code (lib/normalize.ts): rupees per piece, before GST, delivered
   per 100 → per piece · per kg × box weight (stated, else estimated from the spec)
   · foreign currency × rate · GST-inclusive ÷ 1.18 · unconditional discounts
   · CIF + duty + clearing · ex-works + freight (stated, else a lane estimate)
   · "same as last year" → the contract price on record
   every step recorded, assumptions marked, confidence and reasons per price
   ▼
checks: outliers against other quotes, price below material cost, questionnaire answers
against documents, supplier onboarding and simulated registry checks
   ▼
clarifications → drafted question → supplier reply → read again → re-priced
   ▼
AI analyst (tools only) and award engine (code) → recorded award decision
```

### Key decisions

- **The AI reads and explains; code does every calculation.** A ₹4 crore decision should not rest on arithmetic a model can get wrong. Every number on screen can be traced back to the words in the supplier's document.
- **When unsure, say so.** A blurred or disputed price is held for review, not guessed. Low-confidence prices do not win an award unless the buyer chooses to allow them.
- **Fix the RFQ before it goes out.** Most comparison problems start with an RFQ that leaves gaps, so the co-pilot blocks publishing until the terms that make quotes comparable are set.
- **Supplier checks decide eligibility, not just price.** The cheapest supplier in the demo is not genuine; the app shows why and keeps it out of the award.
- **One switchable model layer.** `lib/llm.ts` talks to Gemini or Claude; `LLM_PROVIDER` picks one.

## Testing

[`testsuite/`](testsuite/) holds 50 supplier quotations across 10 test RFQs, 10 per format (email, Excel, PDF, Word, phone photo). Each one is messy in its own way (a forwarded thread with old prices, a hidden column, a scanned PDF, terms in a Word footer, a crumpled photo) and has an answer key for every value.

`npx tsx testsuite/run.mts` runs the real pipeline around the model and checks each layer against the answer key: does every price reach the model, reading, normalization, confidence, supplier risk checks, and the award engine rules. It does not call the AI: the model's readings are fixed fixtures, so the suite tests everything around the model.

It also plants 205 typical reading mistakes (swapped digits, swapped rows, a dropped decimal point, per 100 read as per piece, dollars read as rupees). Each must be flagged, never shown as a clean price. **201 of 205 are caught.** The 4 that slip through are two neighbouring prices swapped in an Excel quote where the boxes are close in size and price.

Testing found and fixed real problems: terms in Word footers were missed, prices in pasted pictures were not read, European decimal commas were misread, and a price in a currency with no exchange rate was given a rupee value.

**Not measured:** the reading accuracy of a live model on these files.

## What I left out, and why

| Left out | Why |
|---|---|
| Real email sending and receiving | Stubbed, as the brief allows. Replies are uploaded or pasted. |
| Live registry, court and bank lookups | Simulated data shows the behaviour without paid APIs. |
| Approval workflow, ERP link, user roles and per-user access | Standard plumbing that would not change the judgement calls. One shared login protects the demo. |
| Negotiation and e-auctions | Useful only once the comparison can be trusted. |

## Known limitations

- Two neighbouring prices swapped in an Excel quote can still slip through (4 of 205 in testing).
- Freight and box weight estimates are rules of thumb; the app marks them as assumptions and shows whether they could change the winner.
- Exchange rates are fixed in the seed data, not live.
- The database uses permissive access rules behind the app login. A real deployment needs per-user access rules.

## What I would build next

Compare suppliers on risk-adjusted landed cost: price plus the expected cost of quality failures, late delivery, credit days and tax risk (in India a buyer can lose GST input credit when a supplier fails to file or pay). Then check each assumption against deliveries and invoices after the award. The slides cover this with sources.

## Repository layout

```
app/            pages and API routes (Next.js App Router)
components/     UI
lib/            extraction, normalization, checks, co-pilot, analyst, award engine, exports
supabase/       database schema (SQL migrations)
scripts/        seed and helper scripts
dataset/        generator and files for the demo event (answer key in dataset/out; the app never reads it)
testsuite/      50-quotation test suite, runner and report
sample-data/    ready-to-upload RFQs and supplier replies
demo/           scripts used to record and edit the demo video
public/deck/    screenshots used in the slides
```

## Stack

- Next.js 16 (App Router) and React 19, Tailwind CSS 4, deployed on Vercel
- Supabase (Postgres and file storage)
- Gemini for reading documents, the co-pilot and the analyst, behind one model layer
- TypeScript for every calculation; Python and Playwright for generating test documents

## How it was built

I designed the product and directed an AI coding agent (Claude Code) to write the code.
