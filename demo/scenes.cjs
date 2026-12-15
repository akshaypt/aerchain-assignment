/** Scene list for the demo. Each beat's `say` is the voice-over line; it also becomes the caption. */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ANALYST_KEY = "analyst:rfq-2026-031";

module.exports = {
  // ---------------------------------------------------------------- 1. drafting the RFQ with the co-pilot
  draft: {
    prepare: async (page, BASE) => { await page.goto(`${BASE}/events`); await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/draft|copilot/i.test(k)) localStorage.removeItem(k); }); await page.goto(`${BASE}/events/new`); await page.waitForSelector("textarea"); await sleep(800); },
    run: async (r, page) => {
      await r.beat("It starts with the RFQ. Priya describes what she needs, in plain words.", async () => {
        await r.type("textarea", "Annual rate contract for our Chakan plant, quotes due 10 January: 3-ply RSC boxes 250x200x150 mm (60,000 a year) and 300x250x200 mm (40,000), 5-ply RSC 400x300x300 mm (25,000) and 600x400x400 mm (12,000), and a 3-ply pad 600x400 mm (30,000).", 12);
      });
      await r.beat("The co-pilot drafts the line items with their specifications, the commercial terms that keep quotes comparable, and a supplier questionnaire.", async () => {
        await page.keyboard.press("Enter");
        await sleep(1500);
        await r.aiWait(() => page.waitForFunction(() => /Draft updated/.test(document.body.innerText) && !document.querySelector(".ld-dots"), null, { timeout: 180000 }), "Co-pilot drafting");
        await sleep(1200);
        await r.scrollTo("text=Line items", 90);
      });
      await r.beat("Knockout questions decide who qualifies. The rest carry points, scoring rules and a pass mark, all fixed before suppliers see them, and all editable.", async () => {
        await r.scrollTo("text=Supplier questionnaire", 90);
        await sleep(600); await r.scrollBy(260);
      });
      await r.beat("A checklist catches anything that would make replies hard to compare, before the RFQ goes out.", async () => {
        await r.scroll(0);
        await r.point("text=Comparability check"); await sleep(600);
        await r.point("text=Publish to suppliers");
      });
    },
  },

  // ---------------------------------------------------------------- 2. replies in any format
  responses: {
    prepare: async (page, BASE, RFX) => { await page.goto(`${BASE}/events/${RFX}/responses`); await page.waitForSelector("text=Kesarwadi"); await sleep(800); },
    run: async (r, page) => {
      await r.beat("Five suppliers replied, each in their own way: an Excel sheet, a PDF, a Word letter in dollars, a phone photo of a rate card, and an email that just says, same as last year.", async () => {
        for (const n of [5, 3, 4, 1, 2]) { await r.point(`tbody tr:nth-child(${n}) td:nth-child(4)`); await sleep(500); }
      });
      await r.beat("Each reply is read by the model into raw facts: every price with the exact text it came from, the terms, and the questionnaire answers.", async () => {
        await r.click("tbody tr:has-text('Kesarwadi')");
        await sleep(1200);
        await page.locator("[role=dialog] >> text=What was extracted").scrollIntoViewIfNeeded();
        await r.point("[role=dialog] >> text=What was extracted");
      });
      await r.beat("The model never converts or calculates anything. That part is code.", async () => { await sleep(300); await page.keyboard.press("Escape"); });
    },
  },

  // ---------------------------------------------------------------- 3. one comparable grid
  grid: {
    prepare: async (page, BASE, RFX) => { await page.goto(`${BASE}/events/${RFX}/analysis`); await page.waitForSelector("text=Normalized"); await sleep(900); },
    run: async (r, page) => {
      await r.beat("Here is what the suppliers actually quoted. Rupees per piece, dollars, rupees per kilo.", async () => {
        await r.click("button:has-text('As quoted')"); await sleep(1500);
      });
      await r.beat("Code puts it all on one basis: rupees per piece, excluding GST, delivered to the plant. Now it is a fair comparison.", async () => {
        await r.click("button:has-text('Normalized')"); await sleep(800); await r.point("text=Mekong");
      });
      await r.beat("Every price opens to its source and its calculation. This one was quoted per kilo, so the box weight is estimated, and that assumption is marked.", async () => {
        await r.click(page.locator("button[aria-label^='Line 12']").nth(4));
        await sleep(1000);
        await r.click("[role=tab]:has-text('Calculation')");
        await sleep(1000);
      });
      await r.beat("Photos are read twice, independently. This rate is blurred, so instead of guessing, it is flagged and set aside until the supplier confirms.", async () => {
        await page.keyboard.press("Escape"); await sleep(500);
        await r.click(page.locator("button[aria-label^='Line 15']").nth(3));
        await sleep(800);
        await r.click("[role=tab]:has-text('Source')");
        await page.waitForFunction(() => [...document.querySelectorAll("[role=dialog] img")].some((i) => i.naturalWidth > 0), null, { timeout: 20000 });
        await sleep(600);
        await page.locator("[role=dialog] img").first().scrollIntoViewIfNeeded();
      });
    },
  },

  // ---------------------------------------------------------------- 4. what needs a human
  review: {
    prepare: async (page, BASE, RFX) => { await page.goto(`${BASE}/events/${RFX}/clarifications`); await page.waitForSelector("text=Open"); await sleep(900); },
    run: async (r, page, BASE, RFX) => {
      await r.beat("Anything that needs a human lands in one list: a cancelled GST registration, a certificate that expired, a supplier who skipped the questionnaire, a blurred figure.", async () => {
        await r.scrollBy(250); await sleep(600); await r.scroll(0);
      });
      await r.beat("Each item says whether it blocks the award, and drafts the question to send to the supplier.", async () => {
        await r.click(page.locator("button[aria-label^='Details: Questionnaire answer contradicted']").first());
        await sleep(2200);
        await page.keyboard.press("Escape");
      });
      await r.beat("Supplier checks sit alongside: registry findings, onboarding status and the questionnaire score.", async () => {
        await r.click("nav[aria-label='Event sections'] >> text=Suppliers");
        await page.waitForSelector("text=Qualification"); await r.overlay();
        await sleep(800); await r.point("tbody >> text=Zentrix"); await sleep(500); await r.point("tbody >> text=Kesarwadi");
      });
    },
  },

  // ---------------------------------------------------------------- 5. the AI analyst
  analyst: {
    prepare: async (page, BASE, RFX) => { await page.goto(`${BASE}/events/${RFX}/analyst`); await page.evaluate((k) => localStorage.removeItem(k), ANALYST_KEY); await page.reload(); await page.waitForSelector("textarea"); await sleep(900); },
    run: async (r, page) => {
      const ask = async (q) => {
        const n0 = await page.locator(".md").count();
        await r.type("textarea", q, 18);
        await page.keyboard.press("Enter");
        await r.aiWait(() => page.waitForFunction((n) => document.querySelectorAll(".md").length > n && !document.querySelector("ol[role=status]"), n0, { timeout: 240000 }), "AI analyst working");
        await sleep(900);
      };
      // the chat scrolls inside its own panel, so move that panel (scrollIntoView works on any scroller)
      const show = async (loc, block = "start", dy = -70) => {
        await page.locator(loc).last().evaluate((el, [block, dy]) => {
          let p = el.parentElement; while (p && !(/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight)) p = p.parentElement;
          const sc = p || document.scrollingElement; const top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
          sc.scrollTo({ top: block === "start" ? top + dy : top - sc.clientHeight / 2, behavior: "smooth" });
        }, [block, dy]);
        await sleep(1100);
      };
      const toLast = async () => { await show("span.size-8", "start", -150); };
      await r.beat("Then Priya stops clicking and starts asking.", async () => { await r.point("text=Suggested questions"); });
      await r.beat("What is the lowest-cost award under the RFQ's rules?", async () => { await ask("What is the lowest-cost award under the RFQ's rules, and what should I watch out for?"); await toLast(); });
      await r.beat("The analyst never does arithmetic itself. It queries the data and runs a deterministic award engine, then explains the result.", async () => { await sleep(400); await r.point(page.locator(".md").last()); });
      await r.beat("Who wins which lines, how it compares with today's contract prices, who is excluded and why.", async () => { await show("text=Award option"); await r.point(page.locator("text=Award option").last()); });
      await r.beat("It also finds money worth chasing: a supplier excluded only for an expired certificate, or pads offered free with five-ply orders.", async () => { await show("text=Possible savings to confirm", "start", -40); await r.point(page.locator("text=Possible savings to confirm").last()); await sleep(2500); await show("text=Excluded suppliers", "start", -40); });
      await r.beat("Ask how a price was built, and the answer comes from the data itself.", async () => { await ask("Explain how Kesarwadi Carton's price for line 15 was calculated, and could it change the winner?"); await toLast(); });
      await r.beat("What the supplier wrote, every conversion, and a range that shows whether the assumption could change the winner.", async () => { await show("text=Price build-up", "start", -30); await r.point(page.locator("text=Supplier wrote").last()); await sleep(2200); await show("text=If the assumptions are off", "center"); await r.point(page.locator("text=If the assumptions are off").last()); });
      await r.beat("If the blurred figure is seventy-one rather than seventy-five, Kesarwadi wins the line. So Priya confirms before she awards.", async () => { await show(".md", "start", -40); await r.point(page.locator(".md").last()); });
      await r.beat("One more question. What does it cost to keep any supplier at or below sixty percent?", async () => { await ask("What does it cost to keep any one supplier at or below 60% of the value?"); await toLast(); });
      await r.beat("Almost nothing. So she makes that her award decision, and records her reason.", async () => {
        await show("text=Award option"); await sleep(1800);
        await show("button:has-text('Make this the award decision')", "center");
        await r.click(page.locator("button:has-text('Make this the award decision')").last());
        await sleep(900);
        const ta = page.locator("[role=dialog] textarea").first();
        await r.type(ta, "Lowest cost under the RFQ rules with a 60% cap: Kesarwadi has one plant and pending KYB, and the cap costs under Rs 10,000.", 14);
      });
      await r.beat("The numbers are recomputed on the server and frozen with her reason, so what gets approved is exactly what she saw.", async () => {
        await r.click(page.locator("[role=dialog] button:has-text('Record')").last());
        await page.waitForURL(/award/, { timeout: 30000 }).catch(() => {});
        await sleep(1500); await r.overlay();
      });
    },
  },

  // ---------------------------------------------------------------- 6. the award memo
  award: {
    prepare: async (page, BASE, RFX) => { if (!/award/.test(page.url())) await page.goto(`${BASE}/events/${RFX}/award`); await page.waitForSelector("text=Recommendation", { timeout: 30000 }); await sleep(900); },
    run: async (r, page) => {
      await r.beat("The award page is the memo for her approver: the split, the savings against current prices, and the rules applied.", async () => { await r.scrollBy(320); });
      await r.beat("Conditions travel with it, like onboarding that must finish before a purchase order, and an audit trail of every correction and clarification.", async () => { await r.scrollBy(520); await sleep(500); await r.scrollBy(520); });
      await r.beat("She submits it for approval with one click.", async () => { await r.scroll(0); const b = page.locator("button:has-text('Submit for approval')"); if (await b.count()) await r.point(b); });
    },
  },
};
