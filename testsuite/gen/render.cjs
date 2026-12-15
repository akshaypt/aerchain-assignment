// Renders the generator's HTML jobs to PDF or PNG with the pre-installed Chromium.
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  for (const j of jobs) {
    if (!j.html) continue;
    await page.goto('file://' + j.html);
    await page.evaluate(() => document.fonts.ready);
    if (j.kind === 'pdf') await page.pdf({ path: j.out, format: 'A4', printBackground: true, margin: { top: 0, bottom: 0, left: 0, right: 0 } });
    else await (await page.$(j.selector)).screenshot({ path: j.out });
  }
  await browser.close();
  console.log('rendered', jobs.length);
})();
