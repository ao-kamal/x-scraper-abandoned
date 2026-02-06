/**
 * Investigation script to understand X timeline behavior
 */

import { connect } from "@/client.js";

async function investigate() {
  const client = await connect();
  const page = await client.page("investigate");

  console.log("Navigating to @termsheetinator...\n");
  await page.goto("https://x.com/termsheetinator", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(3000);

  // Check initial state
  let initialCount = await page.locator('article[data-testid="tweet"]').count();
  console.log(`Initial articles visible: ${initialCount}`);

  // Check for "caught up" text initially
  const hasCaughtUpInitially = await page.evaluate(() =>
    document.body.innerText.toLowerCase().includes("you're all caught up")
  );
  console.log(`Initial "caught up" visible: ${hasCaughtUpInitially}`);

  // Scroll many times and track what happens
  console.log("\n--- Scrolling investigation ---");
  let lastTweetCount = initialCount;
  let totalUniqueUrls = new Set<string>();

  for (let i = 0; i < 20; i++) {
    // Get current URLs before scroll
    const urls = await page.evaluate(() => {
      const links: string[] = [];
      document.querySelectorAll('article[data-testid="tweet"] a[href*="/status/"]').forEach(a => {
        const href = (a as HTMLAnchorElement).href;
        if (href && !links.includes(href)) links.push(href);
      });
      return links;
    });
    urls.forEach(url => totalUniqueUrls.add(url));

    // Scroll
    await page.evaluate(() => window.scrollBy(0, window.innerHeight * 2));
    await page.waitForTimeout(1500);

    // Check state after scroll
    const currentCount = await page.locator('article[data-testid="tweet"]').count();
    const scrollY = await page.evaluate(() => window.scrollY);
    const hasCaughtUp = await page.evaluate(() =>
      document.body.innerText.toLowerCase().includes("you're all caught up")
    );

    const newCount = currentCount - lastTweetCount;
    console.log(`Scroll ${i+1}: ${currentCount} articles (${newCount > 0 ? '+' : ''}${newCount}), scrollY: ${Math.round(scrollY)}, caughtUp: ${hasCaughtUp}, unique URLs: ${totalUniqueUrls.size}`);

    lastTweetCount = currentCount;

    // Check if we're at "caught up" multiple times in a row
    if (hasCaughtUp && i > 5) {
      console.log("\n⚠️ 'Caught up' detected - this may be blocking further content loading");
    }
  }

  console.log(`\n--- Summary ---`);
  console.log(`Total unique URLs collected: ${totalUniqueUrls.size}`);
  console.log(`Final articles in DOM: ${lastTweetCount}`);

  // Show oldest and newest tweet IDs
  const sortedUrls = Array.from(totalUniqueUrls).sort();
  console.log(`\nOldest tweet: ${sortedUrls[0]}`);
  console.log(`Newest tweet: ${sortedUrls[sortedUrls.length - 1]}`);

  await client.disconnect();
}

investigate();
