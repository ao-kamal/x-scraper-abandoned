# Tweet Type Taxonomy for @termsheetinator Archive

This document catalogs every tweet type we need to handle, with DOM exploration notes.

## DOM Selector Reference

### Core Selectors (Validated)

| Element | Selector | Notes |
|---------|----------|-------|
| Tweet container | `article[data-testid="tweet"]` | Main wrapper for all tweets |
| Username | `[data-testid="User-Name"]` | Contains display name + handle |
| Tweet text | `[data-testid="tweetText"]` | Main content text |
| Timestamp | `time` | ISO datetime in `datetime` attribute |
| Status URL | `a[href*="/status/"]` | Link contains tweet ID |
| Image | `[data-testid="tweetPhoto"]` | One or more images |
| Video | `[data-testid="videoPlayer"]` | Native video player |
| Video component | `[data-testid="videoComponent"]` | Video wrapper |
| Reply button | `[data-testid="reply"]` | Engagement metric |
| Retweet button | `[data-testid="retweet"]` | Engagement metric |
| Like button | `[data-testid="like"]` | Engagement metric (shows "unlike" if liked) |
| Bookmark | `[data-testid="bookmark"]` | Engagement metric |
| Social context | `[data-testid="socialContext"]` | Retweet indicator |
| Caret/menu | `[data-testid="caret"]` | Tweet menu button |

### X Article Selectors (Long-form)

| Element | Selector | Notes |
|---------|----------|-------|
| Article container | `[data-testid="twitterArticleReadView"]` | Only present on article pages |
| Article title | `[data-testid="twitter-article-title"]` | Article headline |
| Article body | `[data-testid="longformRichTextComponent"]` | Full article content |
| Article cover | `[data-testid="article-cover-image"]` | Cover image for article cards |

### Quote Tweet Detection

Quote tweets do NOT have a dedicated `data-testid`. Detection method:
1. Look for links to `/status/` URLs with different tweet IDs
2. Exclude `/photo/` and `/analytics` links
3. The quoted content appears as a preview card or embedded tweet

---

## Primary Content Types

### 1. Standard Tweet

**Description:** Plain text tweet
**Example:** https://x.com/termsheetinator/status/2017998867862839595

**DOM Characteristics:**
- `article[data-testid="tweet"]` with `[data-testid="tweetText"]`
- No `[data-testid="tweetPhoto"]`
- No `[data-testid="videoPlayer"]`
- No social context indicating retweet

```json
{
  "testIds": ["tweetText", "User-Name", "reply", "retweet", "like", "bookmark"],
  "hasImage": false,
  "hasVideo": false,
  "isReply": true,
  "isRetweet": false,
  "hasQuote": false
}
```

### 2. Tweet with Image(s)

**Description:** Tweet containing one or more images
**Example:** https://x.com/termsheetinator/status/2017645908016697610?s=20

**DOM Characteristics:**
- `[data-testid="tweetPhoto"]` present
- Images accessible via `[data-testid="tweetPhoto"] img`
- Image URLs are `pbs.twimg.com` CDN links

```json
{
  "testIds": ["tweetText", "tweetPhoto", "User-Name", "reply", "retweet", "like", "bookmark"],
  "hasImage": true,
  "hasVideo": false,
  "imageCount": 1,
  "imageUrls": ["https://pbs.twimg.com/media/..."]
}
```

---

### 3. Tweet with Video

**Description:** Tweet containing native video
**Example:** https://x.com/eCom_Amin/status/2018699404677382482?s=20

**DOM Characteristics:**
- `[data-testid="videoPlayer"]` present
- `[data-testid="videoComponent"]` wrapper
- May also have `[data-testid="tweetPhoto"]` (thumbnail/poster)
- Video src is blob URL, poster image available

```json
{
  "testIds": ["tweetText", "videoPlayer", "videoComponent", "tweetPhoto", "User-Name"],
  "hasImage": true,
  "hasVideo": true,
  "videoPoster": "https://pbs.twimg.com/amplify_video_thumb/..."
}
```

---

### 4. Tweet with GIF

**Description:** Tweet with animated GIF
**Example:** https://x.com/BowTiedKong/status/2018832384100032930?s=20

**DOM Characteristics:**
- GIFs are treated as videos on X
- Uses `[data-testid="videoPlayer"]` and `[data-testid="videoComponent"]`
- No dedicated `gifPlayer` testid found

```json
{
  "testIds": ["tweetText", "videoPlayer", "videoComponent", "tweetPhoto"],
  "hasImage": true,
  "hasVideo": true,
  "isGif": true
}
```

---

### 5. Quote Tweet

**Description:** Tweet quoting another tweet
**Example:** https://x.com/termsheetinator/status/2018703260329148891?s=20

**DOM Characteristics:**
- Does NOT have `[data-testid="quoteTweet"]` (this selector doesn't exist)
- Detection: Look for links to `/status/` with different tweet ID than current
- Quoted content appears as preview card or embedded tweet
- May have `[data-testid="article-cover-image"]` if quoting X Article

```json
{
  "testIds": ["tweetText", "tweetPhoto", "User-Name"],
  "hasQuote": true,
  "quotedId": "123456789",
  "quotedUrl": "https://x.com/user/status/...",
  "quotedText": "Quoted tweet content"
}
```

**Detection Method:**
```javascript
const currentId = url.match(/status\/(\d+)/)?.[1];
const allLinks = Array.from(article.querySelectorAll('a[href*="/status/"]'));
const quotedLink = allLinks.find(a => {
  const href = a.getAttribute('href') || '';
  const match = href.match(/status\/(\d+)/);
  return match && match[1] !== currentId &&
         !href.includes('/photo/') && !href.includes('/analytics');
});
```

---

### 6. Reply Tweet

**Description:** Reply to another user's tweet
**Example:** https://x.com/termsheetinator/status/2017309648890499467?s=20

**DOM Characteristics:**
- May show "Replying to @username" text
- Page shows conversation thread with multiple articles
- First article might not be the target - must match by tweet ID

**Note:** When navigating to a reply URL, the page shows the full conversation. Must identify the target tweet by matching the tweet ID from the URL to the article's status link.

---

### 7. Thread Tweet (Part of Thread)

**Description:** One tweet in a multi-tweet thread
**Example:** https://x.com/corbin_braun/status/1996989332301963528?s=20

**DOM Characteristics:**
- Multiple `article[data-testid="tweet"]` elements from same author
- Same author tweets sorted chronologically form the thread
- Thread position determined by timestamp ordering

**Thread Analysis:**
```javascript
// Collect all articles from same author
const sameAuthorTweets = articles
  .filter(t => t.author === targetAuthor)
  .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

// Determine position
const position = sameAuthorTweets.findIndex(t => t.tweetId === targetId);
const isThreadStart = position === 0;
const isThreadMiddle = position > 0 && position < threadLength - 1;
const isThreadEnd = position === threadLength - 1;
```

---

### 8. Retweet with Quote (Quote of Retweet)

**Description:** Retweet with added comment
**Example:** https://x.com/justinskycak/status/2018594806839087116?s=20

**DOM Characteristics:**
- `[data-testid="socialContext"]` contains "reposted" text
- Has `[data-testid="article-cover-image"]` if quoting X Article
- Combines retweet indicator + quote content

```json
{
  "testIds": ["socialContext", "article-cover-image", "tweetText"],
  "isRetweet": true,
  "hasQuote": true,
  "originalAuthor": "quoted_username"
}
```

---

### 9. X Article (Long-form)

**Description:** Long-form article published on X
**Example:** https://x.com/whotfiszackk/status/2018527083165806941?s=20

**DOM Characteristics (Article Page):**
- `[data-testid="twitterArticleReadView"]` - Main container
- `[data-testid="twitter-article-title"]` - Article title
- `[data-testid="longformRichTextComponent"]` - Full article body
- `[data-testid="tweetPhoto"]` - Cover image

**DOM Characteristics (Article Card in Timeline):**
- `[data-testid="article-cover-image"]` - Preview card
- `[data-testid="card.layoutLarge.media"]` - Card layout

```json
{
  "type": "article",
  "testIds": ["twitterArticleReadView", "twitter-article-title", "longformRichTextComponent"],
  "title": "Article Title",
  "wordCount": 1847,
  "hasCoverImage": true
}
```

---

### 10. Poll Tweet

**Description:** Tweet containing a poll
**Example:** https://x.com/CEOLandshark/status/2002700601038434379?s=20

**DOM Characteristics:**
- `[data-testid="cardPoll"]` - Poll container (when poll is active)
- `[data-testid="pollOption"]` - Individual poll options
- Polls expire and may disappear after end date

**Note:** Polls may not be visible if expired. Consider polls as optional content.

---

### 11. Space Tweet

**Description:** Tweet linking to a Twitter/X Space
**Example:** https://x.com/DejaRu22/status/2006579205535092891?s=20

**DOM Characteristics:**
- `[data-testid="wrapperView"]` present
- May contain "Space" text reference
- Space may be ended/unavailable when viewed later

**Note:** Space availability is transient. Spaces are optional content.
