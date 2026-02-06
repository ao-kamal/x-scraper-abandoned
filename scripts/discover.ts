/**
 * Discovery Script
 *
 * Scrolls through @termsheetinator timeline and collects all content URLs.
 * Uses tested RateLimiter and ResumeManager modules for reliability.
 *
 * Usage:
 *   cd ~/.claude/skills/dev-browser && npx tsx ~/Documents/termsheetinator-archive/scripts/discover.ts
 */

import { connect } from "@/client.js";
import * as fs from "fs";
import * as path from "path";

// Import tested modules
const { RateLimiter } = require("../src/rate-limiter.js");

const USERNAME = "termsheetinator";
const OUTPUT_DIR = "C:/Users/USER/Documents/termsheetinator-archive";
const MAX_EMPTY_SCROLLS = 100; // Increased for X's virtualization
const MAX_STUCK_SCROLLS = 5;   // More attempts before recovery scroll

async function checkForErrors(page: any): Promise<string | null> {
  return await page.evaluate(() => {
    const bodyText = document.body?.innerText?.toLowerCase() || '';
    // X error detection - only check for actual blocking conditions
    const possibleErrors = [
      { term: 'something went wrong', message: 'Error page' },
      { term: 'no posts yet', message: 'No posts found' },
    ];

    for (const error of possibleErrors) {
      if (bodyText.includes(error.term)) {
        return error.message;
      }
    }

    // Check for retry button - look specifically in error/main content areas
    const mainContent = document.querySelector('main, [role="main"], .container');
    if (mainContent) {
      const retryBtn = mainContent.querySelector('button');
      if (retryBtn && retryBtn.textContent?.includes('Retry')) return 'Retry button visible';
    }

    return null;
  });
}

interface DiscoveredItem {
  url: string;
  type: "tweet" | "article" | "retweet" | "unknown";
  discoveredAt: string;
}

async function extractLinksFromPage(page: any): Promise<DiscoveredItem[]> {
  return await page.evaluate(() => {
    const items: DiscoveredItem[] = [];
    const seen = new Set<string>();

    const articles = document.querySelectorAll('article[data-testid="tweet"]');

    articles.forEach((article) => {
      const timeLink = article.querySelector("time")?.closest("a");
      if (timeLink) {
        const href = (timeLink as HTMLAnchorElement).href;
        if (href && !seen.has(href)) {
          seen.add(href);

          let type: DiscoveredItem["type"] = "tweet";

          // Check for article (long-form) content
          const articleCover = article.querySelector('[data-testid="article-cover-image"]');
          if (articleCover) {
            type = "article";
          }

          const socialContext = article.querySelector(
            '[data-testid="socialContext"]'
          );
          if (socialContext) {
            const text = socialContext.textContent?.toLowerCase() || "";
            if (text.includes("reposted") || text.includes("retweeted")) {
              type = "retweet";
            }
          }

          items.push({
            url: href,
            type,
            discoveredAt: new Date().toISOString(),
          });
        }
      }

    });

    return items;
  });
}

async function runDiscovery() {
  console.log("🔍 Starting discovery phase...\n");

  // Initialize rate limiter
  const discoveredFile = path.join(OUTPUT_DIR, "discovered-urls.json");

  const rateLimiter = new RateLimiter({
    minDelay: 2000,
    maxDelay: 3000,
    scrollDelay: 1500,
  });

  const client = await connect();
  const page = await client.page("discovery");

  let scrollCount = 0;
  const seenUrls = new Set<string>();
  const discoveredItems: DiscoveredItem[] = [];


  // Load previously discovered URLs if resuming
  try {
    if (fs.existsSync(discoveredFile)) {
      const data = JSON.parse(fs.readFileSync(discoveredFile, "utf-8"));
      if (data.items) {
        data.items.forEach((item: DiscoveredItem) => {
          seenUrls.add(item.url);
          discoveredItems.push(item);
        });
        console.log(`Resuming: ${seenUrls.size} URLs already discovered\n`);
      }
    }
  } catch (e) {
    console.log("Starting fresh discovery\n");
  }

  try {
    console.log(`Navigating to @${USERNAME} profile...`);

    // Robust page load with retry
    let loadRetries = 0;
    let timelineLoaded = false;

    while (loadRetries < 3 && !timelineLoaded) {
      try {
        await rateLimiter.execute(async () => {
          await page.goto(`https://x.com/${USERNAME}`, {
            waitUntil: "domcontentloaded",
          });
        });

        // Wait for timeline to hydrate using polling (like extract script)
        await page.waitForFunction(
          () => document.querySelectorAll('article[data-testid="tweet"]').length > 0,
          { timeout: 10000, polling: 100 }
        );

        timelineLoaded = true;
      } catch (e) {
        loadRetries++;
        console.log(`  ⚠️ Load attempt ${loadRetries} failed, retrying...`);

        // Check for specific errors
        const error = await checkForErrors(page);
        if (error) {
          console.log(`  🚨 ${error}`);
          if (error.includes('Login')) {
            throw new Error('Login wall detected - cannot proceed');
          }
        }

        if (loadRetries < 3) {
          await page.reload({ waitUntil: "domcontentloaded" });
          await rateLimiter.sleep(3000);
        }
      }
    }

    if (!timelineLoaded) {
      throw new Error('Failed to load timeline after 3 attempts');
    }

    console.log(`  ✓ Timeline loaded\n`);

    // Give media a moment to render
    await page.waitForTimeout(500);

    console.log("Starting scroll collection...\n");

    // Aggressive scrolling like investigation script
    // X virtualizes content - only ~8-15 articles in DOM at once
    // We must scroll persistently to load all 600+ tweets
    let lastScrollY = 0;
    let stuckCount = 0;

    while (scrollCount < 300) {  // Max 300 scrolls (~600 tweets worth)
      // Check for hard errors (very rare on X)
      const error = await checkForErrors(page);
      if (error) {
        console.log(`  🚨 ${error}`);
        if (error.includes('No posts')) {
          console.log('  🛑 End of timeline');
          break;
        }
        // Continue past other transient errors
      }

      // Extract and collect URLs from current viewport
      const newItems = await extractLinksFromPage(page);
      let newCount = 0;

      for (const item of newItems) {
        if (!seenUrls.has(item.url)) {
          seenUrls.add(item.url);
          discoveredItems.push(item);
          newCount++;
        }
      }

      scrollCount++;

      // Log progress
      if (newCount > 0) {
        console.log(
          `Scroll ${scrollCount}: +${newCount} new items (total: ${discoveredItems.length})`
        );
      } else if (scrollCount % 10 === 0) {
        console.log(
          `Scroll ${scrollCount}: scanning... (total: ${discoveredItems.length})`
        );
      }

      // Scroll down - wait longer for X to lazy-load content
      await page.evaluate(() => window.scrollBy(0, window.innerHeight * 2));
      await page.waitForTimeout(1500);

      // Check if we're actually moving (only after first successful scroll)
      const currentScrollY = await page.evaluate(() => window.scrollY);
      if (currentScrollY > lastScrollY) {
        // We're moving - reset stuck counter and update position
        stuckCount = 0;
        lastScrollY = currentScrollY;
      } else if (lastScrollY > 0) {
        // Not moving AND we've moved before - might be stuck
        stuckCount++;
        if (stuckCount >= 5) {
          console.log(`  🛑 Can't scroll further (stuck at ${currentScrollY}px)`);
          break;
        }
      }
      // If lastScrollY is 0 and we haven't moved yet, don't count as stuck (initial load)

      // Save progress periodically
      if (scrollCount % 10 === 0) {
        fs.writeFileSync(
          discoveredFile,
          JSON.stringify(
            {
              username: USERNAME,
              startedAt: new Date().toISOString(),
              scrollCount,
              items: discoveredItems,
            },
            null,
            2
          )
        );
        console.log(`  💾 Saved progress`);
      }
    }

    // Final save
    const finalState = {
      username: USERNAME,
      startedAt: new Date().toISOString(),
      completed: true,
      scrollCount,
      items: discoveredItems,
    };
    fs.writeFileSync(discoveredFile, JSON.stringify(finalState, null, 2));

    console.log(`\n✅ Discovery complete!`);
    console.log(`  Total items: ${discoveredItems.length}`);
    console.log(`  Total scrolls: ${scrollCount}`);
    console.log(`  Saved to: ${discoveredFile}\n`);

    const tweets = discoveredItems.filter((i) => i.type === "tweet").length;
    const retweets = discoveredItems.filter((i) => i.type === "retweet").length;
    const articles = discoveredItems.filter((i) => i.type === "article").length;

    console.log("Content breakdown:");
    console.log(`  Tweets: ${tweets}`);
    console.log(`  Retweets: ${retweets}`);
    console.log(`  Articles: ${articles}`);
    console.log("\nNext step: Run extraction script\n");

    await client.disconnect();
    return finalState;
  } catch (error) {
    console.error("\n❌ Discovery failed:", error);

    // Save progress on error - maintain consistent format with full objects
    const errorState = {
      username: USERNAME,
      scrollCount,
      items: discoveredItems.length > 0 ? discoveredItems : Array.from(seenUrls).map((url) => ({ url, type: "tweet" as const, discoveredAt: new Date().toISOString() })),
      error: error.message,
    };
    fs.writeFileSync(discoveredFile, JSON.stringify(errorState, null, 2));
    console.log("Progress saved - you can resume later\n");

    await client.disconnect();
    process.exit(1);
  }
}

if (require.main === module) {
  runDiscovery();
}

export { runDiscovery };
