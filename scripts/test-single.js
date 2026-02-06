const { extractTweet } = require('./extract.ts');
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const COOKIES_PATH = path.join(__dirname, '..', 'cookies.json');

// Test the 2 URLs that loaded successfully
const urls = [
  "https://x.com/DejaRu22/status/2006579205535092891",
  "https://x.com/CEOLandshark/status/2002700601038434379"
];

(async () => {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();

  if (fs.existsSync(COOKIES_PATH)) {
    const cookies = JSON.parse(fs.readFileSync(COOKIES_PATH, 'utf-8'));
    await context.addCookies(cookies);
    console.log('Loaded cookies');
  }

  const page = await context.newPage();

  for (const url of urls) {
    console.log(`\n======== Testing: ${url} ========`);
    try {
      const result = await extractTweet(page, url);
      if (result) {
        console.log('SUCCESS!');
        console.log(`  ID: ${result.id}`);
        console.log(`  Type: ${result.type}`);
        console.log(`  Author: ${result.username}`);
        console.log(`  Text: ${result.text?.substring(0, 60)}...`);
        console.log(`  Word Count: ${result.wordCount}`);
        console.log(`  Has Space: ${result.hasSpace || false}`);
        console.log(`  Has Poll: ${result.hasPoll || false}`);
      } else {
        console.log('FAILED: extractTweet returned null');
      }
    } catch (e) {
      console.error('ERROR:', e.message);
    }
  }

  await browser.close();
})();
