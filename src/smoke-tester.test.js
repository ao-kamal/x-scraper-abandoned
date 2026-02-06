/**
 * Smoke Tester Tests
 *
 * Discover working DOM selectors before full collection
 */

const { SmokeTester, SELECTOR_CANDIDATES, discoverSelectors, validateSelector } = require('./smoke-tester');

// Mock browser page for testing
const createMockPage = () => ({
  goto: jest.fn(),
  waitForSelector: jest.fn(),
  waitForTimeout: jest.fn(),
  evaluate: jest.fn(),
  $: jest.fn(),
  url: jest.fn().mockReturnValue('https://x.com/termsheetinator'),
});

describe('SELECTOR_CANDIDATES', () => {
  test('has tweet selector candidates', () => {
    expect(SELECTOR_CANDIDATES.tweet.container).toBeDefined();
    expect(SELECTOR_CANDIDATES.tweet.container.length).toBeGreaterThan(0);
    expect(SELECTOR_CANDIDATES.tweet.text).toBeDefined();
    expect(SELECTOR_CANDIDATES.tweet.text.length).toBeGreaterThan(0);
  });

  test('has article selector candidates', () => {
    expect(SELECTOR_CANDIDATES.article.container).toBeDefined();
    expect(SELECTOR_CANDIDATES.article.title).toBeDefined();
  });

  test('has media selector candidates', () => {
    expect(SELECTOR_CANDIDATES.media.image).toBeDefined();
    expect(SELECTOR_CANDIDATES.media.video).toBeDefined();
  });
});

describe('validateSelector', () => {
  test('returns true if element found', async () => {
    const page = createMockPage();
    page.$.mockResolvedValue({}); // Element found

    const result = await validateSelector(page, '[data-testid="tweet"]');
    expect(result).toBe(true);
  });

  test('returns false if element not found', async () => {
    const page = createMockPage();
    page.$.mockResolvedValue(null); // No element

    const result = await validateSelector(page, '[data-testid="tweet"]');
    expect(result).toBe(false);
  });

  test('returns false on error', async () => {
    const page = createMockPage();
    page.$.mockRejectedValue(new Error('Navigation failed'));

    const result = await validateSelector(page, '[data-testid="tweet"]');
    expect(result).toBe(false);
  });
});

describe('discoverSelectors', () => {
  test('discovers working selectors', async () => {
    const page = createMockPage();

    // Simulate: first selector of each type works
    // Note: remaining selectors after a match are never tested
    page.$
      .mockResolvedValueOnce({})  // selector1 works (container found)
      .mockResolvedValueOnce({}); // text1 works (text found)

    const candidates = {
      container: ['selector1', 'selector2', 'selector3'],
      text: ['text1', 'text2'],
    };

    const discovered = await discoverSelectors(page, candidates);

    expect(discovered.container).toBe('selector1');
    expect(discovered.text).toBe('text1');
  });

  test('returns null if no selectors work', async () => {
    const page = createMockPage();
    page.$.mockResolvedValue(null); // All fail

    const candidates = {
      container: ['selector1', 'selector2'],
    };

    const discovered = await discoverSelectors(page, candidates);

    expect(discovered.container).toBeNull();
  });

  test('discovers multiple selector types', async () => {
    const page = createMockPage();

    // Simulate: first selector of each type works
    // Note: container2 is never tested since container works and breaks the loop
    page.$
      .mockResolvedValueOnce({})   // container works
      .mockResolvedValueOnce({})   // text works
      .mockResolvedValueOnce(null); // text2 fails (only if text fails)

    const candidates = {
      container: ['container', 'container2'],
      text: ['text', 'text2'],
    };

    const discovered = await discoverSelectors(page, candidates);

    expect(discovered.container).toBe('container');
    expect(discovered.text).toBe('text');
  });
});

describe('SmokeTester', () => {
  let mockClient;
  let mockPage;

  beforeEach(() => {
    mockPage = createMockPage();
    mockClient = {
      page: jest.fn().mockResolvedValue(mockPage),
      disconnect: jest.fn(),
    };
  });

  test('initializes with server URL', () => {
    const tester = new SmokeTester({ serverUrl: 'http://localhost:9222' });
    expect(tester.serverUrl).toBe('http://localhost:9222');
  });

  test('discovers tweet selectors successfully', async () => {
    const tester = new SmokeTester({ serverUrl: 'http://localhost:9222' });

    // Mock that some selectors work
    mockPage.$
      .mockResolvedValueOnce({})   // container
      .mockResolvedValueOnce(null) // container alt
      .mockResolvedValueOnce({})   // text
      .mockResolvedValueOnce({})   // username
      .mockResolvedValueOnce({})   // timestamp
      .mockResolvedValueOnce({});  // media

    // Mock extraction test
    mockPage.evaluate.mockResolvedValueOnce({
      text: 'Test tweet content',
      username: '@termsheetinator',
    });

    const result = await tester.testTweetSelectors(mockClient);

    expect(result.success).toBe(true);
    expect(result.selectors.container).toBeDefined();
    expect(result.selectors.text).toBeDefined();
  });

  test('fails if critical selectors not found', async () => {
    const tester = new SmokeTester({ serverUrl: 'http://localhost:9222' });

    // All selectors fail
    mockPage.$.mockResolvedValue(null);

    const result = await tester.testTweetSelectors(mockClient);

    expect(result.success).toBe(false);
    expect(result.error).toContain('No working selectors found');
  });

  test('checks for articles on account', async () => {
    const tester = new SmokeTester({ serverUrl: 'http://localhost:9222' });

    // Mock navigation to profile
    mockPage.goto.mockResolvedValue();

    // Mock finding an article link
    mockPage.evaluate.mockResolvedValueOnce([
      'https://x.com/termsheetinator/articles/123',
    ]);

    const hasArticles = await tester.checkForArticles(mockPage);

    expect(hasArticles).toBe(true);
  });

  test('reports no articles found', async () => {
    const tester = new SmokeTester({ serverUrl: 'http://localhost:9222' });

    mockPage.goto.mockResolvedValue();
    mockPage.evaluate.mockResolvedValueOnce([]); // No articles

    const hasArticles = await tester.checkForArticles(mockPage);

    expect(hasArticles).toBe(false);
  });

  test('generates diagnostic report on failure', async () => {
    const tester = new SmokeTester({ serverUrl: 'http://localhost:9222' });

    // All selectors fail
    mockPage.$.mockResolvedValue(null);

    const result = await tester.testTweetSelectors(mockClient);

    expect(result.success).toBe(false);
    expect(result.diagnostic).toBeDefined();
    expect(result.diagnostic.triedSelectors).toBeDefined();
    expect(result.diagnostic.pageUrl).toBeDefined();
  });

  test('tests extraction with working selectors', async () => {
    const tester = new SmokeTester({ serverUrl: 'http://localhost:9222' });

    // Selectors work
    mockPage.$.mockResolvedValue({});

    // Scrolling calls evaluate 3 times, then extraction calls it once
    mockPage.evaluate
      .mockResolvedValueOnce(undefined) // Scroll 1
      .mockResolvedValueOnce(undefined) // Scroll 2
      .mockResolvedValueOnce(undefined) // Scroll 3
      .mockResolvedValueOnce({          // Extraction
        text: 'Test content',
        username: '@termsheetinator',
        timestamp: '2024-01-15T14:30:00Z',
      });

    const result = await tester.testTweetSelectors(mockClient);

    expect(result.success).toBe(true);
    expect(result.sampleData).toBeDefined();
    expect(result.sampleData.text).toBe('Test content');
  });

  test('cleanup disconnects browser', async () => {
    const tester = new SmokeTester({ serverUrl: 'http://localhost:9222' });

    mockPage.$.mockResolvedValue({});
    mockPage.evaluate.mockResolvedValue({ text: 'test' });

    await tester.testTweetSelectors(mockClient);
    await tester.cleanup(mockClient);

    expect(mockClient.disconnect).toHaveBeenCalled();
  });
});

describe('SmokeTester integration scenarios', () => {
  test('full smoke test workflow - success', async () => {
    const tester = new SmokeTester({ serverUrl: 'http://localhost:9222' });
    const mockPage = createMockPage();
    const mockClient = {
      page: jest.fn().mockResolvedValue(mockPage),
      disconnect: jest.fn(),
    };

    // All critical selectors work
    mockPage.$.mockResolvedValue({});
    mockPage.evaluate.mockResolvedValue({
      text: 'Test tweet',
      username: '@termsheetinator',
    });

    const result = await tester.run(mockClient, 'termsheetinator');

    expect(result.tweetSelectors.success).toBe(true);
    expect(result.canProceed).toBe(true);
  });

  test('full smoke test workflow - critical failure', async () => {
    const tester = new SmokeTester({ serverUrl: 'http://localhost:9222' });
    const mockPage = createMockPage();
    const mockClient = {
      page: jest.fn().mockResolvedValue(mockPage),
      disconnect: jest.fn(),
    };

    // No selectors work
    mockPage.$.mockResolvedValue(null);

    const result = await tester.run(mockClient, 'termsheetinator');

    expect(result.tweetSelectors.success).toBe(false);
    expect(result.canProceed).toBe(false);
  });
});
