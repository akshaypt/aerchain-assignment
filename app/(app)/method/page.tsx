import { AppShell } from "@/components/AppShell";

type Call = { area: string; decision: string; alternative: string; why: string; where: string };

// Judgment calls with no single right answer: what Quote Desk does, what it does not, and why.
const CALLS: Call[] = [
  { area: "Drafting the RFQ", decision: "The co-pilot records only what the buyer states or accepts. Anything missing stays empty and is asked; common practice (ex-GST, delivered, per piece, standard board GSM, the knockout questions) is offered as a suggestion, never filled in silently. A code check refuses any value the buyer did not give or accept.", alternative: "Fill gaps with standard defaults and let the buyer review.", why: "A default the buyer never chose ends up in a contract they have to defend. Asking costs one reply.", where: "New sourcing event, RFQ assistant" },
  { area: "Drafting the RFQ", decision: "An RFQ can be published only when every comparability check passes: terms, delivery location, payment, validity, full specifications, quantities and their basis, a questionnaire with scoring and a pass mark, and a future deadline.", alternative: "Publish with gaps and sort them out in clarifications.", why: "Every gap left in the RFQ comes back as quotes that cannot be compared.", where: "Publish to suppliers, Comparability check" },
  { area: "Comparison", decision: "Every price is compared on one basis: INR per piece or set, excluding GST, delivered to Chakan, after unconditional discounts.", alternative: "Compare prices as quoted.", why: "Quotes arrive per piece, per 100, per kg, in USD, GST-inclusive or ex-works. Only a single basis gives a like-for-like ranking.", where: "Bid analysis, Normalized view" },
  { area: "Comparison", decision: "The AI only reads documents. Every conversion, total and award is calculated by code.", alternative: "Let the model normalize and add up prices.", why: "Arithmetic must be exact and repeatable, and every figure must trace to a source line and a rule.", where: "Select any price, then Calculation" },
  { area: "Comparison", decision: "When the GST basis is not stated, prices are treated as excluding GST and flagged.", alternative: "Assume GST-inclusive, or drop the quote.", why: "Business quotes in India usually exclude GST. If wrong, the price is overstated by 18%, so the supplier is asked to confirm.", where: "Clarifications, GST basis not stated" },
  { area: "Comparison", decision: "Freight quoted as extra with no rate is estimated at ₹3 per kg and marked medium confidence.", alternative: "Exclude those lines until the supplier gives a rate.", why: "Excluding would remove Indrayani from 20 lines. The estimate is editable under Assumptions and the supplier is asked for the real rate.", where: "Bid analysis, Assumptions" },
  { area: "Comparison", decision: "Per-kg prices are converted using a box weight estimated from its size and board GSM.", alternative: "Refuse to compare per-kg quotes.", why: "The weight formula is standard for corrugated boxes. The price is compared now, marked medium confidence, and the actual weight is requested.", where: "Select an Indrayani price, then Calculation" },
  { area: "Comparison", decision: "CIF quotes in USD add 11% import duty and 3% clearing, converted at a stated USD/INR rate.", alternative: "Compare the CIF price directly.", why: "CIF stops at the port. Without duty and clearing an import looks about 14% cheaper than it is.", where: "Assumptions; the AI analyst can run other exchange rates" },
  { area: "Uncertainty", decision: "Prices read from photos are read twice, independently. If the reads disagree, the price is low confidence.", alternative: "Trust a single read.", why: "A misread digit is the costliest silent error. Disagreement is the cheapest reliable signal that a human should look.", where: "Bid analysis, Needs review" },
  { area: "Uncertainty", decision: "Low-confidence prices are set aside in awards by default; the line goes to the next reliable price and the memo says so.", alternative: "Award on the lowest price and add a warning.", why: "A buyer should not commit money on a price nobody could read reliably. Confirming or correcting the price brings it back.", where: "AI analyst (ask it to include low-confidence prices); award memo" },
  { area: "Uncertainty", decision: "An item offered free with conditions never wins a line on its own.", alternative: "Count it as zero.", why: "The condition depends on other awards, so it is not a firm price.", where: "Bid analysis, Free, conditional" },
  { area: "Suppliers", decision: "A knockout requirement that is only partly met makes a supplier conditionally qualified, not failed.", alternative: "Fail the supplier.", why: "Partial answers, such as outsourced testing, are a judgment for the buyer. The rule is shown on every award option and the buyer can ask the AI analyst to change it.", where: "AI analyst (ask it to leave out conditionally qualified suppliers); award memo" },
  { area: "Suppliers", decision: "A supplier with no history with us is shown as Not assessed, not as a risk.", alternative: "Treat no history as risky.", why: "New suppliers bring competition. Missing history is a gap to fill, not evidence against them.", where: "Suppliers" },
  { area: "Suppliers", decision: "KYB is required before a purchase order, not before quoting. Awards to KYB-pending suppliers are conditional.", alternative: "Require full onboarding before inviting.", why: "Onboarding a supplier before knowing whether they are competitive wastes everyone's time; issuing a PO to an unverified one is a real risk.", where: "Suppliers, KYB; Award memo" },
  { area: "Suppliers", decision: "Registry checks run again on every load, even for verified suppliers.", alternative: "Check once at onboarding.", why: "A GST registration can be cancelled after onboarding. Zentrix shows why.", where: "Suppliers, Supplier onboarding" },
  { area: "Award", decision: "Award decisions are worked out and changed only with the AI analyst: the buyer asks for the option, then records it with a reason. There is no separate manual rules panel.", alternative: "Let the buyer set award rules by hand on the award page.", why: "One path means every recorded decision comes from an option the engine calculated and explained in the conversation, with its rules and caveats in view.", where: "AI analyst, Make this the award decision; Award page" },
  { area: "Award", decision: "Savings are measured against today's contract price for the same item and specification, whichever supplier holds it, weighted by contracted volumes, at the awarded quantities.", alternative: "Compare with last year's lowest price, or each supplier's own old price.", why: "That is the price the business pays now. A changed specification has no baseline rather than a misleading one.", where: "Bid analysis, Current price; Award memo" },
  { area: "Award", decision: "Awards follow the RFQ's published rules by default: only qualified and conditionally qualified suppliers can win. An option where a supplier that did not qualify wins lines is shown for reference only and cannot be recorded.", alternative: "Let the lowest price win regardless of the questionnaire.", why: "A bid that fails a mandatory requirement is non-responsive: awarding it is unfair to the suppliers who met the rules and hard to defend. The reference view still shows what the rules cost.", where: "Award options, AI analyst, Award page" },
  { area: "Award", decision: "Award-dependent rebates (for example 2% above ₹50 lakh) are counted when lines are allocated, so a line can go to a supplier whose rebate makes the whole award cheaper.", alternative: "Pick the lowest price per line, then add rebates afterwards.", why: "Counting a rebate in the total but not in the allocation gives a split that is not actually the lowest. The line says why it moved.", where: "Line awards, Considerations" },
  { area: "Award", decision: "Savings that need a supplier's confirmation (a free line with a condition, an unclear volume discount, a supplier excluded only on a fixable gap) are listed separately and never added to the total.", alternative: "Add them to the total, or leave them out.", why: "They are real money to chase, but counting unconfirmed savings would overstate the award.", where: "Possible savings to confirm" },
  { area: "Comparison", decision: "In the price grid and price details, \"lowest\" means lowest among suppliers who can be awarded under the RFQ's rules. The others stay visible, greyed.", alternative: "Highlight the lowest price from any supplier.", why: "A green best price on a supplier that cannot win points the buyer at the wrong answer. Their prices still matter as a benchmark.", where: "Bid analysis, Price details" },
  { area: "Comparison", decision: "\"Cheapest overall\" compares suppliers on the same lines, or with missing lines filled with the median of other bids, never on whatever each supplier chose to price.", alternative: "Sum each supplier's priced lines.", why: "A supplier that skips expensive lines looks cheap. Comparing like for like is standard bid levelling.", where: "AI analyst" },
  { area: "Uncertainty", decision: "Each assumption-based price shows its range (estimated weight ±5%, unstated GST, USD/INR ±2%, freight ±₹1/kg, an unclear figure's other reading) and whether that range could change the winner.", alternative: "Show a single number.", why: "A buyer needs to know which assumptions matter to the decision, and which do not.", where: "Price build-up card" },
  { area: "Award", decision: "Equal prices are decided by confidence, then KYB-verified, then the supplier already holding the item.", alternative: "Pick arbitrarily.", why: "When price does not separate bids, the safer and less disruptive choice should win, and the memo says a tie was broken.", where: "Award memo, Risks" },
  { area: "Award", decision: "The award is a recorded decision: rules, numbers and the buyer's reason are frozen, versioned and submitted for approval.", alternative: "Let the award screen recalculate live.", why: "An approver signs a specific set of numbers. If data changes later, the record warns instead of silently changing.", where: "Award" },
  { area: "Award", decision: "The AI analyst proposes and explains options; only the buyer can record the award, and what-if options cannot be recorded.", alternative: "Let the AI finalize the award.", why: "Accountability for ₹ crores sits with a person. Hypothetical options are for exploring, not committing.", where: "AI analyst, Make this the award decision" },
  { area: "Process", decision: "A missing quotation is flagged only after the deadline. Before that, it is a normal state with a reminder option.", alternative: "Flag every supplier who has not replied.", why: "Waiting before the deadline is expected; flagging it creates noise that hides real problems.", where: "Overview, Invitations" },
  { area: "Process", decision: "Findings driven by data, such as a cancelled GST or an unreadable price, can be accepted with a reason but never just marked resolved.", alternative: "Allow any item to be marked resolved.", why: "Clicking cannot fix a registry or a price. Either the data changes or the buyer takes the risk on record.", where: "Clarifications, item details" },
  { area: "Honesty", decision: "GST, MCA, court, bank, exchange rate and purchase history data are simulated in this prototype, and labelled as such wherever they appear.", alternative: "Present them as live.", why: "The extraction and reasoning are real; the plumbing is stubbed, and the buyer should know which is which.", where: "Source labels throughout" },
];

export default function MethodPage() {
  const areas = [...new Set(CALLS.map((c) => c.area))];
  return (
    <AppShell crumbs={[{ label: "How decisions are made" }]}>
      <main className="mx-auto max-w-[1040px] px-8 py-8">
        <h1 className="t-page">How decisions are made</h1>
        <p className="mt-2 max-w-[760px] text-[14px] leading-6 text-fg-2">Many choices in comparing quotations have no single right answer. These are the ones Quote Desk makes, the alternative it does not take, and why. Each one is visible in the product where it applies, and the ones a buyer might disagree with can be changed.</p>
        <div className="mt-8 space-y-10">
          {areas.map((a) => (
            <section key={a}>
              <h2 className="t-section">{a}</h2>
              <div className="mt-3 divide-y divide-border overflow-hidden rounded-[12px] border border-border bg-white">
                {CALLS.filter((c) => c.area === a).map((c) => (
                  <article key={c.decision} className="grid gap-x-8 gap-y-2 px-5 py-4 md:grid-cols-[1.25fr_1fr]">
                    <div>
                      <p className="text-[14px] font-semibold leading-[21px] text-fg">{c.decision}</p>
                      <p className="mt-1.5 text-[13px] text-fg-3"><span className="font-semibold text-fg-2">Not chosen: </span>{c.alternative}</p>
                    </div>
                    <div className="text-[13px] leading-5 text-fg-2">
                      <p>{c.why}</p>
                      <p className="mt-1.5 text-[12.5px] text-fg-3"><span className="font-semibold">Where: </span>{c.where}</p>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
    </AppShell>
  );
}
