const { chromium } = require('playwright');
const fs = require('fs');

async function scrapeDetech(browser) {
    const page = await browser.newPage();
    console.log("=> Scraping DetechMotor...");
    await page.goto('https://detechmotor.com.vn/vi/he-thong-dai-ly', { waitUntil: 'domcontentloaded' });

    const dealers = await page.$$eval('.item-showroom, .store-item, .box-address, .agency-item', items => {
        return items.map(i => i.innerText.trim()).filter(t => t.length > 10);
    });

    console.log(`Detech: Found ${dealers.length} dealers on main page.`);
    return dealers;
}
(async () => {
    const browser = await chromium.launch();
    const data = await scrapeDetech(browser);
    if (data.length < 5) console.log("Can't find typical classes. Need better selectors for Detech.");
    await browser.close();
})();
