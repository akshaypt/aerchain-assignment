/**
 * Chunk 2 app footage on the demo event (rfq-2026-031): replies in any format, what the AI extracted,
 * as quoted vs normalized, a per-kg price's calculation, and the blurred photo rate. No AI calls.
 *   node demo/v2/rec_chunk2.cjs  -> demo/v2/frames/chunk2/
 */
const { chromium } = require("playwright");
const { Rec, OVERLAY, sleep } = require("./rec_core.cjs");
const BASE = process.env.BASE || "http://localhost:3000";
const RFX = "rfq-2026-031";

(async () => {
  const browser = await chromium.launch({ args: ["--force-device-scale-factor=1.3333333"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.fill("#username", "aerchain"); await page.fill("input[type=password]", "aerchain@001"); await page.click("button[type=submit]"); await page.waitForURL(/events/);
  page.on("load", () => page.evaluate(OVERLAY).catch(() => {}));
  await page.goto(`${BASE}/events/${RFX}/responses`); await page.waitForSelector("text=Kesarwadi"); await sleep(2500);
  const cdp = await ctx.newCDPSession(page);
  const r = new Rec(page, cdp, "chunk2");
  await r.start();
  const shot = (n) => page.screenshot({ path: `${__dirname}/frames/c2_${n}.png` });
  try {
    r.mark("list"); await sleep(1500);
    for (const name of ["Deccan", "Zentrix", "Mekong", "Kesarwadi", "Indrayani"]) {
      r.mark("fmt_" + name);
      await r.point(page.locator(`tbody tr:has-text('${name}'):not(:has-text('Clarification')) td`).nth(3)); await sleep(900);
    }
    await shot("list");
    r.mark("open");
    await r.click(page.locator("tbody tr:has-text('Kesarwadi')").first()); await sleep(1500);
    await shot("sheet");
    const dlg = page.locator("[role=dialog]").last();
    const scrollTo = async (re) => { const el = dlg.getByText(re).first(); if (await el.count()) { await el.evaluate((e) => e.scrollIntoView({ block: "start", behavior: "smooth" })); await sleep(1300); } else console.log("not found", re); };
    r.mark("extracted"); await scrollTo(/What was extracted/); await r.point(dlg.getByText(/What was extracted/).first()); await sleep(1200);
    await shot("extracted");
    r.mark("ex_terms"); await scrollTo(/^Terms|Payment|Commercial terms/); await sleep(800);
    await shot("terms");
    r.mark("ex_questions"); await scrollTo(/Questionnaire/); await sleep(800);
    await shot("questions");
    r.mark("close"); await page.keyboard.press("Escape"); await sleep(600);

    r.mark("grid_nav");
    await page.goto(`${BASE}/events/${RFX}/analysis`); await page.waitForSelector("text=Normalized"); await sleep(2500);
    r.mark("as_quoted");
    await r.click("button:has-text('As quoted')"); await sleep(1200);
    await shot("as_quoted");
    for (const name of ["Deccan", "Mekong", "Indrayani"]) {
      r.mark("q_" + name);
      if (name === "Indrayani") { await page.evaluate(() => { const t = document.querySelector("table"); let e = t.parentElement; while (e && e.scrollWidth <= e.clientWidth) e = e.parentElement; if (e) e.scrollTo({ left: e.scrollWidth, behavior: "smooth" }); }); await sleep(900); }
      await r.point(page.locator(`th:has-text('${name}')`).first()); await sleep(1100);
      if (name === "Indrayani") await shot("as_quoted_kg");
    }
    await page.evaluate(() => { const t = document.querySelector("table"); let e = t.parentElement; while (e && e.scrollWidth <= e.clientWidth) e = e.parentElement; if (e) e.scrollTo({ left: 0, behavior: "smooth" }); }); await sleep(700);
    r.mark("normalized");
    await r.click("button:has-text('Normalized')"); await sleep(1500);
    await shot("normalized");
    await r.point("text=Lowest eligible"); await sleep(1500);
    r.mark("click_kg");
    await r.click(page.locator("button[aria-label^='Line 12']").nth(4)); await sleep(1400);
    await shot("kg_source");
    r.mark("kg_calc");
    await r.click("[role=tab]:has-text('Calculation')"); await sleep(1600);
    await shot("kg_calc");
    r.mark("kg_assume");
    const est = page.locator("[role=dialog]").last().getByText(/estimat|assum/i).first();
    if (await est.count()) await r.point(est); await sleep(2000);
    r.mark("close_kg"); await page.keyboard.press("Escape"); await sleep(700);
    r.mark("click_photo");
    await r.click(page.locator("button[aria-label^='Line 15']").nth(3)); await sleep(1000);
    await r.click("[role=tab]:has-text('Source')").catch(() => {});
    await page.waitForFunction(() => [...document.querySelectorAll("[role=dialog] img")].some((i) => i.naturalWidth > 0), null, { timeout: 20000 }).catch(() => {});
    await sleep(800);
    r.mark("photo_img");
    await page.locator("[role=dialog] img").first().evaluate((e) => e.scrollIntoView({ block: "center", behavior: "smooth" })).catch(() => {}); await sleep(2000);
    await shot("photo");
    r.mark("photo_flag");
    await r.click("[role=tab]:has-text('Summary')"); await sleep(1200);
    await shot("flag");
    const flag = page.locator("[role=dialog]").last().getByText(/confirm|review|held|excluded|not legible|unclear/i).first();
    if (await flag.count()) await r.point(flag);
    await sleep(3200);
    r.mark("end");
  } catch (e) { console.error("failed", e.message); await shot("error"); }
  await r.stop();
  await browser.close();
})();
