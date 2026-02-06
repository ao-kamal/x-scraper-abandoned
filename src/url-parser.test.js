/**
 * URL Parser Tests
 *
 * Detect content type (tweet vs article) from X/Twitter URLs
 */

const { parseXUrl, isTweetUrl, isArticleUrl, extractId } = require('./url-parser');

describe('parseXUrl', () => {
  test('identifies standard tweet URL', () => {
    const url = 'https://x.com/termsheetinator/status/1758236482901234567';
    const result = parseXUrl(url);

    expect(result.type).toBe('tweet');
    expect(result.username).toBe('termsheetinator');
    expect(result.id).toBe('1758236482901234567');
  });

  test('identifies tweet URL with query params', () => {
    const url = 'https://x.com/termsheetinator/status/1758236482901234567?s=20&t=abc123';
    const result = parseXUrl(url);

    expect(result.type).toBe('tweet');
    expect(result.username).toBe('termsheetinator');
    expect(result.id).toBe('1758236482901234567');
  });

  test('identifies article URL', () => {
    const url = 'https://x.com/termsheetinator/articles/1893847562847123456';
    const result = parseXUrl(url);

    expect(result.type).toBe('article');
    expect(result.username).toBe('termsheetinator');
    expect(result.id).toBe('1893847562847123456');
  });

  test('identifies article URL with query params', () => {
    const url = 'https://x.com/termsheetinator/articles/1893847562847123456?s=20';
    const result = parseXUrl(url);

    expect(result.type).toBe('article');
    expect(result.id).toBe('1893847562847123456');
  });

  test('throws on invalid X URL', () => {
    const url = 'https://example.com/something';

    expect(() => parseXUrl(url)).toThrow('Invalid X URL');
  });

  test('throws on malformed status URL', () => {
    const url = 'https://x.com/termsheetinator/status/';

    expect(() => parseXUrl(url)).toThrow('Invalid X URL: missing ID');
  });

  test('throws on malformed article URL', () => {
    const url = 'https://x.com/termsheetinator/articles/';

    expect(() => parseXUrl(url)).toThrow('Invalid X URL: missing ID');
  });

  test('handles twitter.com domain', () => {
    const url = 'https://twitter.com/termsheetinator/status/1758236482901234567';
    const result = parseXUrl(url);

    expect(result.type).toBe('tweet');
    expect(result.username).toBe('termsheetinator');
  });

  test('is case insensitive for username', () => {
    const url = 'https://x.com/TermsheetInator/status/1758236482901234567';
    const result = parseXUrl(url);

    expect(result.username).toBe('termsheetinator');
  });
});

describe('isTweetUrl', () => {
  test('returns true for tweet URL', () => {
    expect(isTweetUrl('https://x.com/user/status/123')).toBe(true);
  });

  test('returns false for article URL', () => {
    expect(isTweetUrl('https://x.com/user/articles/123')).toBe(false);
  });

  test('returns false for non-X URL', () => {
    expect(isTweetUrl('https://example.com')).toBe(false);
  });
});

describe('isArticleUrl', () => {
  test('returns true for article URL', () => {
    expect(isArticleUrl('https://x.com/user/articles/123')).toBe(true);
  });

  test('returns false for tweet URL', () => {
    expect(isArticleUrl('https://x.com/user/status/123')).toBe(false);
  });

  test('returns false for non-X URL', () => {
    expect(isArticleUrl('https://example.com')).toBe(false);
  });
});

describe('extractId', () => {
  test('extracts ID from tweet URL', () => {
    expect(extractId('https://x.com/user/status/1758236482901234567'))
      .toBe('1758236482901234567');
  });

  test('extracts ID from article URL', () => {
    expect(extractId('https://x.com/user/articles/1893847562847123456'))
      .toBe('1893847562847123456');
  });

  test('returns null for invalid URL', () => {
    expect(extractId('https://example.com')).toBeNull();
  });
});
