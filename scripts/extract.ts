/**
 * Extraction Script
 *
 * Extracts full content from discovered URLs.
 * Uses tested ResumeManager and RateLimiter modules.
 *
 * Usage:
 *   cd ~/.claude/skills/dev-browser && npx tsx ~/Documents/termsheetinator-archive/scripts/extract.ts
 */

import { connect } from "@/client.js";
import * as fs from "fs";
import * as path from "path";

// Import tested modules
const { ResumeManager } = require("../src/resume-manager.js");
const { RateLimiter } = require("../src/rate-limiter.js");

const USERNAME = "termsheetinator";
const OUTPUT_DIR = "C:/Users/USER/Documents/termsheetinator-archive";

interface DiscoveredState {
  username: string;
  items: Array<{ url: string; type: string; discoveredAt: string }>;
  completed?: boolean;
}

interface ThreadInfo {
  isThreadStart: boolean;
  isThreadMiddle: boolean;
  isThreadEnd: boolean;
  threadPosition: number;
  threadLength: number;
  previousTweetId: string | null;
  nextTweetId: string | null;
}

function analyzeThread(articles: { tweetId?: string; author?: string; timestamp?: string | null }[], targetId: string, targetAuthor: string): ThreadInfo {
  // Filter articles from same author and sort by timestamp
  const sameAuthorTweets = articles
    .filter((t) => t.author === targetAuthor && t.tweetId)
    .sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime());

  const threadLength = sameAuthorTweets.length;
  const position = sameAuthorTweets.findIndex((t) => t.tweetId === targetId);

  if (position === -1 || threadLength <= 1) {
    // Not part of a thread
    return {
      isThreadStart: false,
      isThreadMiddle: false,
      isThreadEnd: false,
      threadPosition: 1,
      threadLength: 1,
      previousTweetId: null,
      nextTweetId: null,
    };
  }

  return {
    isThreadStart: position === 0,
    isThreadMiddle: position > 0 && position < threadLength - 1,
    isThreadEnd: position === threadLength - 1,
    threadPosition: position + 1,
    threadLength,
    previousTweetId: position > 0 ? sameAuthorTweets[position - 1].tweetId || null : null,
    nextTweetId: position < threadLength - 1 ? sameAuthorTweets[position + 1].tweetId || null : null,
  };
}

async function locateTargetTweet(page: any, targetTweetId: string, maxAttempts: number = 10): Promise<boolean> {
  // Try different scroll strategies: center, up, down
  const scrollStrategies = [
    { name: 'center', direction: 0 },    // Already visible area
    { name: 'down', direction: 1 },      // Scroll down
    { name: 'up', direction: -1 },       // Scroll up
  ];

  for (const strategy of scrollStrategies) {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      // Check if target is currently visible
      const found = await page.evaluate((targetId: string) => {
        for (const article of document.querySelectorAll('article[data-testid="tweet"]')) {
          const allLinks = Array.from(article.querySelectorAll('a'));
          const linkWithTime = allLinks.find(a => a.querySelector('time'));
          const href = linkWithTime?.getAttribute('href') || '';
          const match = href.match(/status\/(\d+)/);
          if (match?.[1] === targetId) {
            // Scroll the target into view and return true
            article.scrollIntoView({ block: 'center', behavior: 'instant' });
            return true;
          }
        }
        return false;
      }, targetTweetId);

      if (found) {
        await page.waitForTimeout(300); // Let render settle
        return true;
      }

      // Scroll in the current strategy's direction
      const scrollPercent = strategy.direction === 0 ? 0.5 :
                            strategy.direction === 1 ? 0.7 : -0.7;

      await page.evaluate((percent: number) => {
        window.scrollBy(0, window.innerHeight * percent);
      }, scrollPercent);
      await page.waitForTimeout(500); // Wait for lazy loading
    }
  }

  return false;
}

async function extractTweetData(page: any, url: string): Promise<any> {
  const targetTweetId = url.match(/\/status\/(\d+)/)?.[1];
  if (!targetTweetId) {
    return null;
  }

  // Initial wait for page skeleton to load
  await page.waitForTimeout(2000);

  // Check if this is a poll or space tweet - these are transient content types
  // We detect them early and skip the fragile DOM extraction
  // Use page.evaluate instead of page.content() to avoid serializing entire DOM
  const { isPollTweet, isSpaceTweet } = await page.evaluate(() => {
    return {
      isPollTweet: document.querySelector('[data-testid="cardPoll"]') !== null,
      isSpaceTweet: document.querySelector('[data-testid="wrapperView"]') !== null
    };
  });

  if (isPollTweet || isSpaceTweet) {
    // Extract author from URL for poll/space tweets
    const authorMatch = url.match(/x\.com\/([^\/]+)\/status/);
    const author = authorMatch ? authorMatch[1] : "";

    // Return minimal data noting the type without full extraction
    return {
      isXArticle: false,
      title: null,
      text: isPollTweet ? "[Poll tweet - content not extracted]" : "[Space tweet - content not extracted]",
      wordCount: 0,
      username: author,
      timestamp: null,
      hasImage: false,
      imageCount: 0,
      imageUrls: [],
      hasVideo: false,
      videoPoster: null,
      hasQuote: false,
      quotedId: null,
      quotedUrl: null,
      quotedText: null,
      isReply: false,
      isRetweet: false,
      originalAuthor: null,
      isPoll: isPollTweet,
      isSpace: isSpaceTweet,
      isThreadStart: false,
      isThreadMiddle: false,
      isThreadEnd: false,
      threadPosition: 1,
      threadLength: 1,
      previousTweetId: null,
      nextTweetId: null,
      hasThread: false,
      relatedIds: [],
    };
  }

  // PHASE 1: Locate the target tweet by scrolling
  const targetFound = await locateTargetTweet(page, targetTweetId);
  if (!targetFound) {
    return null;
  }

  // Now that target is located, get basic info
  const basicInfo = await page.evaluate((targetId: string) => {
    for (const article of document.querySelectorAll('article[data-testid="tweet"]')) {
      const allLinks = Array.from(article.querySelectorAll('a'));
      const linkWithTime = allLinks.find(a => a.querySelector('time'));
      const href = linkWithTime?.getAttribute('href') || '';
      const match = href.match(/status\/(\d+)/);
      if (match?.[1] === targetId) {
        const userEl = article.querySelector('[data-testid="User-Name"] a[href^="/"]');
        const author = userEl?.getAttribute('href')?.replace('/', '') || '';
        return { tweetId: targetId, author };
      }
    }
    return null;
  }, targetTweetId);

  if (!basicInfo) {
    return null;
  }

  // STEP 1: EXTRACT TWEET CONTENT FIRST (before any scrolling that removes tweets from DOM)
  // X virtualizes the DOM - tweets get removed when scrolled out of view
  const tweetData = await page.evaluate(({ pageUrl, targetId }) => {
    // Find the article matching our target ID
    const articles = document.querySelectorAll('article[data-testid="tweet"]');
    let article: Element | null = null;

    for (const art of Array.from(articles)) {
      // Find the link that contains a time element (the status link)
      const allLinks = Array.from(art.querySelectorAll('a'));
      const linkWithTime = allLinks.find(a => a.querySelector('time'));
      const href = linkWithTime ? linkWithTime.getAttribute("href") : null;
      const articleTweetId = href?.match(/status\/(\d+)/)?.[1];

      if (articleTweetId === targetId) {
        article = art;
        break;
      }
    }

    // Check if it's an X Article (long-form) - look in entire document, not just the tweet article
    const articleReadView = document.querySelector('[data-testid="twitterArticleReadView"]');
    const isXArticle = articleReadView !== null;

    // For X Articles, we might not find a matching tweet article - use the article read view directly
    if (isXArticle && !article) {
      // Get metadata from the article read view itself
      const timeEl = articleReadView.querySelector("time");
      const href = timeEl?.closest("a")?.getAttribute("href");
      const articleTweetId = href?.match(/status\/(\d+)/)?.[1];

      if (articleTweetId === targetId) {
        // Create a minimal article object for metadata extraction
        article = articleReadView;
      }
    }

    if (!article) return null;

    if (isXArticle) {
      // For X Articles, extract from the articleReadView, not the tweet article
      const titleEl = articleReadView.querySelector('[data-testid="twitter-article-title"]');
      const bodyEl = articleReadView.querySelector('[data-testid="longformRichTextComponent"]');

      // Get metadata from the tweet article (author, timestamp), fallback to articleReadView
      const userEl = article.querySelector('[data-testid="User-Name"]') || articleReadView.querySelector('[data-testid="User-Name"]');
      const timeEl = article.querySelector("time") || articleReadView.querySelector("time");

      const body = bodyEl ? bodyEl.innerText : "";

      // Get article image URLs (cover + inline images)
      const articleImages: string[] = [];
      articleReadView.querySelectorAll('[data-testid="tweetPhoto"] img, [data-testid="longformRichTextComponent"] img').forEach((img) => {
        if (img.src) {
          articleImages.push(img.src);
        }
      });

      // Check for link preview cards that reference other tweets
      const currentId = pageUrl.match(/status\/(\d+)/)?.[1];
      const allLinks = Array.from(articleReadView.querySelectorAll('a[href*="/status/"]'));
      const quotedLink = allLinks.find(a => {
        const href = a.getAttribute('href') || '';
        const match = href.match(/status\/(\d+)/);
        // Exclude photo links, analytics, likes, retweets, and links with query params
        return match && match[1] !== currentId &&
               !href.includes('/photo/') &&
               !href.includes('/analytics') &&
               !href.includes('/likes') &&
               !href.includes('/retweets') &&
               !href.includes('?') &&
               !href.includes('/retweets/with_comments');
      });

      const hasQuote = !!quotedLink;
      let quotedUrl = null;
      let quotedId = null;
      let quotedText = null;

      if (quotedLink) {
        const href = quotedLink.getAttribute('href') || '';
        quotedUrl = href.startsWith('http') ? href : 'https://x.com' + href;
        const match = href.match(/status\/(\d+)/);
        if (match) quotedId = match[1];

        // Try to get quoted text from preview card
        const previewCard = quotedLink.closest('div[role="link"]');
        if (previewCard) {
          const quotedTextEl = previewCard.querySelector('[data-testid="tweetText"]');
          quotedText = quotedTextEl ? quotedTextEl.innerText : null;
        }
      }

      return {
        isXArticle: true,
        title: titleEl ? titleEl.innerText : "",
        text: body,
        wordCount: body.trim() ? body.trim().split(/\s+/).filter(w => w).length : 0,
        username: userEl ? userEl.innerText : "",
        timestamp: timeEl ? timeEl.getAttribute("datetime") : "",
        hasImage: articleImages.length > 0 || articleReadView.querySelector('img[src*="/media/"]') !== null,
        imageCount: articleImages.length,
        imageUrls: articleImages,
        hasVideo: false,
        videoPoster: null,
        hasQuote,
        quotedId,
        quotedUrl,
        quotedText,
        isReply: false,
        isRetweet: false,
        isPoll: false,
        isSpace: false,
      };
    }

    // Regular tweet extraction
    let textEls = article.querySelectorAll('[data-testid="tweetText"]');
    // Space tweets don't have tweetText, use wrapperView instead
    if (textEls.length === 0) {
      textEls = article.querySelectorAll('[data-testid="wrapperView"]');
    }
    const textEl = textEls[0];

    const userEl = article.querySelector('[data-testid="User-Name"]');
    const timeEl = article.querySelector("time");
    const socialContext = article.querySelector('[data-testid="socialContext"]');

    // Media detection
    const photoElements = article.querySelectorAll('[data-testid="tweetPhoto"]');
    const hasImage = photoElements.length > 0 || article.querySelector('img[src*="/media/"]') !== null;
    const imageCount = photoElements.length;

    // Collect image URLs (including GIFs which are videos inside tweetPhoto)
    const imageUrls: string[] = [];
    photoElements.forEach((imgContainer) => {
      // Regular images
      const img = imgContainer.querySelector('img');
      if (img && img.src) {
        imageUrls.push(img.src);
      }
      // GIFs are videos inside tweetPhoto - get the video src
      const video = imgContainer.querySelector('video');
      if (video && video.src) {
        imageUrls.push(video.src);
      }
    });

    // Video detection
    const videoPlayer = article.querySelector('[data-testid="videoPlayer"]');
    const hasVideo = videoPlayer !== null;
    // videoPlayer might be the <video> element itself or a container
    let videoEl: Element | null = null;
    if (videoPlayer) {
      videoEl = videoPlayer.tagName === 'VIDEO'
        ? videoPlayer
        : videoPlayer.querySelector('video');
    }
    const videoPoster = videoEl?.getAttribute('poster') || null;

    const replyContext = article.querySelector('[data-testid="reply"]');
    const isReply = replyContext !== null;

    // Detect quote by looking for link to different status ID
    const currentId = pageUrl.match(/status\/(\d+)/)?.[1];
    const allLinks = Array.from(article.querySelectorAll('a[href*="/status/"]'));
    const quotedLink = allLinks.find(a => {
      const href = a.getAttribute('href') || '';
      const match = href.match(/status\/(\d+)/);
      // Exclude photo links, analytics, likes, retweets, and links with query params
      return match && match[1] !== currentId &&
             !href.includes('/photo/') &&
             !href.includes('/analytics') &&
             !href.includes('/likes') &&
             !href.includes('/retweets') &&
             !href.includes('?') &&
             !href.includes('/retweets/with_comments');
    });

    const hasQuote = !!quotedLink;
    let quotedUrl = null;
    let quotedId = null;
    let quotedText = null;

    if (quotedLink) {
      const href = quotedLink.getAttribute('href') || '';
      quotedUrl = href.startsWith('http') ? href : 'https://x.com' + href;
      const match = href.match(/status\/(\d+)/);
      if (match) quotedId = match[1];

      // Try to get quoted text from preview card
      const previewCard = quotedLink.closest('div[role="link"]');
      if (previewCard) {
        const quotedTextEl = previewCard.querySelector('[data-testid="tweetText"]');
        quotedText = quotedTextEl ? quotedTextEl.innerText : null;
      }
    }

    let isRetweet = false;
    let originalAuthor = null;
    if (socialContext) {
      const text = socialContext.textContent?.toLowerCase() || "";
      isRetweet = text.includes("reposted") || text.includes("retweeted");
      if (isRetweet) {
        const match = text.match(/@(\w+)/);
        if (match) originalAuthor = match[1];
      }
    }

    // Poll and space detection already handled at top of extractTweetData
    const isPoll = false;
    const isSpace = false;

    return {
      isXArticle: false,
      title: null,
      text: textEl ? textEl.innerText : "",
      wordCount: textEl ? (textEl.innerText.trim().split(/\s+/).filter(w => w).length) : 0,
      username: userEl ? userEl.innerText : "",
      timestamp: timeEl ? timeEl.getAttribute("datetime") : "",
      hasImage,
      imageCount,
      imageUrls,
      hasVideo,
      videoPoster,
      hasQuote,
      quotedId,
      quotedUrl,
      quotedText,
      isReply,
      isRetweet,
      originalAuthor,
      isPoll,
      isSpace,
    };
  }, { pageUrl: url, targetId: targetTweetId });

  if (!tweetData) {
    return null;
  }

  // STEP 2: COLLECT THREAD DATA using time-based clustering
  // X removes tweets from DOM when scrolling, so we use timestamp clustering
  // Thread tweets are posted within minutes of each other

  const targetAuthor = basicInfo.author || "";
  const allAuthorTweets: Array<{ tweetId: string; timestamp: Date }> = [];

  // Helper to capture visible tweets with timestamps
  async function captureVisibleTweetsWithTime(page: any, targetAuthor: string): Promise<Array<{ tweetId: string; timestamp: string }>> {
    return await page.evaluate((author: string) => {
      const results: Array<{ tweetId: string; timestamp: string }> = [];
      const seen = new Set<string>();

      document.querySelectorAll('article[data-testid="tweet"]').forEach((article) => {
        const timeLink = article.querySelector('a time')?.closest('a');
        const href = timeLink?.getAttribute('href') || '';
        const match = href.match(/status\/(\d+)/);
        const tweetId = match ? match[1] : null;

        if (!tweetId || seen.has(tweetId)) return;
        seen.add(tweetId);

        const userEl = article.querySelector('[data-testid="User-Name"] a[href^="/"]');
        const tweetAuthor = userEl?.getAttribute('href')?.replace('/', '') || '';

        const timeEl = article.querySelector('time');
        const timestamp = timeEl?.getAttribute('datetime') || '';

        if (tweetAuthor === author) {
          results.push({ tweetId, timestamp });
        }
      });

      return results;
    }, targetAuthor);
  }

  // Phase 1: Capture tweets at current position (before scrolling)
  const initialTweets = await captureVisibleTweetsWithTime(page, targetAuthor);
  initialTweets.forEach(t => allAuthorTweets.push({ tweetId: t.tweetId, timestamp: new Date(t.timestamp) }));

  // CRITICAL: Ensure target tweet is in our collection
  // X's DOM virtualization can remove tweets, so we explicitly add it from extracted data
  if (!allAuthorTweets.some(t => t.tweetId === targetTweetId)) {
    const targetTimestamp = tweetData.timestamp;
    if (targetTimestamp) {
      allAuthorTweets.push({ tweetId: targetTweetId, timestamp: new Date(targetTimestamp) });
    }
  }

  // Phase 2a: Scroll down to load more tweets (later in thread)
  let lastCount = allAuthorTweets.length;
  let stablePasses = 0;
  let pass = 0;

  while (stablePasses < 3 && pass < 15) {
    pass++;

    // Scroll down more aggressively
    await page.evaluate(() => window.scrollBy(0, window.innerHeight * 1.5));
    await page.waitForTimeout(1000);

    // Capture visible tweets
    const visibleTweets = await captureVisibleTweetsWithTime(page, targetAuthor);
    visibleTweets.forEach(t => {
      if (!allAuthorTweets.some(existing => existing.tweetId === t.tweetId)) {
        allAuthorTweets.push({ tweetId: t.tweetId, timestamp: new Date(t.timestamp) });
      }
    });

    if (allAuthorTweets.length === lastCount) {
      stablePasses++;
    } else {
      stablePasses = 0;
      lastCount = allAuthorTweets.length;
    }
  }

  // Phase 2b: Scroll back up to load earlier tweets in thread
  // First scroll back to target to ensure we don't miss anything
  const targetRelocated = await locateTargetTweet(page, targetTweetId);
  if (!targetRelocated) {
    console.log(`  ⚠ Warning: Could not relocate target tweet ${targetTweetId} for upward scroll`);
  }

  lastCount = allAuthorTweets.length;
  stablePasses = 0;
  pass = 0;

  while (stablePasses < 2 && pass < 10) {
    pass++;

    // Scroll up more aggressively
    await page.evaluate(() => window.scrollBy(0, -window.innerHeight * 1.5));
    await page.waitForTimeout(1000);

    // Capture visible tweets
    const visibleTweets = await captureVisibleTweetsWithTime(page, targetAuthor);
    visibleTweets.forEach(t => {
      if (!allAuthorTweets.some(existing => existing.tweetId === t.tweetId)) {
        allAuthorTweets.push({ tweetId: t.tweetId, timestamp: new Date(t.timestamp) });
      }
    });

    if (allAuthorTweets.length === lastCount) {
      stablePasses++;
    } else {
      stablePasses = 0;
      lastCount = allAuthorTweets.length;
    }
  }

  // Phase 3: Sort by timestamp and find thread cluster
  allAuthorTweets.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

  // Find the target tweet's timestamp
  const targetTweet = allAuthorTweets.find(t => t.tweetId === targetTweetId);
  if (!targetTweet) {
    return {
      ...tweetData,
      isThreadStart: true,
      isThreadMiddle: false,
      isThreadEnd: false,
      threadPosition: 1,
      threadLength: 1,
      previousTweetId: null,
      nextTweetId: null,
      hasThread: false,
      relatedIds: [],
    };
  }

  // Cluster tweets within 2 minutes of each other
  // Thread tweets are typically posted within 1-2 minutes of each other
  const CLUSTER_THRESHOLD_MS = 2 * 60 * 1000; // 2 minutes
  const targetTime = targetTweet.timestamp.getTime();

  // Find tweets in the same cluster as the target
  const threadTweets = allAuthorTweets.filter(t => {
    const timeDiff = Math.abs(t.timestamp.getTime() - targetTime);
    return timeDiff < CLUSTER_THRESHOLD_MS;
  });

  const threadTweetIds = new Set(threadTweets.map(t => t.tweetId));

  // Filter out the target tweet to get related IDs
  const relatedThreadIds = Array.from(threadTweetIds).filter(id => id !== targetTweetId);

  // For backward compatibility, compute thread position info
  // Use actual timestamps from collected data for deterministic ordering
  const threadTweetsForPosition = Array.from(threadTweets).map(t => ({
    tweetId: t.tweetId,
    author: basicInfo.author || "",
    timestamp: t.timestamp.toISOString(),
  }));

  const threadInfo = analyzeThread(threadTweetsForPosition, targetTweetId, basicInfo.author || "");

  // Merge thread info with tweet data
  return {
    ...tweetData,
    ...threadInfo,
    hasThread: threadInfo.threadLength > 1,
    relatedIds: relatedThreadIds,
  };
}

function getTweetIdFromUrl(url: string): string | null {
  const match = url.match(/\/status\/(\d+)/);
  return match ? match[1] : null;
}

async function runExtraction() {
  console.log("📝 Starting extraction phase...\n");

  const discoveredFile = path.join(OUTPUT_DIR, "discovered-urls.json");
  const rawDataFile = path.join(OUTPUT_DIR, "raw-data", "termsheetinator-raw.json");

  // Initialize tested modules
  const resumeManager = new ResumeManager({
    discoveredFile,
    rawDataFile,
    username: USERNAME,
  });

  const rateLimiter = new RateLimiter({
    minDelay: 10000, // 10 seconds
    maxDelay: 20000, // 20 seconds
  });

  // Load discovered URLs
  let discovered: DiscoveredState;
  try {
    console.log(`Loading from: ${discoveredFile}`);
    const data = fs.readFileSync(discoveredFile, "utf-8");
    console.log(`File content length: ${data.length}`);
    const parsed = JSON.parse(data);
    console.log(`Parsed type: ${Array.isArray(parsed) ? 'array' : typeof parsed}`);
    // Handle both formats: object with items array OR simple array of URLs
    if (Array.isArray(parsed)) {
      discovered = {
        username: USERNAME,
        startedAt: new Date().toISOString(),
        completed: true,
        scrollCount: 0,
        items: parsed.map((url: string) => ({ url, type: "tweet", discoveredAt: new Date().toISOString() })),
      };
    } else {
      discovered = parsed;
    }
    console.log(`Items to process: ${discovered.items?.length || 0}`);
  } catch (e) {
    console.log(`Error loading discovered: ${(e as Error).message}`);
    console.log("No discovered URLs found. Run discovery script first.\n");
    process.exit(1);
  }

  // Track IDs that are quoted in other tweets (to avoid duplication)
  const referencedIds = new Set<string>();

  // Track thread-related tweets discovered during extraction
  const pendingThreadTweets = new Map<string, string>(); // tweetId -> author

  // Load already collected data to find referenced IDs
  try {
    if (fs.existsSync(rawDataFile)) {
      const rawData = JSON.parse(fs.readFileSync(rawDataFile, "utf-8"));
      rawData.items?.forEach((item: any) => {
        if (item.quotedId) referencedIds.add(item.quotedId);
      });
    }
  } catch (e) {
    // Ignore
  }

  // Filter already processed and referenced tweets
  const toProcess = discovered.items.filter((item) => {
    const id = getTweetIdFromUrl(item.url);
    if (!id) return false; // Skip items without valid tweet ID
    if (resumeManager.isAlreadyCollected(id)) return false;
    if (referencedIds.has(id)) return false;
    return true;
  });

  console.log(`Total discovered: ${discovered.items.length}`);
  console.log(`Already processed: ${discovered.items.length - toProcess.length}`);
  console.log(`Remaining to process: ${toProcess.length}\n`);

  if (toProcess.length === 0) {
    console.log("✅ All items already processed!\n");
    return;
  }

  const client = await connect();
  const page = await client.page("extraction");

  let successCount = 0;
  let errorCount = 0;

  try {
    for (let i = 0; i < toProcess.length; i++) {
      const item = toProcess[i];
      const progress = `[${i + 1}/${toProcess.length}]`;

      console.log(`${progress} Processing: ${item.url}`);

      try {
        await rateLimiter.execute(async () => {
          await page.goto(item.url, { waitUntil: "domcontentloaded" });
          await page.waitForTimeout(2000);
        });

        const extracted = await extractTweetData(page, item.url);
        if (!extracted) {
          console.log(`  ⚠ Failed to extract data from page`);
          errorCount++;
          continue;
        }
        extracted.id = getTweetIdFromUrl(item.url);
        extracted.url = item.url;

        // Determine type
        if (extracted.isXArticle) {
          extracted.type = "article";
        } else if (extracted.isRetweet) {
          extracted.type = "retweet";
        } else {
          extracted.type = "tweet";
        }

        extracted.extractedAt = new Date().toISOString();

        // Accept tweets with text, title, OR media (images/videos)
        // This ensures media-only tweets (text="") are still collected
        if (extracted.text || extracted.title || extracted.hasImage || extracted.hasVideo) {
          resumeManager.markAsCollected(extracted);
          successCount++;
          console.log(`  ✓ Extracted: ${extracted.type}`);

          // Log media info
          if (extracted.imageCount > 0) {
            console.log(`  📷 Images: ${extracted.imageCount}`);
          }
          if (extracted.hasVideo) {
            console.log(`  🎥 Video${extracted.videoPoster ? ' (with poster)' : ''}`);
          }
          if (extracted.isPoll) {
            console.log(`  📊 Poll detected (options not extracted)`);
          }
          if (extracted.isSpace) {
            console.log(`  🎙️ Space detected`);
          }

          // Track quoted tweet to avoid duplicate extraction
          if (extracted.quotedId) {
            referencedIds.add(extracted.quotedId);
            console.log(`  📎 Referenced tweet: ${extracted.quotedId}`);
          }

          // Queue thread-related tweets for extraction
          if (extracted.relatedIds && extracted.relatedIds.length > 0) {
            // Extract handle from username format: "Display Name\n@handle" -> "handle"
            const usernameMatch = extracted.username?.match(/@(\w+)/);
            let author = usernameMatch ? usernameMatch[1] : "";
            if (!author) {
              console.log(`  ⚠ Could not extract author from username "${extracted.username}", using URL fallback`);
              // Fallback to extracting from URL
              const urlMatch = item.url.match(/x\.com\/([^\/]+)\/status/);
              author = urlMatch ? urlMatch[1] : USERNAME;
            }
            for (const relatedId of extracted.relatedIds) {
              if (!resumeManager.isAlreadyCollected(relatedId) &&
                  !referencedIds.has(relatedId) &&
                  !pendingThreadTweets.has(relatedId)) {
                pendingThreadTweets.set(relatedId, author);
                console.log(`  🔗 Thread tweet found: ${relatedId}`);
              }
            }
          }
        } else {
          console.log(`  ⚠ No content extracted`);
          errorCount++;
        }

        if (i < toProcess.length - 1) {
          console.log(`  ⏱ Waiting...`);
        }
      } catch (error) {
        errorCount++;
        console.log(`  ✗ Error: ${error.message}`);

        // Debug: take screenshot and log page state
        try {
          // Ensure tmp directory exists
          if (!fs.existsSync("tmp")) {
            fs.mkdirSync("tmp", { recursive: true });
          }
          await page.screenshot({ path: `tmp/error-${i}.png` });
          const url = page.url();
          const title = await page.title();
          const articleCount = await page.locator('article[data-testid="tweet"]').count();
          console.log(`  📸 Debug: url=${url}, title="${title}", articles=${articleCount}`);
        } catch (debugErr) {
          // Ignore debug errors
        }
      }
    }

    // Process thread-related tweets discovered during extraction
    const threadQueue = Array.from(pendingThreadTweets.entries());
    if (threadQueue.length > 0) {
      console.log(`\n🧵 Processing ${threadQueue.length} thread-related tweets...\n`);

      for (let i = 0; i < threadQueue.length; i++) {
        const [tweetId, author] = threadQueue[i];

        // Skip if already collected (might have been added during main loop)
        if (resumeManager.isAlreadyCollected(tweetId)) {
          console.log(`[${i + 1}/${threadQueue.length}] Already collected: ${tweetId}`);
          continue;
        }

        // Validate author before constructing URL
        if (!author || author.trim() === '') {
          console.log(`[${i + 1}/${threadQueue.length}] ⚠ Skipping thread tweet ${tweetId}: no author`);
          continue;
        }

        const url = `https://x.com/${author}/status/${tweetId}`;
        console.log(`[${i + 1}/${threadQueue.length}] Processing thread tweet: ${url}`);

        try {
          await rateLimiter.execute(async () => {
            await page.goto(url, { waitUntil: "domcontentloaded" });
            await page.waitForTimeout(2000);
          });

          const extracted = await extractTweetData(page, url);
          if (!extracted) {
            console.log(`  ⚠ Failed to extract thread tweet`);
            continue;
          }
          extracted.id = tweetId;
          extracted.url = url;
          extracted.type = extracted.isXArticle ? "article" : extracted.isRetweet ? "retweet" : "tweet";
          extracted.extractedAt = new Date().toISOString();

          // Accept tweets with text, title, or media
          if (extracted.text || extracted.title || extracted.hasImage || extracted.hasVideo) {
            resumeManager.markAsCollected(extracted);
            successCount++;
            console.log(`  ✓ Extracted: ${extracted.type}`);
          }
        } catch (error) {
          errorCount++;
          console.log(`  ✗ Error extracting thread tweet: ${(error as Error).message}`);
        }
      }
    }

    console.log(`\n✅ Extraction complete!`);
    console.log(`  Success: ${successCount}`);
    console.log(`  Errors: ${errorCount}`);
    console.log(`  Referenced (skipped): ${referencedIds.size}`);
    console.log(`  Thread tweets: ${threadQueue.length}`);
    console.log(`  Total collected: ${resumeManager.getCollectedCount()}\n`);

    await client.disconnect();
  } catch (error) {
    console.error("\n❌ Extraction failed:", error);
    await client.disconnect();
    process.exit(1);
  }
}

if (require.main === module) {
  runExtraction();
}

export { runExtraction };
