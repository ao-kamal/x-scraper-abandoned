/**
 * URL Parser
 *
 * Detect content type (tweet vs article) from X/Twitter URLs
 */

/**
 * Parse an X/Twitter URL and extract metadata
 * @param {string} url - The URL to parse
 * @returns {Object} - Parsed result with type, username, id
 * @throws {Error} - If URL is invalid
 */
function parseXUrl(url) {
  // Handle both x.com and twitter.com domains
  const xDomainRegex = /^https:\/\/(?:x\.com|twitter\.com)/i;

  if (!xDomainRegex.test(url)) {
    throw new Error('Invalid X URL: not an X/Twitter domain');
  }

  // Parse the URL
  let parsed;
  try {
    parsed = new URL(url);
  } catch (e) {
    throw new Error('Invalid X URL: malformed URL');
  }

  // Extract path components
  const pathParts = parsed.pathname.split('/').filter(Boolean);

  if (pathParts.length < 3) {
    throw new Error('Invalid X URL: missing ID');
  }

  const username = pathParts[0].toLowerCase();
  const contentType = pathParts[1];
  const id = pathParts[2];

  if (!id) {
    throw new Error('Invalid X URL: missing ID');
  }

  // Determine content type
  let type;
  if (contentType === 'status') {
    type = 'tweet';
  } else if (contentType === 'articles') {
    type = 'article';
  } else {
    throw new Error(`Invalid X URL: unknown content type "${contentType}"`);
  }

  return {
    type,
    username,
    id,
  };
}

/**
 * Check if URL is a tweet URL
 * @param {string} url - The URL to check
 * @returns {boolean}
 */
function isTweetUrl(url) {
  try {
    const result = parseXUrl(url);
    return result.type === 'tweet';
  } catch (e) {
    return false;
  }
}

/**
 * Check if URL is an article URL
 * @param {string} url - The URL to check
 * @returns {boolean}
 */
function isArticleUrl(url) {
  try {
    const result = parseXUrl(url);
    return result.type === 'article';
  } catch (e) {
    return false;
  }
}

/**
 * Extract ID from X/Twitter URL
 * @param {string} url - The URL to parse
 * @returns {string|null} - The ID or null if invalid
 */
function extractId(url) {
  try {
    const result = parseXUrl(url);
    return result.id;
  } catch (e) {
    return null;
  }
}

module.exports = {
  parseXUrl,
  isTweetUrl,
  isArticleUrl,
  extractId,
};
