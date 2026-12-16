/**
 * Chunk 4 app footage: continues chunk 3's analyst chat (restored from frames/analyst_chat.json), asks how
 * line 15's price was built and what a 60% cap costs (two analyst runs), records that option as the award
 * decision, then walks the award page and submits it for approval.
 *   node demo/v2/rec_chunk4.cjs  -> demo/v2/frames/chunk4/
 */
const { chromium } = require("playwright");
const fs = require("fs");
const { Rec, OVERLAY, sleep } = require("./rec_core.cjs");
const BASE = process.env.BASE || "http://localhost:3000";
const RFX = "rfq-2026-031";
const KEY = `analyst:${RFX}`;
const Q2 = "How was Kesarwadi's price for line 15 calculated, and could it change the winner?";
const Q3 = "What if no single supplier gets more than 60% of the business?";
const REASON = "Cheapest award under the RFQ rules with a 60% cap: Kesarwadi has one plant and pending KYB, and the cap costs almost nothing.";

(async () => {
  const browser = await chromium.launch({ args: ["--force-device-scale-factor=1.3333333"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.fill("#username", "aerchain"); await page.fill("input[type=password]", "aerchain@001"); await page.click("button[type=submit]"); await page.waitForURL(/events/);
  page.on("load", () => page.evaluate(OVERLAY).catch(() => {}));
  await page.goto(`${BASE}/events/${RFX}/analyst`);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, fs.readFileSync(`${__dirname}/frames/analyst_chat.json`, "utf8")]);
  await page.reload(); await page.waitForSelector("textarea"); await sleep(2500);
  const cdp = await ctx.newCDPSession(page);
  const r = new Rec(page, cdp, "chunk4");
  await r.start();
  const shot = (n) => page.screenshot({ path: `${__dirname}/frames/c4_${n}.png` });
  const chatScroll = (dy) => page.evaluate((dy) => { const el = [...document.querySelectorAll("*")].find((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 40 && e.querySelector(".md")); (el || document.scrollingElement).scrollBy({ top: dy, behavior: "smooth" }); }, dy);
  const show = async (loc, dy = -60) => { const el = page.locator(loc).last(); if (!(await el.count())) { console.log("not found", loc); return false; } await el.evaluate((e, dy) => { let p = e.parentElement; while (p && !(/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight)) p = p.parentElement; const sc = p || document.scrollingElement; sc.scrollTo({ top: e.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop + dy, behavior: "smooth" }); }, dy); await sleep(1100); return true; };
  const ask = async (q, label) => {
    const n0 = await page.locator(".md").count();
    r.mark(label + "_type"); await r.type("textarea", q, 20);
    r.mark(label + "_ask"); await page.keyboard.press("Enter"); await sleep(1300);
    await r.aiWait(() => page.waitForFunction((n) => document.querySelectorAll(".md").length > n && !document.querySelector("ol[role=status]"), n0, { timeout: 300000 }), "AI analyst working");
    r.mark(label + "_answer"); await sleep(1200);
  };
  try {
    r.mark("start"); await sleep(1200);
    await ask(Q2, "q2"); await shot("q2_answer");
    for (let k = 0; k < 6; k++) { r.mark("q2_scroll_" + k); await chatScroll(300); await sleep(1500); await shot("q2_" + k); }
    await ask(Q3, "q3"); await shot("q3_answer");
    for (let k = 0; k < 5; k++) { r.mark("q3_scroll_" + k); await chatScroll(300); await sleep(1500); await shot("q3_" + k); }
    r.mark("decide");
    await show("button:has-text('Make this the award decision')", -420);
    await r.click(page.locator("button:has-text('Make this the award decision')").last()); await sleep(1000);
    await shot("dialog");
    r.mark("reason");
    await r.type(page.locator("[role=dialog] textarea").first(), REASON, 12);
    await sleep(600); await shot("reason");
    r.mark("record");
    await r.click(page.locator("[role=dialog] button:has-text('Record')").last());
    await page.waitForURL(/award/, { timeout: 30000 }).catch(() => {});
    await sleep(2500); await r.overlay();
    r.mark("award"); await shot("award");
    for (let k = 0; k < 6; k++) { r.mark("award_scroll_" + k); await page.evaluate(() => window.scrollBy({ top: 320, behavior: "smooth" })); await sleep(1500); await shot("award_" + k); }
    r.mark("award_top"); await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" })); await sleep(1200);
    r.mark("submit");
    await r.click(page.locator("button:has-text('Submit for approval')").first()); await sleep(2500);
    await shot("submitted");
    r.mark("end"); await sleep(1000);
    fs.writeFileSync(`${__dirname}/frames/c4_text.txt`, await page.evaluate(() => document.querySelector("main")?.innerText || ""));
  } catch (e) { console.error("failed", e.message); await shot("error"); }
  await r.stop();
  await browser.close();
})();
