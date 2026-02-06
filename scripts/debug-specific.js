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

  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(3000);

  const result = await page.evaluate((targetId) => {
    const articles = document.querySelectorAll('article[data-testid="tweet"]');
    const results = [];

    for (let i = 0; i < articles.length; i++) {
      const article = articles[i];

      // Find all links and their hrefs
      const allLinks = Array.from(article.querySelectorAll('a'));
      const linkDetails = allLinks.map(a => ({
        href: a.getAttribute('href'),
        hasTime: !!a.querySelector('time'),
        timeText: a.querySelector('time')?.innerText || null
      }));

      // Find link with time
      const linkWithTime = allLinks.find(a => a.querySelector('time'));
      const href = linkWithTime ? linkWithTime.getAttribute('href') : null;
      const articleTweetId = href?.match(/status\/(\d+)/)?.[1];

      // Get user name
      const userEl = article.querySelector('[data-testid="User-Name"]');
      const userText = userEl ? userEl.innerText.substring(0, 50) : 'NONE';

      // Get text
      const textEl = article.querySelector('[data-testid="tweetText"]');
      const textPreview = textEl ? textEl.innerText.substring(0, 50) : 'NONE';

      results.push({
        index: i,
        href,
        articleTweetId,
        matches: articleTweetId === targetId,
        userText,
        textPreview,
        linkDetails: linkDetails.slice(0, 5) // First 5 links
      });
    }

    return {
      articleCount: articles.length,
      targetId,
      articles: results
    };
  }, targetTweetId);

  console.log(`Articles found: ${result.articleCount}`);
  console.log(`Target ID: ${result.targetId}`);

  for (const art of result.articles) {
    console.log(`\n--- Article ${art.index} ---`);
    console.log(`  href: ${art.href}`);
    console.log(`  articleTweetId: ${art.articleTweetId}`);
    console.log(`  MATCHES: ${art.matches}`);
    console.log(`  user: ${art.userText}`);
    console.log(`  text: ${art.textPreview}`);
    console.log(`  links: ${JSON.stringify(art.linkDetails)}`);
  }

  return result;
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
      console.error(`Error with ${url}:`, e.message);
    }
  }

  await browser.close();
  console.log('\nDone');
})();
