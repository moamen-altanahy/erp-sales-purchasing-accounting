// Records a short screen video of a live deployment with real clicks.
//   BASE=https://app.example.com OUT=/tmp/demo.webm node scripts/record-demo.mjs
// Needs: npm i playwright && npx playwright install chromium
// Then: ffmpeg -i demo.webm -c:v libx264 -pix_fmt yuv420p -crf 26 -movflags +faststart demo.mp4
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://127.0.0.1:5173';
const OUT = process.env.OUT || '/tmp/demo.webm';
const EMAIL = process.env.DEMO_EMAIL || 'admin@erp.local';
const PASSWORD = process.env.DEMO_PASSWORD || 'Admin@123';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: '/tmp/vid-raw', size: { width: 1280, height: 720 } } });
const page = await context.newPage();

await page.goto(BASE, { waitUntil: 'networkidle' });
await pause(1800);

// Sign in, then walk the pages a reviewer would want to see.
const email = page.locator('input[type=email], input[name=email]').first();
if (await email.count()) {
    await email.click();
    await email.fill(EMAIL);
    const pw = page.locator('input[type=password]').first();
    await pw.click();
    await pw.fill(PASSWORD);
    await pause(400);
    await page.locator('button[type=submit], button:has-text("تسجيل")').first().click();
    await page.waitForLoadState('networkidle');
    await pause(2600);
}

for (const path of ['/invoices', '/reports', '/status', '/docs']) {
    await page.goto(BASE + path, { waitUntil: 'networkidle' }).catch(() => {});
    await pause(2600);
}

await context.close();
await browser.close();

const fs = await import('node:fs');
const files = fs.readdirSync('/tmp/vid-raw').filter((f) => f.endsWith('.webm')).sort();
if (!files.length) {
    console.error('no video produced');
    process.exit(1);
}
fs.copyFileSync(`/tmp/vid-raw/${files[files.length - 1]}`, OUT);
console.log(OUT);
