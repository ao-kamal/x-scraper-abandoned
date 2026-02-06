const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const url = "https://x.com/corbin_braun/status/1996989332301963528";
const COOKIES_PATH = path.join(__dirname, '..', 'cookies.json');

async function debugCorbin() {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();

  // Load cookies
  if (fs.existsSync(COOKIES_PATH)) {
    const cookies = JSON.parse(fs.readFileSync(COOKIES_PATH, 'utf-8'));
    console.log(`Loaded ${cookies.length} cookies`);
    console.log('Cookie domains:', cookies.slice(0, 5).map(c => c.domain));
    await context.addCookies(cookies);
  }

  const page = await context.newPage();

  // Navigate and wait longer
  console.log('Navigating to:', url);
  await page.goto(url, { waitUntil: 'domcontentloaded' });

  // Wait longer for content
  console.log('Waiting for content to load...');
  await page.waitForTimeout(10000);

  // Check what we have
  const info = await page.evaluate(() => {
    const articles = document.querySelectorAll('article[data-testid="tweet"]');
    const allArticles = document.querySelectorAll('article');

    // Check for any loading indicators
    const spinners = document.querySelectorAll('[role="progressbar"], .r-1p0dtai, svg circle');

    // Check URL
    const currentUrl = window.location.href;

    // Check for login prompts
    const loginButtons = document.querySelectorAll('a[href="/login"], button:contains("Log in")');

    return {
      articleCount: articles.length,
      allArticleCount: allArticles.length,
      spinnerCount: spinners.length,
      currentUrl,
      bodyTextSample: document.body ? document.body.innerText.substring(0, 200) : 'NO BODY'
    };
  });

  console.log('Page info:', info);

  // Take screenshot
  await page.screenshot({ path: path.join(__dirname, '..', 'debug-corbin.png'), fullPage: true });
  console.log('Screenshot saved');

  await browser.close();
}

debugCorbin().catch(console.error);
