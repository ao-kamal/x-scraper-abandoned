/**
 * Count unique tweet IDs from investigation output
 */

// Parse the output and extract unique tweet IDs
const output = `
Sample oldest: https://x.com/BillAckman/status/1989793183698714946, https://x.com/CharleyVert/status/1982214884197892428, https://x.com/DeanFiacco/status/1972373566965637433/photo/1
Sample newest: https://x.com/termsheetinator/status/2019431280702812186/photo/1, https://x.com/termsheetinator/status/2019431280702812186/photo/2, https://x.com/termsheetinator/status/2019431280702812186/photo/3
`;

// The investigation logged 912 URLs but many are duplicates with /photo/N suffixes
// Let me trace through what the discovery script actually collects

import { connect } from "@/client.js";

async function countUnique() {
  const client = await connect();
  const page = await client.page("count");

  console.log("Checking what extractLinksFromPage actually collects...\n");
  await page.goto("https://x.com/termsheetinator", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(3000);

  const uniqueIds = new Set<string>();
  let scrollCount = 0;

  while (scrollCount < 50) {
    // Use the SAME logic as extractLinksFromPage
    const items = await page.evaluate(() => {
      const results: Array<{url: string, id: string}> = [];
      const seen = new Set<string>();

      document.querySelectorAll('article[data-testid="tweet"]').forEach((article) => {
        const timeLink = article.querySelector("time")?.closest("a");
        if (timeLink) {
          const href = (timeLink as HTMLAnchorElement).href;
          if (href && !seen.has(href)) {
            seen.add(href);
            const match = href.match(/status\/(\d+)/);
            if (match) {
              results.push({url: href, id: match[1]});
            }
          }
        }
      });

      return results;
    });

    const beforeCount = uniqueIds.size;
    items.forEach(item => uniqueIds.add(item.id));
    const newCount = uniqueIds.size - beforeCount;

    scrollCount++;

    if (newCount > 0 || scrollCount % 10 === 0) {
      console.log(`Scroll ${scrollCount}: +${newCount} new (total: ${uniqueIds.size})`);
    }

    // Scroll
    await page.evaluate(() => window.scrollBy(0, window.innerHeight * 2));
    await page.waitForTimeout(1000);
  }

  console.log(`\n--- Final count ---`);
  console.log(`Unique tweet IDs: ${uniqueIds.size}`);
  console.log(`Profile says: 655 posts`);
  console.log(`Difference: ${655 - uniqueIds.size} (likely retweets not counted by X)`);

  await client.disconnect();
}

countUnique();
