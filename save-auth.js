/**
 * 로그인 세션 저장.
 * 브라우저에서 직접 로그인 후 Enter → storage/auth.json 생성
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const BASE = process.env.DOORAY_BASE || 'https://snu.gov-dooray.com';
const OUT = path.join(__dirname, 'storage', 'auth.json');

async function main() {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${BASE}/messenger?pt=c`, { waitUntil: 'domcontentloaded' });

  console.log('브라우저에서 로그인 완료한 뒤 이 터미널에서 Enter...');
  await new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question('', () => {
      rl.close();
      resolve();
    });
  });

  await context.storageState({ path: OUT });
  console.log(`saved: ${OUT}`);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
