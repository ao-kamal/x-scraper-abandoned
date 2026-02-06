/**
 * Resume Manager Tests
 *
 * Crash recovery and state persistence for Pass 1 collection
 */

const fs = require('fs');
const path = require('path');
const {
  ResumeManager,
  saveDiscoveredUrls,
  loadDiscoveredUrls,
  appendToRawData,
  loadRawData,
  shouldSkipItem,
  getCollectionStats
} = require('./resume-manager');

const TEST_DIR = path.join(__dirname, '..', 'test-data');
const DISCOVERED_FILE = path.join(TEST_DIR, 'discovered-urls.json');
const RAW_DATA_FILE = path.join(TEST_DIR, 'termsheetinator-raw.json');

describe('ResumeManager', () => {
  beforeEach(() => {
    // Clean up test directory
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true });
    }
    fs.mkdirSync(TEST_DIR, { recursive: true });
  });

  afterEach(() => {
    // Clean up test directory
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true });
    }
  });

  describe('saveDiscoveredUrls', () => {
    test('saves URL array to file', () => {
      const urls = [
        'https://x.com/termsheetinator/status/1',
        'https://x.com/termsheetinator/status/2'
      ];

      saveDiscoveredUrls(urls, DISCOVERED_FILE);

      expect(fs.existsSync(DISCOVERED_FILE)).toBe(true);
      const saved = JSON.parse(fs.readFileSync(DISCOVERED_FILE, 'utf-8'));
      expect(saved).toEqual(urls);
    });

    test('overwrites existing file', () => {
      fs.writeFileSync(DISCOVERED_FILE, JSON.stringify(['old-url']));

      const urls = ['https://x.com/termsheetinator/status/1'];
      saveDiscoveredUrls(urls, DISCOVERED_FILE);

      const saved = JSON.parse(fs.readFileSync(DISCOVERED_FILE, 'utf-8'));
      expect(saved).toEqual(urls);
    });

    test('creates directory if not exists', () => {
      const nestedDir = path.join(TEST_DIR, 'nested', 'deep');
      const file = path.join(nestedDir, 'discovered.json');
      const urls = ['https://x.com/termsheetinator/status/1'];

      saveDiscoveredUrls(urls, file);

      expect(fs.existsSync(file)).toBe(true);
    });
  });

  describe('loadDiscoveredUrls', () => {
    test('returns empty array if file does not exist', () => {
      const urls = loadDiscoveredUrls(DISCOVERED_FILE);
      expect(urls).toEqual([]);
    });

    test('returns saved URLs from file', () => {
      const expected = ['https://x.com/termsheetinator/status/1'];
      fs.writeFileSync(DISCOVERED_FILE, JSON.stringify(expected));

      const urls = loadDiscoveredUrls(DISCOVERED_FILE);
      expect(urls).toEqual(expected);
    });

    test('returns empty array for invalid JSON', () => {
      fs.writeFileSync(DISCOVERED_FILE, 'not valid json');

      const urls = loadDiscoveredUrls(DISCOVERED_FILE);
      expect(urls).toEqual([]);
    });
  });

  describe('appendToRawData', () => {
    test('creates new file with metadata and first item', () => {
      const item = {
        id: '123',
        type: 'tweet',
        text: 'Test tweet'
      };

      appendToRawData(item, RAW_DATA_FILE, 'termsheetinator');

      const saved = JSON.parse(fs.readFileSync(RAW_DATA_FILE, 'utf-8'));
      expect(saved.metadata.username).toBe('termsheetinator');
      expect(saved.metadata.totalCount).toBe(1);
      expect(saved.items).toHaveLength(1);
      expect(saved.items[0].id).toBe('123');
    });

    test('appends to existing file', () => {
      // First item
      appendToRawData({ id: '1', type: 'tweet' }, RAW_DATA_FILE, 'termsheetinator');
      // Second item
      appendToRawData({ id: '2', type: 'tweet' }, RAW_DATA_FILE, 'termsheetinator');

      const saved = JSON.parse(fs.readFileSync(RAW_DATA_FILE, 'utf-8'));
      expect(saved.metadata.totalCount).toBe(2);
      expect(saved.items).toHaveLength(2);
      expect(saved.items[0].id).toBe('1');
      expect(saved.items[1].id).toBe('2');
    });

    test('does not append duplicate IDs', () => {
      const item = { id: '123', type: 'tweet' };
      appendToRawData(item, RAW_DATA_FILE, 'termsheetinator');
      appendToRawData(item, RAW_DATA_FILE, 'termsheetinator'); // Duplicate

      const saved = JSON.parse(fs.readFileSync(RAW_DATA_FILE, 'utf-8'));
      expect(saved.items).toHaveLength(1);
    });

    test('updates collectedAt timestamp on first write', () => {
      const before = Date.now();
      appendToRawData({ id: '1', type: 'tweet' }, RAW_DATA_FILE, 'termsheetinator');
      const after = Date.now();

      const saved = JSON.parse(fs.readFileSync(RAW_DATA_FILE, 'utf-8'));
      const collectedTimestamp = new Date(saved.metadata.collectedAt).getTime();
      expect(collectedTimestamp).toBeGreaterThanOrEqual(before);
      expect(collectedTimestamp).toBeLessThanOrEqual(after);
    });

    test('tracks content type counts', () => {
      appendToRawData({ id: '1', type: 'tweet' }, RAW_DATA_FILE, 'termsheetinator');
      appendToRawData({ id: '2', type: 'retweet' }, RAW_DATA_FILE, 'termsheetinator');
      appendToRawData({ id: '3', type: 'article' }, RAW_DATA_FILE, 'termsheetinator');

      const saved = JSON.parse(fs.readFileSync(RAW_DATA_FILE, 'utf-8'));
      expect(saved.metadata.contentTypes.tweets).toBe(1);
      expect(saved.metadata.contentTypes.retweets).toBe(1);
      expect(saved.metadata.contentTypes.articles).toBe(1);
    });
  });

  describe('loadRawData', () => {
    test('returns empty structure if file does not exist', () => {
      const data = loadRawData(RAW_DATA_FILE);
      expect(data.metadata.totalCount).toBe(0);
      expect(data.items).toEqual([]);
    });

    test('returns parsed data from file', () => {
      const expected = {
        metadata: { username: 'test', totalCount: 2 },
        items: [{ id: '1' }, { id: '2' }]
      };
      fs.writeFileSync(RAW_DATA_FILE, JSON.stringify(expected));

      const data = loadRawData(RAW_DATA_FILE);
      expect(data.metadata.totalCount).toBe(2);
      expect(data.items).toHaveLength(2);
    });

    test('returns empty structure for invalid JSON', () => {
      fs.writeFileSync(RAW_DATA_FILE, 'invalid');

      const data = loadRawData(RAW_DATA_FILE);
      expect(data.metadata.totalCount).toBe(0);
      expect(data.items).toEqual([]);
    });
  });

  describe('shouldSkipItem', () => {
    test('returns false if ID not in raw data', () => {
      const rawData = { items: [{ id: '1' }] };
      expect(shouldSkipItem('2', rawData)).toBe(false);
    });

    test('returns true if ID already in raw data', () => {
      const rawData = { items: [{ id: '1' }, { id: '2' }] };
      expect(shouldSkipItem('2', rawData)).toBe(true);
    });

    test('handles empty raw data', () => {
      const rawData = { items: [] };
      expect(shouldSkipItem('1', rawData)).toBe(false);
    });
  });

  describe('getCollectionStats', () => {
    test('returns stats for raw data', () => {
      appendToRawData({ id: '1', type: 'tweet' }, RAW_DATA_FILE, 'termsheetinator');
      appendToRawData({ id: '2', type: 'article' }, RAW_DATA_FILE, 'termsheetinator');

      const stats = getCollectionStats(RAW_DATA_FILE);
      expect(stats.total).toBe(2);
      expect(stats.byType.tweets).toBe(1);
      expect(stats.byType.articles).toBe(1);
    });

    test('returns zero stats for non-existent file', () => {
      const stats = getCollectionStats(RAW_DATA_FILE);
      expect(stats.total).toBe(0);
    });
  });
});

describe('ResumeManager class', () => {
  let manager;

  beforeEach(() => {
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true });
    }
    fs.mkdirSync(TEST_DIR, { recursive: true });

    manager = new ResumeManager({
      discoveredFile: DISCOVERED_FILE,
      rawDataFile: RAW_DATA_FILE,
      username: 'termsheetinator'
    });
  });

  afterEach(() => {
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true });
    }
  });

  test('initializes with empty state', () => {
    expect(manager.getDiscoveredCount()).toBe(0);
    expect(manager.getCollectedCount()).toBe(0);
  });

  test('adds discovered URL', () => {
    manager.addDiscoveredUrl('https://x.com/termsheetinator/status/1');
    expect(manager.getDiscoveredCount()).toBe(1);
  });

  test('does not add duplicate URLs', () => {
    const url = 'https://x.com/termsheetinator/status/1';
    manager.addDiscoveredUrl(url);
    manager.addDiscoveredUrl(url);
    expect(manager.getDiscoveredCount()).toBe(1);
  });

  test('saves discovered URLs to file', () => {
    manager.addDiscoveredUrl('https://x.com/termsheetinator/status/1');
    manager.saveDiscovered();

    const saved = JSON.parse(fs.readFileSync(DISCOVERED_FILE, 'utf-8'));
    expect(saved).toHaveLength(1);
  });

  test('removes URL from discovered after collection', () => {
    const url = 'https://x.com/termsheetinator/status/1';
    manager.addDiscoveredUrl(url);
    manager.saveDiscovered();

    manager.markAsCollected({ id: '1', type: 'tweet', url });

    const saved = JSON.parse(fs.readFileSync(DISCOVERED_FILE, 'utf-8'));
    expect(saved).toHaveLength(0);
  });

  test('appends to raw data on collection', () => {
    manager.markAsCollected({ id: '1', type: 'tweet', text: 'Test' });

    const saved = JSON.parse(fs.readFileSync(RAW_DATA_FILE, 'utf-8'));
    expect(saved.items).toHaveLength(1);
  });

  test('loads existing state on init', () => {
    // Pre-populate files
    fs.writeFileSync(DISCOVERED_FILE, JSON.stringify(['https://x.com/termsheetinator/status/1']));
    fs.writeFileSync(RAW_DATA_FILE, JSON.stringify({
      metadata: { username: 'termsheetinator', totalCount: 1 },
      items: [{ id: '1', type: 'tweet' }]
    }));

    const newManager = new ResumeManager({
      discoveredFile: DISCOVERED_FILE,
      rawDataFile: RAW_DATA_FILE,
      username: 'termsheetinator'
    });

    expect(newManager.getDiscoveredCount()).toBe(1);
    expect(newManager.getCollectedCount()).toBe(1);
  });

  test('isAlreadyCollected checks raw data', () => {
    manager.markAsCollected({ id: '1', type: 'tweet' });

    expect(manager.isAlreadyCollected('1')).toBe(true);
    expect(manager.isAlreadyCollected('2')).toBe(false);
  });
});
