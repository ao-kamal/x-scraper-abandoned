/**
 * Image Extractor
 *
 * Extracts image data from X/Twitter tweet articles
 */

/**
 * Check if an article contains any images
 * @param {Element|null} article - The article element
 * @returns {boolean}
 */
function hasImages(article) {
  if (!article) return false;

  // Check for tweet photo containers
  const hasTweetPhoto = article.querySelector('[data-testid="tweetPhoto"]') !== null;

  // Check for media images
  const hasMediaImages = article.querySelector('img[src*="/media/"]') !== null;

  // Check for card images (link previews)
  const hasCardImages = article.querySelector('[data-testid*="card"][data-testid*="media"] img') !== null;

  // Check for background images
  const elementsWithBg = article.querySelectorAll('[style*="background-image"]');
  let hasBgImages = false;
  for (const el of elementsWithBg) {
    const style = el.getAttribute('style') || '';
    if (style.includes('pbs.twimg.com') || style.includes('twimg.com')) {
      hasBgImages = true;
      break;
    }
  }

  return hasTweetPhoto || hasMediaImages || hasCardImages || hasBgImages;
}

/**
 * Extract background image URL from style attribute
 * @param {string} style - CSS style string
 * @returns {string|null}
 */
function extractBackgroundImageUrl(style) {
  if (!style) return null;

  const match = style.match(/url\(["']?([^"')]+)["']?\)/);
  if (match && match[1]) {
    // Only include if it's a media image
    if (match[1].includes('pbs.twimg.com') || match[1].includes('twimg.com')) {
      return cleanImageUrl(match[1]);
    }
  }
  return null;
}

/**
 * Clean image URL by removing sizing parameters
 * @param {string} url - Image URL
 * @returns {string}
 */
function cleanImageUrl(url) {
  if (!url) return '';

  // Remove query parameters
  const urlWithoutParams = url.split('?')[0];

  // Remove size suffixes like :small, :large, :medium
  return urlWithoutParams.replace(/:(small|medium|large)$/, '');
}

/**
 * Check if an image is an avatar/profile image
 * @param {HTMLImageElement} img - Image element
 * @returns {boolean}
 */
function isAvatarImage(img) {
  const src = img.src || '';

  // Check for profile images path
  if (src.includes('profile_images')) return true;

  // Check for small dimensions (avatars are typically small)
  // Note: naturalWidth/Height are not always available in JSDOM
  const width = img.naturalWidth || img.width || 0;
  const height = img.naturalHeight || img.height || 0;

  if (width > 0 && height > 0) {
    // Avatars are typically square and small
    if (width < 100 && height < 100 && Math.abs(width - height) < 10) {
      return true;
    }
  }

  return false;
}

/**
 * Check if an image is an icon/emoji/verification badge
 * @param {HTMLImageElement} img - Image element
 * @returns {boolean}
 */
function isIconImage(img) {
  const src = img.src || '';

  // Emoji images
  if (src.includes('emoji') || src.includes('twemoji')) return true;

  // Verification badges and icons
  if (src.includes('icon-verified') || src.includes('/icons/')) return true;

  // SVG icons
  if (src.endsWith('.svg')) return true;

  // Tiny images are likely icons
  const width = img.naturalWidth || img.width || 0;
  const height = img.naturalHeight || img.height || 0;
  if (width > 0 && height > 0 && (width < 50 || height < 50)) {
    return true;
  }

  return false;
}

/**
 * Get all image URLs from an article
 * @param {Element|null} article - The article element
 * @returns {string[]}
 */
function getImageUrls(article) {
  if (!article) return [];

  const urls = new Set();

  // 1. Extract from tweetPhoto containers (primary method)
  const photoContainers = article.querySelectorAll('[data-testid="tweetPhoto"]');
  for (const container of photoContainers) {
    // Try to get the actual image from the container
    const img = container.querySelector('img');
    if (img && img.src && !isAvatarImage(img) && !isIconImage(img)) {
      urls.add(cleanImageUrl(img.src));
    }

    // Also check for background images in the container
    const bgUrl = extractBackgroundImageUrl(container.getAttribute('style'));
    if (bgUrl) {
      urls.add(bgUrl);
    }
  }

  // 2. Extract from card images (link previews)
  const cardImages = article.querySelectorAll([
    '[data-testid="card.layoutLarge.media"] img',
    '[data-testid="card.layoutSmall.media"] img',
    '[data-testid*="card"] img'
  ].join(', '));

  for (const img of cardImages) {
    if (img.src && !isAvatarImage(img) && !isIconImage(img)) {
      urls.add(cleanImageUrl(img.src));
    }
  }

  // 3. Extract from background images
  const elementsWithBg = article.querySelectorAll('[style*="background-image"]');
  for (const el of elementsWithBg) {
    const style = el.getAttribute('style') || '';
    const bgUrl = extractBackgroundImageUrl(style);
    if (bgUrl) {
      urls.add(bgUrl);
    }
  }

  // 4. Extract from all img elements (fallback)
  const allImages = article.querySelectorAll('img');
  for (const img of allImages) {
    if (img.src &&
        !isAvatarImage(img) &&
        !isIconImage(img) &&
        (img.src.includes('/media/') || img.src.includes('twimg.com'))) {
      urls.add(cleanImageUrl(img.src));
    }
  }

  return Array.from(urls).filter(url => url.length > 0);
}

/**
 * Extract complete image data from an article
 * @param {Element|null} article - The article element
 * @returns {Object}
 */
function extractImagesFromArticle(article) {
  if (!article) {
    return {
      hasImage: false,
      imageCount: 0,
      imageUrls: [],
      isGallery: false,
    };
  }

  const imageUrls = getImageUrls(article);
  const imageCount = imageUrls.length;
  const hasImage = imageCount > 0;
  const isGallery = imageCount > 1;

  return {
    hasImage,
    imageCount,
    imageUrls,
    isGallery,
  };
}

module.exports = {
  hasImages,
  getImageUrls,
  extractImagesFromArticle,
  cleanImageUrl,
  isAvatarImage,
  isIconImage,
};
