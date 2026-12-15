(async () => {
const { chromium } = require('playwright');
const fs = require('fs');

const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2 });
for (const j of jobs) {
  await page.goto('file://' + j.html);
  await page.evaluate(() => document.fonts.ready);
  if (j.kind === 'pdf') {
    await page.pdf({ path: j.out, format: 'A4', printBackground: true, margin: { top: 0, bottom: 0, left: 0, right: 0 } });
  } else {
    if (j.blur_selector) {
      await page.$eval(j.blur_selector, (el) => { el.style.filter = 'blur(3.2px)'; el.style.display = 'inline-block'; });
    }
    const el = await page.$(j.selector);
    await el.screenshot({ path: j.out });
  }
  console.log('ok', j.out);
}
await browser.close();
})();
