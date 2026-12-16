/**
 * Chunk 3 app footage on the demo event: the needs-attention list, one item's detail, supplier checks,
 * then the first question to the AI analyst (one real analyst run). Saves the chat for chunk 4.
 *   node demo/v2/rec_chunk3.cjs  -> demo/v2/frames/chunk3/
 */
const { chromium } = require("playwright");
const fs = require("fs");
const { Rec, OVERLAY, sleep } = require("./rec_core.cjs");
const BASE = process.env.BASE || "http://localhost:3000";
const RFX = "rfq-2026-031";
const KEY = `analyst:${RFX}`;
const Q1 = "What is the cheapest award as per the RFQ's rules?";

(async () => {
  const browser = await chromium.launch({ args: ["--force-device-scale-factor=1.3333333"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.fill("#username", "aerchain"); await page.fill("input[type=password]", "aerchain@001"); await page.click("button[type=submit]"); await page.waitForURL(/events/);
  page.on("load", () => page.evaluate(OVERLAY).catch(() => {}));
  await page.goto(`${BASE}/events/${RFX}/clarifications`); await page.waitForSelector("text=Open"); await sleep(2500);
  const cdp = await ctx.newCDPSession(page);
  const ONLY_LIST = !!process.env.ONLY_LIST;
  const r = new Rec(page, cdp, ONLY_LIST ? "chunk3a" : "chunk3");
  await r.start();
  const shot = (n) => page.screenshot({ path: `${__dirname}/frames/c3_${n}.png` });
  const row = (re) => page.locator("tbody tr").filter({ hasText: re }).first();
  try {
    r.mark("list"); await sleep(1500); await shot("list");
    const smoothTo = async (el) => { await el.evaluate((e) => { const y = e.getBoundingClientRect().top + window.scrollY - window.innerHeight / 2 + 40; window.scrollTo({ top: Math.max(0, y), behavior: "smooth" }); }); await sleep(750); };
    for (const [k, i] of [["gst", 0], ["cert", 16], ["quest", 8], ["blur", 3]]) {
      r.mark("item_" + k);
      const el = page.locator("tbody tr").nth(i).locator("td").nth(1);
      await smoothTo(el); await r.point(el); await sleep(700);
    }
    r.mark("open_item");
    const det = page.locator("button[aria-label^='Details']").filter({ has: page.locator("xpath=.") });
    const blurRow = page.locator("tbody tr").nth(3);
    const btn = blurRow.locator("button[aria-label^='Details']").first();
    if (await btn.count()) await r.click(btn); else await r.click(blurRow);
    await sleep(1800); await shot("detail");
    r.mark("detail_blocks");
    const blocks = page.locator("[role=dialog]").last().getByText(/blocks the award|affects comparison|blocks award/i).first();
    if (await blocks.count()) await r.point(blocks); await sleep(1500);
    r.mark("detail_draft");
    const draft = page.locator("[role=dialog]").last().getByText(/question|message|draft/i).last();
    if (await draft.count()) { await draft.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "smooth" })); await sleep(700); await r.point(draft); }
    await sleep(2000); await shot("draft");
    r.mark("close_item"); await page.keyboard.press("Escape"); await sleep(600);

    r.mark("supplier_nav");
    await page.goto(`${BASE}/events/${RFX}/suppliers`); await page.waitForSelector("tbody tr"); await sleep(1500);
    await r.click(page.locator("tbody tr").filter({ hasText: /Zentrix/ }).first()); await page.waitForSelector("text=Risk checks"); await sleep(1800);
    r.mark("supplier"); await shot("supplier");
    r.mark("sup_registry"); await r.point(page.getByText("Risk checks").first()); await sleep(1300);
    r.mark("sup_kyb"); await r.point(page.getByText(/Supplier onboarding/).first()); await sleep(1300);
    r.mark("sup_score"); await r.point(page.getByText(/Questionnaire score|Qualification/).first()); await sleep(1800);

    if (ONLY_LIST) { r.mark("end"); throw new Error("done (list only)"); }
    r.mark("analyst_nav");
    await page.goto(`${BASE}/events/${RFX}/analyst`); await page.evaluate((k) => localStorage.removeItem(k), KEY); await page.reload(); await page.waitForSelector("textarea"); await sleep(2200);
    r.mark("analyst"); await shot("analyst");
    await r.point("textarea"); await sleep(800);
    r.mark("type");
    await r.type("textarea", Q1, 22);
    r.mark("ask"); await page.keyboard.press("Enter"); await sleep(1500);
    await r.aiWait(() => page.waitForFunction(() => document.querySelectorAll(".md").length > 0 && !document.querySelector("ol[role=status]"), null, { timeout: 300000 }), "AI analyst working");
    r.mark("answer"); await sleep(1500); await shot("answer");
    // walk down the answer inside the chat panel
    const scroller = async (dy) => page.evaluate((dy) => { const el = [...document.querySelectorAll("*")].find((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 40 && e.querySelector(".md")); (el || document.scrollingElement).scrollBy({ top: dy, behavior: "smooth" }); }, dy);
    for (let k = 0; k < 8; k++) { r.mark("scroll_" + k); await scroller(330); await sleep(1600); await shot("answer_" + k); }
    r.mark("end"); await sleep(800);
    fs.writeFileSync(`${__dirname}/frames/analyst_chat.json`, await page.evaluate((k) => localStorage.getItem(k) || "[]", KEY));
    fs.writeFileSync(`${__dirname}/frames/c3_answer.txt`, await page.evaluate(() => [...document.querySelectorAll(".md")].map((e) => e.innerText).join("\n----\n") + "\n====\n" + document.querySelector("main")?.innerText));
  } catch (e) { console.error("failed", e.message); await shot("error"); }
  await r.stop();
  await browser.close();
})();
