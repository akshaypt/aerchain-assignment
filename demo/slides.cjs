const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  await p.goto("file:///home/user/aerchain-rfx/demo/build/slides.html"); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(800);
  const names = ["title", "problem", "tests1", "tests2", "close"];
  const els = await p.$$(".s"); for (let i = 0; i < els.length; i++) await els[i].screenshot({ path: `/home/user/aerchain-rfx/demo/build/slide_${names[i]}.png` });
  await b.close();
})();
