/**
 * Extended investigation - how many tweets can we actually discover?
 */

import { connect } from "@/client.js";

async function investigate() {
  const client = await connect();
  const page = await client.page("investigate");

  console.log("Navigating to @termsheetinator...\n");
  await page.goto("https://x.com/termsheetinator", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(3000);

  const totalUniqueUrls = new Set<string>();
  let scrollCount = 0;
  let emptyScrollCount = 0;
  const MAX_EMPTY = 20; // More lenient

  console.log("--- Extended scrolling ---");

  while (emptyScrollCount < MAX_EMPTY && scrollCount < 200) {
    // Get current URLs before scroll
    const urls = await page.evaluate(() => {
      const links: string[] = [];
      document.querySelectorAll('article[data-testid="tweet"] a[href*="/status/"]').forEach(a => {
        const href = (a as HTMLAnchorElement).href;
        if (href && !links.includes(href)) links.push(href);
      });
      return links;
    });

    const beforeCount = totalUniqueUrls.size;
    urls.forEach(url => totalUniqueUrls.add(url));
    const newCount = totalUniqueUrls.size - beforeCount;

    scrollCount++;

    if (newCount > 0) {
      console.log(`Scroll ${scrollCount}: +${newCount} new (total: ${totalUniqueUrls.size})`);
      emptyScrollCount = 0;
    } else {
      emptyScrollCount++;
      if (scrollCount % 10 === 0) {
        console.log(`Scroll ${scrollCount}: no new (${emptyScrollCount}/${MAX_EMPTY} empty)`);
      }
    }

    // Scroll
    await page.evaluate(() => window.scrollBy(0, window.innerHeight * 1.5));
    await page.waitForTimeout(1000);

    // Check for actual end indicators
    const bodyText = await page.evaluate(() => document.body.innerText);
    if (bodyText.includes("You're all caught up") || bodyText.includes("No more posts")) {
      console.log("\n🛑 End of timeline text detected!");
      break;
    }
  }

  console.log(`\n--- Final Summary ---`);
  console.log(`Total unique URLs collected: ${totalUniqueUrls.size}`);
  console.log(`Total scrolls: ${scrollCount}`);

  // Show sample of oldest/newest
  const sortedUrls = Array.from(totalUniqueUrls).sort();
  console.log(`\nSample oldest: ${sortedUrls.slice(0, 3).join(', ')}`);
  console.log(`Sample newest: ${sortedUrls.slice(-3).join(', ')}`);

  // Convert tweet IDs to dates
  console.log('\n--- Tweet date range ---');
  const oldestId = sortedUrls[0].match(/status\/(\d+)/)?.[1];
  const newestId = sortedUrls[sortedUrls.length - 1].match(/status\/(\d+)/)?.[1];
  if (oldestId && newestId) {
    const oldestTs = (BigInt(oldestId) >> 22n) + 1288834974657n;
    const newestTs = (BigInt(newestId) >> 22n) + 1288834974657n;
    console.log(`Oldest: ${new Date(Number(oldestTs)).toISOString()}`);
    console.log(`Newest: ${new Date(Number(newestTs)).toISOString()}`);
  }

  await client.disconnect();
}

investigate();
