/** Chunk 4 extra: the award page's audit trail (no AI calls).  node demo/v2/rec_chunk4b.cjs -> frames/chunk4b/ */
const { chromium } = require("playwright");
const { Rec, OVERLAY, sleep } = require("./rec_core.cjs");
const BASE = process.env.BASE || "http://localhost:3000";
(async () => {
  const browser = await chromium.launch({ args: ["--force-device-scale-factor=1.3333333"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.fill("#username", "aerchain"); await page.fill("input[type=password]", "aerchain@001"); await page.click("button[type=submit]"); await page.waitForURL(/events/);
  page.on("load", () => page.evaluate(OVERLAY).catch(() => {}));
  await page.goto(`${BASE}/events/rfq-2026-031/award`); await page.waitForSelector("text=Audit trail"); await sleep(2500);
  const el = page.getByText("Audit trail").first();
  const cdp = await ctx.newCDPSession(page);
  const r = new Rec(page, cdp, "chunk4b");
  await r.start();
  r.mark("top"); await sleep(2500);
  await page.screenshot({ path: `${__dirname}/frames/c4b_top.png` });
  r.mark("open_items");
  await page.getByText("Open items before purchase orders").first().evaluate((e) => window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 200, behavior: "smooth" }));
  await sleep(2200);
  await page.screenshot({ path: `${__dirname}/frames/c4b_open.png` });
  r.mark("to_audit");
  await el.evaluate((e) => window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 120 }));
  await sleep(800);
  r.mark("audit"); await sleep(1200); await r.point(el); await sleep(2500);
  await page.screenshot({ path: `${__dirname}/frames/c4b_audit.png` });
  r.mark("end"); await r.stop(); await browser.close();
})();
