// node render_cards.cjs <html> <outdir> <t0> <t1> [fps]   or   node render_cards.cjs <html> <outdir> --stills t1,t2,...
const { chromium } = require("playwright");
const fs = require("fs");
(async () => {
  const [html, out, a, b, fpsArg] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const br = await chromium.launch(); const p = await br.newPage({ viewport: { width: 1920, height: 1080 } });
  await p.goto("file://" + require("path").resolve(html)); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
  if (a === "--stills") { for (const t of b.split(",")) { await p.evaluate((t) => setT(t), Number(t)); await p.screenshot({ path: `${out}/still_${t}.png` }); } }
  else { const fps = Number(fpsArg || 30); const n = Math.round((Number(b) - Number(a)) * fps); for (let k = 0; k < n; k++) { await p.evaluate((t) => setT(t), Number(a) + k / fps); await p.screenshot({ path: `${out}/${String(k).padStart(5, "0")}.jpg`, type: "jpeg", quality: 94 }); } }
  await br.close();
})();
