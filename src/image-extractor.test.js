/**
 * Image Extractor Tests
 *
 * Tests for extracting image data from X/Twitter tweets
 */

const { extractImagesFromArticle, hasImages, getImageUrls, cleanImageUrl } = require('./image-extractor');

describe('hasImages', () => {
  test('returns false for null article', () => {
    expect(hasImages(null)).toBe(false);
  });

  test('returns false for article with no images', () => {
    const article = {
      querySelector: jest.fn().mockReturnValue(null),
      querySelectorAll: jest.fn().mockReturnValue([]),
    };
    expect(hasImages(article)).toBe(false);
  });

  test('returns true when tweetPhoto element exists', () => {
    const article = {
      querySelector: jest.fn((selector) => {
        if (selector === '[data-testid="tweetPhoto"]') return { tagName: 'DIV' };
        return null;
      }),
      querySelectorAll: jest.fn().mockReturnValue([]),
    };
    expect(hasImages(article)).toBe(true);
  });

  test('returns true when media images exist', () => {
    const article = {
      querySelector: jest.fn((selector) => {
        if (selector === '[data-testid="tweetPhoto"]') return null;
        if (selector === 'img[src*="/media/"]') return { tagName: 'IMG' };
        return null;
      }),
      querySelectorAll: jest.fn().mockReturnValue([]),
    };
    expect(hasImages(article)).toBe(true);
  });
});

describe('getImageUrls', () => {
  test('returns empty array for null article', () => {
    expect(getImageUrls(null)).toEqual([]);
  });

  test('returns empty array when no images found', () => {
    const article = {
      querySelectorAll: jest.fn().mockReturnValue([]),
    };
    expect(getImageUrls(article)).toEqual([]);
  });

  test('filters out avatar images', () => {
    const mockImg = { src: 'https://pbs.twimg.com/media/abc123.jpg' };
    const mockAvatarImg = { src: 'https://pbs.twimg.com/profile_images/123/avatar.jpg' };

    const article = {
      querySelectorAll: jest.fn((selector) => {
        if (selector === '[data-testid="tweetPhoto"]') {
          // Return containers with querySelector method
          return [
            {
              querySelector: jest.fn().mockReturnValue(mockImg),
              getAttribute: jest.fn().mockReturnValue(null),
            },
            {
              querySelector: jest.fn().mockReturnValue(mockAvatarImg),
              getAttribute: jest.fn().mockReturnValue(null),
            },
          ];
        }
        return [];
      }),
    };
    const result = getImageUrls(article);
    expect(result).toHaveLength(1);
    expect(result[0]).toBe('https://pbs.twimg.com/media/abc123.jpg');
  });

  test('extracts from tweetPhoto containers', () => {
    const mockImg = { src: 'https://pbs.twimg.com/media/photo1.jpg' };
    const mockContainer = {
      querySelector: jest.fn().mockReturnValue(mockImg),
      getAttribute: jest.fn().mockReturnValue(null),
    };
    const article = {
      querySelectorAll: jest.fn((selector) => {
        if (selector === '[data-testid="tweetPhoto"]') return [mockContainer];
        return [];
      }),
    };
    const result = getImageUrls(article);
    expect(result).toContain('https://pbs.twimg.com/media/photo1.jpg');
  });

  test('handles multiple images in gallery', () => {
    const mockContainers = [
      {
        querySelector: jest.fn().mockReturnValue({ src: 'https://pbs.twimg.com/media/1.jpg' }),
        getAttribute: jest.fn().mockReturnValue(null),
      },
      {
        querySelector: jest.fn().mockReturnValue({ src: 'https://pbs.twimg.com/media/2.jpg' }),
        getAttribute: jest.fn().mockReturnValue(null),
      },
      {
        querySelector: jest.fn().mockReturnValue({ src: 'https://pbs.twimg.com/media/3.jpg' }),
        getAttribute: jest.fn().mockReturnValue(null),
      },
      {
        querySelector: jest.fn().mockReturnValue({ src: 'https://pbs.twimg.com/media/4.jpg' }),
        getAttribute: jest.fn().mockReturnValue(null),
      },
    ];
    const article = {
      querySelectorAll: jest.fn((selector) => {
        if (selector === '[data-testid="tweetPhoto"]') return mockContainers;
        return [];
      }),
    };
    const result = getImageUrls(article);
    expect(result).toHaveLength(4);
    expect(result).toEqual([
      'https://pbs.twimg.com/media/1.jpg',
      'https://pbs.twimg.com/media/2.jpg',
      'https://pbs.twimg.com/media/3.jpg',
      'https://pbs.twimg.com/media/4.jpg',
    ]);
  });

  test('deduplicates image URLs', () => {
    const mockContainers = [
      {
        querySelector: jest.fn().mockReturnValue({ src: 'https://pbs.twimg.com/media/same.jpg' }),
        getAttribute: jest.fn().mockReturnValue(null),
      },
      {
        querySelector: jest.fn().mockReturnValue({ src: 'https://pbs.twimg.com/media/same.jpg' }),
        getAttribute: jest.fn().mockReturnValue(null),
      },
    ];
    const article = {
      querySelectorAll: jest.fn((selector) => {
        if (selector === '[data-testid="tweetPhoto"]') return mockContainers;
        return [];
      }),
    };
    const result = getImageUrls(article);
    expect(result).toHaveLength(1);
  });

  test('extracts from link preview cards', () => {
    const mockCardImg = { src: 'https://pbs.twimg.com/card_img/123.jpg' };
    const article = {
      querySelectorAll: jest.fn((selector) => {
        if (selector.includes('card')) {
          return [mockCardImg];
        }
        return [];
      }),
    };

    const result = getImageUrls(article);

    expect(result).toHaveLength(1);
    expect(result[0]).toBe('https://pbs.twimg.com/card_img/123.jpg');
  });

  test('extracts background images from style attribute', () => {
    const mockDiv = {
      getAttribute: jest.fn().mockReturnValue('background-image: url("https://pbs.twimg.com/media/bg.jpg")'),
    };
    const article = {
      querySelectorAll: jest.fn((selector) => {
        if (selector.includes('background-image')) return [mockDiv];
        return [];
      }),
    };

    const result = getImageUrls(article);

    expect(result).toHaveLength(1);
    expect(result[0]).toBe('https://pbs.twimg.com/media/bg.jpg');
  });

  test('handles empty src attributes', () => {
    const mockImages = [
      { src: '' },
      { src: 'https://pbs.twimg.com/media/valid.jpg' },
    ];
    const article = {
      querySelectorAll: jest.fn((selector) => {
        if (selector === 'img') return mockImages;
        return [];
      }),
    };

    const result = getImageUrls(article);
    expect(result).toHaveLength(1);
    expect(result[0]).toBe('https://pbs.twimg.com/media/valid.jpg');
  });
});

describe('extractImagesFromArticle', () => {
  test('returns complete image data structure', () => {
    const mockContainers = [
      {
        querySelector: jest.fn().mockReturnValue({ src: 'https://pbs.twimg.com/media/1.jpg' }),
        getAttribute: jest.fn().mockReturnValue(null),
      },
      {
        querySelector: jest.fn().mockReturnValue({ src: 'https://pbs.twimg.com/media/2.jpg' }),
        getAttribute: jest.fn().mockReturnValue(null),
      },
    ];
    const article = {
      querySelector: jest.fn().mockReturnValue(mockContainers[0]),
      querySelectorAll: jest.fn((selector) => {
        if (selector === '[data-testid="tweetPhoto"]') return mockContainers;
        return [];
      }),
    };

    const result = extractImagesFromArticle(article);

    expect(result).toEqual({
      hasImage: true,
      imageCount: 2,
      imageUrls: [
        'https://pbs.twimg.com/media/1.jpg',
        'https://pbs.twimg.com/media/2.jpg',
      ],
      isGallery: true,
    });
  });

  test('returns correct structure for single image', () => {
    const mockImg = { src: 'https://pbs.twimg.com/media/single.jpg' };
    const article = {
      querySelector: jest.fn((selector) => {
        if (selector === '[data-testid="tweetPhoto"]') return { tagName: 'DIV' };
        return null;
      }),
      querySelectorAll: jest.fn((selector) => {
        if (selector === '[data-testid="tweetPhoto"]') {
          return [{
            querySelector: jest.fn().mockReturnValue(mockImg),
            getAttribute: jest.fn().mockReturnValue(null),
          }];
        }
        return [];
      }),
    };

    const result = extractImagesFromArticle(article);

    expect(result).toEqual({
      hasImage: true,
      imageCount: 1,
      imageUrls: ['https://pbs.twimg.com/media/single.jpg'],
      isGallery: false,
    });
  });

  test('returns correct structure for no images', () => {
    const article = {
      querySelector: jest.fn().mockReturnValue(null),
      querySelectorAll: jest.fn().mockReturnValue([]),
    };

    const result = extractImagesFromArticle(article);

    expect(result).toEqual({
      hasImage: false,
      imageCount: 0,
      imageUrls: [],
      isGallery: false,
    });
  });
});

describe('Image filtering edge cases', () => {
  test('filters out emoji images', () => {
    const mockEmoji = { src: 'https://abs.twimg.com/emoji/v2/72x72/1f600.png' };
    const mockPhoto = { src: 'https://pbs.twimg.com/media/photo.jpg' };

    const article = {
      querySelectorAll: jest.fn((selector) => {
        if (selector === 'img') return [mockEmoji, mockPhoto];
        return [];
      }),
    };

    const result = getImageUrls(article);
    expect(result).toHaveLength(1);
    expect(result[0]).not.toContain('emoji');
  });

  test('filters out verified badge icons', () => {
    const mockBadge = { src: 'https://abs.twimg.com/responsive-web/client-web/icon-verified.png' };
    const mockPhoto = { src: 'https://pbs.twimg.com/media/photo.jpg' };

    const article = {
      querySelectorAll: jest.fn((selector) => {
        if (selector === 'img') return [mockBadge, mockPhoto];
        return [];
      }),
    };

    const result = getImageUrls(article);
    expect(result).toHaveLength(1);
  });

  test('handles SVG images correctly', () => {
    const mockSvg = { src: 'https://abs.twimg.com/icons/icon.svg' };
    const mockPhoto = { src: 'https://pbs.twimg.com/media/photo.jpg' };

    const article = {
      querySelectorAll: jest.fn((selector) => {
        if (selector === 'img') return [mockSvg, mockPhoto];
        return [];
      }),
    };

    const result = getImageUrls(article);
    expect(result).toHaveLength(1);
    expect(result[0]).toBe('https://pbs.twimg.com/media/photo.jpg');
  });
});

describe('cleanImageUrl', () => {
  test('removes query parameters', () => {
    const url = 'https://pbs.twimg.com/media/photo.jpg?name=small&format=jpg';
    expect(cleanImageUrl(url)).toBe('https://pbs.twimg.com/media/photo.jpg');
  });

  test('removes size suffixes', () => {
    expect(cleanImageUrl('https://pbs.twimg.com/media/photo.jpg:small')).toBe('https://pbs.twimg.com/media/photo.jpg');
    expect(cleanImageUrl('https://pbs.twimg.com/media/photo.jpg:large')).toBe('https://pbs.twimg.com/media/photo.jpg');
    expect(cleanImageUrl('https://pbs.twimg.com/media/photo.jpg:medium')).toBe('https://pbs.twimg.com/media/photo.jpg');
  });

  test('returns empty string for null/undefined', () => {
    expect(cleanImageUrl(null)).toBe('');
    expect(cleanImageUrl(undefined)).toBe('');
    expect(cleanImageUrl('')).toBe('');
  });
});
