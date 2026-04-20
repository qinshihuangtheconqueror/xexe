const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());
const fs = require('fs');

(async () => {
    const browser = await puppeteer.launch({ headless: true });
    const page = await browser.newPage();
    let gotData = false;

    page.on('response', async res => {
        if (res.url().includes('api') && res.url().includes('showroom')) {
            try {
                let j = await res.json();
                console.log("VINFAST XHR:", res.url());
                fs.writeFileSync('vinfast_api.json', JSON.stringify(j, null, 2));
                gotData = true;
            } catch (e) { }
        }
    });

    console.log("=> Bypassing Vinfast Cloudflare with Stealth...");
    try {
        await page.goto('https://vinfastauto.com/vn_vi/tim-kiem-showroom-tram-sac', { waitUntil: 'networkidle2', timeout: 60000 });

        if (!gotData) {
            // Có thể Vinfast chèn cứng vào HTML __NEXT_DATA__ hoặc __INITIAL_STATE__
            const html = await page.content();
            fs.writeFileSync('vinfast_stealth.html', html);
            console.log("Saved vinfast_stealth.html to analyze.");
        }
    } catch (e) {
        console.log("Error:", e);
    }

    await browser.close();
})();
