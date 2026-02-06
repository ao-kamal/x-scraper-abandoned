/**
 * Resume Manager
 *
 * Crash recovery and state persistence for Pass 1 collection
 */

const fs = require('fs');
const path = require('path');

/**
 * Ensure directory exists for file path
 * @param {string} filePath - File path
 */
function ensureDir(filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/**
 * Save discovered URLs to file
 * @param {string[]} urls - Array of discovered URLs
 * @param {string} filePath - Path to save file
 */
function saveDiscoveredUrls(urls, filePath) {
  ensureDir(filePath);
  fs.writeFileSync(filePath, JSON.stringify(urls, null, 2));
}

/**
 * Load discovered URLs from file
 * @param {string} filePath - Path to load file
 * @returns {string[]} - Array of URLs or empty array
 */
function loadDiscoveredUrls(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf-8');
      const data = JSON.parse(content);
      // Handle both formats: simple array or object with items array
      if (Array.isArray(data)) {
        return data;
      }
      if (data.items && Array.isArray(data.items)) {
        return data.items.map(item => item.url).filter(Boolean);
      }
      return [];
    }
  } catch (e) {
    // Invalid JSON or other error
  }
  return [];
}

/**
 * Append item to raw data file (creates if doesn't exist)
 * @param {Object} item - Item to append
 * @param {string} filePath - Path to raw data file
 * @param {string} username - Account username
 */
function appendToRawData(item, filePath, username) {
  ensureDir(filePath);

  let data;

  if (fs.existsSync(filePath)) {
    try {
      data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    } catch (e) {
      // Invalid JSON, start fresh
      data = null;
    }
  }

  if (!data) {
    // Initialize new data structure
    data = {
      metadata: {
        username,
        collectedAt: new Date().toISOString(),
        totalCount: 0,
        contentTypes: {
          tweets: 0,
          retweets: 0,
          articles: 0
        }
      },
      items: []
    };
  }

  // Check for duplicate
  const existingIds = new Set(data.items.map(i => i.id));
  if (existingIds.has(item.id)) {
    return; // Skip duplicate
  }

  // Add item
  data.items.push(item);
  data.metadata.totalCount++;

  // Track content type (map singular to plural keys)
  const typeMap = {
    tweet: 'tweets',
    retweet: 'retweets',
    article: 'articles'
  };
  const typeKey = typeMap[item.type] || 'tweets';
  data.metadata.contentTypes[typeKey]++;

  // Save back to file
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

/**
 * Load raw data from file
 * @param {string} filePath - Path to raw data file
 * @returns {Object} - Raw data structure
 */
function loadRawData(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    }
  } catch (e) {
    // Invalid JSON or other error
  }

  return {
    metadata: {
      totalCount: 0,
      contentTypes: {}
    },
    items: []
  };
}

/**
 * Check if item should be skipped (already collected)
 * @param {string} id - Item ID
 * @param {Object} rawData - Raw data structure
 * @returns {boolean}
 */
function shouldSkipItem(id, rawData) {
  const existingIds = new Set(rawData.items.map(i => i.id));
  return existingIds.has(id);
}

/**
 * Get collection statistics
 * @param {string} filePath - Path to raw data file
 * @returns {Object} - Statistics
 */
function getCollectionStats(filePath) {
  const data = loadRawData(filePath);

  return {
    total: data.metadata.totalCount,
    byType: data.metadata.contentTypes || {}
  };
}

/**
 * ResumeManager class for state management
 */
class ResumeManager {
  constructor(options) {
    this.discoveredFile = options.discoveredFile;
    this.rawDataFile = options.rawDataFile;
    this.username = options.username;

    this.discoveredUrls = new Set(loadDiscoveredUrls(this.discoveredFile));
    this.rawData = loadRawData(this.rawDataFile);
  }

  /**
   * Add a discovered URL
   * @param {string} url - URL to add
   */
  addDiscoveredUrl(url) {
    this.discoveredUrls.add(url);
  }

  /**
   * Get count of discovered URLs
   * @returns {number}
   */
  getDiscoveredCount() {
    return this.discoveredUrls.size;
  }

  /**
   * Get count of collected items
   * @returns {number}
   */
  getCollectedCount() {
    return this.rawData.metadata.totalCount;
  }

  /**
   * Save discovered URLs to file
   */
  saveDiscovered() {
    saveDiscoveredUrls([...this.discoveredUrls], this.discoveredFile);
  }

  /**
   * Mark item as collected
   * @param {Object} item - Item to save
   */
  markAsCollected(item) {
    // Add to raw data
    appendToRawData(item, this.rawDataFile, this.username);

    // Update in-memory raw data
    this.rawData = loadRawData(this.rawDataFile);

    // Remove from discovered if URL is present
    if (item.url) {
      this.discoveredUrls.delete(item.url);
      this.saveDiscovered();
    }
  }

  /**
   * Check if item is already collected
   * @param {string} id - Item ID
   * @returns {boolean}
   */
  isAlreadyCollected(id) {
    return shouldSkipItem(id, this.rawData);
  }
}

module.exports = {
  ResumeManager,
  saveDiscoveredUrls,
  loadDiscoveredUrls,
  appendToRawData,
  loadRawData,
  shouldSkipItem,
  getCollectionStats
};
