/**
 * Smoke Tester
 *
 * Discover working DOM selectors before full collection
 */

// Candidate selectors to try (from existing scripts and alternatives)
const SELECTOR_CANDIDATES = {
  tweet: {
    container: [
      'article[data-testid="tweet"]',
      '[data-testid="tweet"]',
      'article[role="article"]',
    ],
    text: [
      '[data-testid="tweetText"]',
      '[data-testid="tweet"] [dir="auto"]',
    ],
    username: [
      '[data-testid="User-Name"] a[href^="/"]',
      'a[href^="/"][role="link"]',
    ],
    timestamp: [
      'time',
      '[datetime]',
    ],
    mediaImage: [
      '[data-testid="tweetPhoto"]',
      'img[src*="pbs.twimg.com"]',
    ],
    mediaVideo: [
      '[data-testid="videoPlayer"]',
      'video',
    ],
    quoteTweet: [
      '[data-testid="quoteTweet"]',
    ],
    retweetIndicator: [
      '[data-testid="socialContext"]',
    ],
  },
  article: {
    container: [
      '[data-testid="twitterArticleReadView"]',
      'article[role="article"]',
    ],
    title: [
      '[data-testid="twitter-article-title"]',
      'h1',
      'h2',
    ],
    body: [
      '[data-testid="longformRichTextComponent"]',
      '[data-testid="articleBody"]',
    ],
    coverImage: [
      '[data-testid="articleCoverImage"]',
      'img',
    ],
  },
  media: {
    image: [
      '[data-testid="tweetPhoto"] img',
      'img[src*="pbs.twimg.com"]',
    ],
    video: [
      '[data-testid="videoPlayer"]',
      'video',
    ],
  },
};

/**
 * Validate if a selector works on the page
 * @param {Object} page - Playwright page
 * @param {string} selector - CSS selector to test
 * @returns {Promise<boolean>} - True if element found
 */
async function validateSelector(page, selector) {
  try {
    const element = await page.$(selector);
    return element !== null;
  } catch (e) {
    return false;
  }
}

/**
 * Discover working selectors from candidates
 * @param {Object} page - Playwright page
 * @param {Object} candidates - Selector candidates by type
 * @returns {Promise<Object>} - Working selectors mapped by type
 */
async function discoverSelectors(page, candidates) {
  const discovered = {};

  for (const [type, selectors] of Object.entries(candidates)) {
    let found = null;

    for (const selector of selectors) {
      const works = await validateSelector(page, selector);
      if (works) {
        found = selector;
        break;
      }
    }

    discovered[type] = found;
  }

  return discovered;
}

/**
 * Smoke Tester class
 */
class SmokeTester {
  constructor(options = {}) {
    this.serverUrl = options.serverUrl || 'http://localhost:9222';
    this.page = null;
    this.diagnostic = {
      triedSelectors: [],
      pageUrl: null,
      errors: [],
    };
  }

  /**
   * Test tweet selectors
   * @param {Object} client - Dev-browser client
   * @returns {Promise<Object>} - Test result
   */
  async testTweetSelectors(client) {
    try {
      this.page = await client.page('smoke-test');

      // Navigate to a known tweet from @termsheetinator
      const testUrl = 'https://x.com/termsheetinator';
      try {
        await this.page.goto(testUrl, { waitUntil: 'domcontentloaded' });
      } catch (e) {
        // Continue even if navigation times out
      }

      // Scroll to trigger lazy loading of content
      for (let i = 0; i < 3; i++) {
        await this.page.evaluate(() => window.scrollBy(0, 800));
        await this.page.waitForTimeout(1500);
      }

      this.diagnostic.pageUrl = this.page.url();

      // Discover selectors
      const discovered = await discoverSelectors(
        this.page,
        SELECTOR_CANDIDATES.tweet
      );

      // Check if critical selectors work
      const criticalSelectors = ['container', 'text'];
      const missingCritical = criticalSelectors.filter(
        (key) => !discovered[key]
      );

      if (missingCritical.length > 0) {
        return {
          success: false,
          error: `No working selectors found for: ${missingCritical.join(', ')}`,
          selectors: discovered,
          diagnostic: this.diagnostic,
        };
      }

      // Try to extract sample data
      let sampleData = null;
      try {
        sampleData = await this.extractSampleTweet();
      } catch (e) {
        this.diagnostic.errors.push(e.message);
      }

      return {
        success: true,
        selectors: discovered,
        sampleData,
        diagnostic: this.diagnostic,
      };
    } catch (e) {
      this.diagnostic.errors.push(e.message);
      return {
        success: false,
        error: e.message,
        selectors: {},
        diagnostic: this.diagnostic,
      };
    }
  }

  /**
   * Extract sample tweet data
   * @returns {Promise<Object>} - Sample data
   */
  async extractSampleTweet() {
    return await this.page.evaluate(() => {
      const article = document.querySelector('article[data-testid="tweet"]');
      if (!article) return null;

      const textEl = article.querySelector('[data-testid="tweetText"]');
      const userEl = article.querySelector('[data-testid="User-Name"]');
      const timeEl = article.querySelector('time');

      return {
        text: textEl ? textEl.innerText : null,
        username: userEl ? userEl.innerText : null,
        timestamp: timeEl ? timeEl.getAttribute('datetime') : null,
      };
    });
  }

  /**
   * Check if account has articles
   * @param {Object} page - Playwright page
   * @returns {Promise<boolean>}
   */
  async checkForArticles(page) {
    try {
      // Navigate to profile
      await page.goto('https://x.com/termsheetinator', {
        waitUntil: 'domcontentloaded',
      });
      await page.waitForTimeout(2000);

      // Look for article links
      const articleLinks = await page.evaluate(() => {
        const links = Array.from(document.querySelectorAll('a[href*="/articles/"]'));
        return links.map((a) => a.href);
      });

      return articleLinks.length > 0;
    } catch (e) {
      return false;
    }
  }

  /**
   * Test article selectors
   * @param {Object} client - Dev-browser client
   * @returns {Promise<Object>} - Test result
   */
  async testArticleSelectors(client) {
    try {
      if (!this.page) {
        this.page = await client.page('smoke-test-articles');
      }

      // Check if articles exist
      const hasArticles = await this.checkForArticles(this.page);

      if (!hasArticles) {
        return {
          success: true,
          hasArticles: false,
          selectors: {},
          message: 'No articles found on this account',
        };
      }

      // Discover article selectors
      const discovered = await discoverSelectors(
        this.page,
        SELECTOR_CANDIDATES.article
      );

      // Articles are optional, so we don't fail if selectors don't work
      return {
        success: true,
        hasArticles: true,
        selectors: discovered,
      };
    } catch (e) {
      return {
        success: false,
        hasArticles: false,
        error: e.message,
        selectors: {},
      };
    }
  }

  /**
   * Run full smoke test
   * @param {Object} client - Dev-browser client
   * @param {string} username - Target username
   * @returns {Promise<Object>} - Full test results
   */
  async run(client, username) {
    const tweetResult = await this.testTweetSelectors(client);

    if (!tweetResult.success) {
      await this.cleanup();
      return {
        canProceed: false,
        tweetSelectors: tweetResult,
        articleSelectors: null,
      };
    }

    const articleResult = await this.testArticleSelectors(client);

    return {
      canProceed: true,
      tweetSelectors: tweetResult,
      articleSelectors: articleResult,
    };
  }

  /**
   * Cleanup resources
   * @param {Object} client - Dev-browser client to disconnect
   */
  async cleanup(client) {
    // Page will be cleaned up by dev-browser
    this.page = null;
    if (client && client.disconnect) {
      await client.disconnect();
    }
  }
}

module.exports = {
  SmokeTester,
  SELECTOR_CANDIDATES,
  discoverSelectors,
  validateSelector,
};
