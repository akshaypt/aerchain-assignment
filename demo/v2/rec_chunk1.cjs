/**
 * Chunk 1 app footage: Priya drafts an RFQ with the co-pilot. Records freely and drops named marks;
 * the editor (edit_chunk.py) maps marks onto the voice-over's word timings.
 *   node demo/v2/rec_chunk1.cjs  -> demo/v2/frames/chunk1/
 */
const { chromium } = require("playwright");
const { Rec, OVERLAY, sleep } = require("./rec_core.cjs");
const BASE = process.env.BASE || "http://localhost:3000";
const MAX_AI = 3;

const PROMPT = "Annual rate contract for our Chakan plant. Prices in INR per piece, excluding GST, delivered to the plant with freight included. Quotes valid for 90 days. Quantities are estimated annual usage, may vary ±20%. Items: 3-ply RSC 250x200x150 mm, board 150/120/150, 60,000 a year; 3-ply RSC 300x250x200 mm, board 150/120/150, 40,000 a year; 5-ply RSC 400x300x300 mm, board 180/120/150/120/180, 25,000 a year; 5-ply RSC 600x400x400 mm, board 180/120/150/120/180, 12,000 a year. Supplier questions: ISO 9001 certificate, GST registration, in-house testing lab, monthly capacity in tonnes, standard lead time in days.";

(async () => {
  const browser = await chromium.launch({ args: ["--force-device-scale-factor=1.3333333"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.fill("#username", "aerchain"); await page.fill("input[type=password]", "aerchain@001"); await page.click("button[type=submit]"); await page.waitForURL(/events/);
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/draft|copilot/i.test(k)) localStorage.removeItem(k); });
  page.on("load", () => page.evaluate(OVERLAY).catch(() => {}));
  await page.goto(`${BASE}/events/new`); await page.waitForSelector("textarea"); await sleep(1200);
  const cdp = await ctx.newCDPSession(page);
  const r = new Rec(page, cdp, "chunk1");
  await r.start();
  let ai = 0;
  const waitAI = async (label) => {
    ai++;
    await r.aiWait(async () => {
      await page.waitForFunction(() => !document.querySelector(".ld-dots") && !document.body.innerText.includes("Reading your request") && !document.body.innerText.includes("Updating the draft"), null, { timeout: 240000 });
    }, label);
    await sleep(900);
  };
  const openAsks = () => page.evaluate(() => [...document.querySelectorAll("[data-ask]")].map((e) => ({ id: e.getAttribute("data-ask"), text: e.innerText.slice(0, 300), disabled: !!e.querySelector("button:disabled") })));
  try {
    r.mark("empty"); await sleep(1500);
    r.mark("type_start");
    await r.type("textarea", PROMPT, 4);
    r.mark("type_end"); await sleep(600);
    r.mark("upload");
    await r.point("text=Drop a file here"); await sleep(1600);
    await r.point("textarea"); await sleep(300);
    r.mark("send");
    await page.keyboard.press("Enter");
    await sleep(1200);
    await waitAI("Co-pilot drafting");
    r.mark("drafted");
    console.log(JSON.stringify(await openAsks(), null, 1));
    await page.screenshot({ path: __dirname + "/frames/c1_after_draft.png" });
    // pan the draft: line items, then the questionnaire, then back up
    const right = page.locator(".scroll-thin.space-y-6").first();
    const scrollRight = async (sel) => { await right.evaluate((el, s) => { const t = el.querySelector(s) || [...el.querySelectorAll("h2")].find((h) => h.textContent.includes(s)); if (t) el.scrollTo({ top: t.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 16, behavior: "smooth" }); }, sel); await sleep(1400); };
    r.mark("pan_lines"); await scrollRight("Line items");
    r.mark("pan_questions"); await scrollRight("Supplier questionnaire");
    r.mark("pan_top"); await right.evaluate((el) => el.scrollTo({ top: 0, behavior: "smooth" })); await sleep(1200);
    // answer the co-pilot's own questions (first option each), at most MAX_AI rounds in total
    for (let round = 0; round < 6; round++) {
      const asks = (await openAsks()).filter((a) => !a.disabled);
      if (!asks.length) break;
      const first = asks[0];
      const isMode = /how should the questionnaire|questionnaire answers be used|used/i.test(first.text) && /pass\/fail/i.test(first.text);
      const isKo = /must a supplier meet/i.test(first.text);
      const isPts = /standard points/i.test(first.text);
      const card = page.locator(`[data-ask="${first.id}"]`);
      await card.scrollIntoViewIfNeeded(); await sleep(400);
      r.mark(isMode ? "ask_qmode" : isKo ? "ask_knockout" : isPts ? "ask_points" : /payment/i.test(first.text) ? "ask_payment" : `ask_${round}`);
      await sleep(1500);
      let btn;
      if (isMode) btn = card.getByRole("button", { name: /Pass\/fail and scored/ });
      else if (isKo) btn = card.getByRole("button", { name: /ISO/ });
      else if (/score out of 100|pass mark/i.test(first.text)) btn = card.getByRole("button", { name: /^60/ });
      else if (isPts) btn = card.getByRole("button", { name: /standard points/ });
      else if (/payment/i.test(first.text)) btn = card.getByRole("button", { name: /60 days/ });
      else btn = card.locator("button:not(:disabled)").first();
      if (!(await btn.count())) btn = card.locator("button:not(:disabled)").first();
      console.log("click", await btn.innerText());
      await r.click(btn);
      r.mark(isMode ? "click_qmode" : isKo ? "click_knockout" : isPts ? "click_points" : /payment/i.test(first.text) ? "click_payment" : `click_${round}`);
      await sleep(900);
      if (/payment/i.test(first.text)) { r.mark("hover_input"); await r.point("textarea"); await sleep(1200); }
      const send = page.locator("[data-send]");
      if (await send.count()) { if (ai >= MAX_AI) break; await r.click(send.first()); await sleep(800); await waitAI("Co-pilot updating"); }
      else if (await page.locator(".ld-dots").count()) { await waitAI("Co-pilot updating"); }
      await sleep(600);
      if (isPts) break;
    }
    r.mark("table");
    await scrollRight("Supplier questionnaire"); await sleep(2500);
    r.mark("locked");
    await right.evaluate((el) => el.scrollTo({ top: 0, behavior: "smooth" })); await sleep(1000);
    await r.point("text=Comparability check"); await sleep(1500);
    await r.point("button:has-text('Publish to suppliers')"); await sleep(2500);
    r.mark("end");
  } catch (e) { console.error("failed", e.message); await page.screenshot({ path: __dirname + "/frames/c1_error.png" }); }
  await r.stop();
  console.log("ai calls", ai);
  await page.screenshot({ path: __dirname + "/frames/c1_final.png" });
  await browser.close();
})();
