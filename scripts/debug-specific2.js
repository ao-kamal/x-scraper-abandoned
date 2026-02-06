const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const urls = [
  "https://x.com/corbin_braun/status/1996989332301963528",
  "https://x.com/DejaRu22/status/2006579205535092891",
  "https://x.com/CEOLandshark/status/2002700601038434379"
];

const COOKIES_PATH = path.join(__dirname, '..', 'cookies.json');

async function debugUrl(page, url) {
  const targetTweetId = url.match(/\/status\/(\d+)/)?.[1];
  console.log(`\n========== ${targetTweetId} ==========`);

  try {
    // Use domcontentloaded instead of networkidle
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(5000);

    // Take a screenshot
    const screenshotPath = path.join(__dirname, '..', 'debug-screenshot-' + targetTweetId + '.png');
    await page.screenshot({ path: screenshotPath, fullPage: true });
    console.log(`Screenshot saved: ${screenshotPath}`);

    const result = await page.evaluate((targetId) => {
      // Try multiple selectors for articles
      const selectors = [
        'article[data-testid="tweet"]',
        'article',
        '[data-testid="cellInnerDiv"] article'
      ];

      let articles = [];
      let usedSelector = '';

      for (const selector of selectors) {
        articles = document.querySelectorAll(selector);
        if (articles.length > 0) {
          usedSelector = selector;
          break;
        }
      }

      // Get HTML structure sample
      const bodySample = document.body ? document.body.innerHTML.substring(0, 2000) : 'NO BODY';

      const results = [];

      for (let i = 0; i < Math.min(articles.length, 5); i++) {
        const article = articles[i];

        // Find all links
        const allLinks = Array.from(article.querySelectorAll('a'));
        const linkWithTime = allLinks.find(a => a.querySelector('time'));
        const href = linkWithTime ? linkWithTime.getAttribute('href') : null;
        const articleTweetId = href?.match(/status\/(\d+)/)?.[1];

        // Get user name
        const userEl = article.querySelector('[data-testid="User-Name"]');
        const userText = userEl ? userEl.innerText.substring(0, 50) : 'NONE';

        // Get text - try multiple selectors
        let textEl = article.querySelector('[data-testid="tweetText"]');
        if (!textEl) textEl = article.querySelector('[data-testid="wrapperView"]');
        const textPreview = textEl ? textEl.innerText.substring(0, 50) : 'NONE';

        // Check for time element
        const timeEl = article.querySelector('time');

        results.push({
          index: i,
          href,
          articleTweetId,
          matches: articleTweetId === targetId,
          userText,
          textPreview,
          hasTime: !!timeEl,
          timeDatetime: timeEl ? timeEl.getAttribute('datetime') : null
        });
      }

      return {
        articleCount: articles.length,
        usedSelector,
        targetId,
        bodySample,
        articles: results
      };
    }, targetTweetId);

    console.log(`Articles found: ${result.articleCount}`);
    console.log(`Used selector: ${result.usedSelector}`);
    console.log(`Target ID: ${result.targetId}`);

    for (const art of result.articles) {
      console.log(`\n--- Article ${art.index} ---`);
      console.log(`  href: ${art.href}`);
      console.log(`  articleTweetId: ${art.articleTweetId}`);
      console.log(`  MATCHES: ${art.matches}`);
      console.log(`  user: ${art.userText}`);
      console.log(`  text: ${art.textPreview}`);
      console.log(`  hasTime: ${art.hasTime}`);
      console.log(`  timeDatetime: ${art.timeDatetime}`);
    }

    return result;
  } catch (e) {
    console.error(`Error: ${e.message}`);
    // Try to get page content anyway
    try {
      const html = await page.content();
      console.log(`Page HTML length: ${html.length}`);
      console.log(`HTML sample: ${html.substring(0, 1000)}`);
    } catch (e2) {
      console.error('Could not get page content');
    }
    throw e;
  }
}

(async () => {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();

  // Load cookies
  if (fs.existsSync(COOKIES_PATH)) {
    const cookies = JSON.parse(fs.readFileSync(COOKIES_PATH, 'utf-8'));
    await context.addCookies(cookies);
    console.log('Loaded cookies');
  }

  const page = await context.newPage();

  for (const url of urls) {
    try {
      await debugUrl(page, url);
    } catch (e) {
      console.error(`Failed: ${url}`);
    }
  }

  await browser.close();
  console.log('\nDone');
})();
