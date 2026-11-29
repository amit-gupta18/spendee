// Renders pitch-deck.html to pitch-deck.pdf (text stays selectable, which is how judges read it).
// Needs Playwright: npx playwright install chromium
const { chromium } = require("playwright");
const path = require("node:path");
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto("file://" + path.join(__dirname, "pitch-deck.html"));
  await page.pdf({ path: path.join(__dirname, "pitch-deck.pdf"), width: "1280px", height: "720px", printBackground: true });
  await browser.close();
  console.log("wrote docs/pitch-deck.pdf");
})();
