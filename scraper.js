const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const config = require('./config.json');

const PROVINCES = [
    "Hà Nội", "Hồ Chí Minh", "Đà Nẵng", "Hải Phòng", "Cần Thơ", "An Giang", "Bà Rịa - Vũng Tàu",
    "Bắc Giang", "Bắc Kạn", "Bạc Liêu", "Bắc Ninh", "Bến Tre", "Bình Định", "Bình Dương",
    "Bình Phước", "Bình Thuận", "Cà Mau", "Cao Bằng", "Đắk Lắk", "Đắk Nông", "Điện Biên",
    "Đồng Nai", "Đồng Tháp", "Gia Lai", "Hà Giang", "Hà Nam", "Hà Tĩnh", "Hải Dương",
    "Hậu Giang", "Hòa Bình", "Hưng Yên", "Khánh Hòa", "Kiên Giang", "Kon Tum", "Lai Châu",
    "Lâm Đồng", "Lạng Sơn", "Lào Cai", "Long An", "Nam Định", "Nghệ An", "Ninh Bình",
    "Ninh Thuận", "Phú Thọ", "Quảng Bình", "Quảng Nam", "Quảng Ngãi", "Quảng Ninh",
    "Quảng Trị", "Sóc Trăng", "Sơn La", "Tây Ninh", "Thái Bình", "Thái Nguyên", "Thanh Hóa",
    "Thừa Thiên Huế", "Tiền Giang", "Trà Vinh", "Tuyên Quang", "Vĩnh Long", "Vĩnh Phúc", "Yên Bái"
];

async function scrapeAnbico(browser) {
    const page = await browser.newPage();
    console.log("\n⏳ Đang đi sâu vào ANBICO...");
    await page.goto('https://anbico.vn/branch/', { waitUntil: 'domcontentloaded', timeout: 60000 });

    const provinces = await page.$$eval('.menu-item-object-category-branch a', els =>
        els.map(a => ({ name: a.innerText.trim(), url: a.href }))
    );

    const uniqueProvinces = [];
    const seen = new Set();
    provinces.forEach(p => {
        if (!seen.has(p.name) && p.name !== 'Điểm bán hàng' && p.name !== 'Đại lý ủy quyền') {
            seen.add(p.name);
            uniqueProvinces.push(p);
        }
    });

    console.log(`[ANBICO]: Phát hiện ${uniqueProvinces.length} Tỉnh/Thành. Tiến hành quét...`);
    let allDealers = [];
    for (const p of uniqueProvinces) {
        await page.goto(p.url, { waitUntil: 'domcontentloaded' });
        const dealers = await page.$$eval('.branch-item', items => {
            return items.map(i => {
                let name = i.querySelector('h5') ? i.querySelector('h5').innerText : 'Đại lý Anbico';
                let addrs = Array.from(i.querySelectorAll('p')).map(p => p.innerText.replace(/\n/g, ' ').trim());
                return { name, addrs };
            });
        });
        dealers.forEach(d => {
            d.addrs.forEach(addr => {
                if (addr && !addr.includes('Tại ') && addr.length > 10) {
                    allDealers.push({ brand: 'ANBICO', province: p.name, name: d.name, address: addr });
                }
            });
        });
    }
    await page.close();
    return allDealers;
}

async function scrapeYadea(browser) {
    const page = await browser.newPage();
    console.log("\n⏳ Đang Đào Mỏ JSON Miner phân rã YADEA...");
    await page.goto('https://www.yadea.com.vn/cua-hang/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    const textBlob = await page.evaluate(() => document.body.innerText);
    const lines = textBlob.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    let dealers = [];
    for (let i = 0; i < lines.length; i++) {
        if (lines[i + 2] && /(0|84)+([0-9\s-]{8,15})\b/.test(lines[i + 2]) && lines[i].toLowerCase().includes('yadea')) {
            dealers.push({ brand: 'YADEA', province: 'Toàn quốc', name: lines[i], address: lines[i + 1], phone: lines[i + 2] });
        }
    }
    console.log(`[YADEA]: Quét thành công ${dealers.length} showroom.`);
    await page.close();
    return dealers;
}

async function scrapeGoogleMaps(browser, brand, prefix) {
    const page = await browser.newPage();
    console.log(`\n⏳ KHAI THÁC MAPS: Đang lùng sục ${brand} trên 63 tỉnh/thành...`);
    let allDealers = [];
    for (const p of PROVINCES) {
        const query = encodeURIComponent(`${prefix} ${p}`);
        await page.goto(`https://www.google.com/maps/search/${query}/`, { waitUntil: 'domcontentloaded' });

        await page.waitForTimeout(2000);
        const dealers = await page.evaluate(() => {
            let results = [];
            document.querySelectorAll('a[href*="https://www.google.com/maps/place/"]').forEach(item => {
                const ariaLabel = item.getAttribute('aria-label');
                if (ariaLabel) {
                    let text = item.parentElement.parentElement.innerText || '';
                    let lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
                    let address = lines.length > 2 ? lines.filter(l => l.includes('·')).join(', ') : lines.slice(1).join(', ');
                    results.push({ name: ariaLabel, address: address.replace(/·/g, '').trim() });
                }
            });
            return results;
        });

        process.stdout.write(`[${brand} - ${p}]: ${dealers.length} | `);
        dealers.forEach(d => {
            let isDuplicate = allDealers.some(existing => existing.name === d.name);
            const lowerName = d.name.toLowerCase();
            const lowerBrand = brand.toLowerCase();
            const isEspero = brand === 'DETECH' && lowerName.includes('espero');

            // Giảm rác tuyệt đối: Chỉ lấy nếu tên cửa hàng chứa Tên hãng, hoặc 'xe điện', 'đại lý', 'motor'
            if (!isDuplicate && (lowerName.includes(lowerBrand) || isEspero || lowerName.includes('xe điện') || lowerName.includes('xđ') || lowerName.includes('đại lý') || lowerName.includes('cửa hàng'))) {
                allDealers.push({ brand: brand, province: p, name: d.name, address: d.address });
            }
        });
    }
    console.log(`\n[${brand}]: Tổng cộng bóc được ${allDealers.length} địa điểm trên Google Maps.`);
    await page.close();
    return allDealers;
}

async function run() {
    console.log('🚀 Khởi động Máy Cào Dữ Liệu Liên Hợp Thần Tốc...');
    const browser = await chromium.launch({ headless: true });

    let db = [];

    // 2 Hãng đọc DOM / Text trực tiếp
    try { db = db.concat(await scrapeAnbico(browser)); } catch (e) { }
    try { db = db.concat(await scrapeYadea(browser)); } catch (e) { }

    // 3 Hãng quét qua Google Maps theo 63 Tỉnh Thành
    try { db = db.concat(await scrapeGoogleMaps(browser, 'VINFAST', 'Showroom Vinfast')); } catch (e) { }
    try { db = db.concat(await scrapeGoogleMaps(browser, 'DIBAO', 'Đại lý xe điện Dibao')); } catch (e) { }
    try { db = db.concat(await scrapeGoogleMaps(browser, 'DETECH', 'Đại lý xe điện Espero Detech')); } catch (e) { }

    await browser.close();

    const dataPath = path.join(__dirname, 'data.json');
    fs.writeFileSync(dataPath, JSON.stringify(db, null, 2));

    const jsPath = path.join(__dirname, 'data.js');
    fs.writeFileSync(jsPath, 'window.DEALER_DATA = ' + JSON.stringify(db, null, 2) + ';');

    console.log(`\n🎉 HOÀN TẤT TOÀN DIỆN! Tổng kết DB: ${db.length} Showroom.`);
}

run();
