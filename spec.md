# @termsheetinator Tweet Archive Spec

## Project Overview

Complete archive of all tweets from https://x.com/termsheetinator ported to Obsidian vault as individual Markdown files following PKM conventions.

**Account Type:** B2B agency services (lead gen, sales outreach, client acquisition, agency operations)

---

## Goals

1. **Complete preservation** - Every tweet, reply, quote, and retweet historically available
2. **Obsidian-native format** - Individual `.md` files with proper frontmatter per vault conventions
3. **One-session collection** - Optimized to scrape start-to-finish without manual intervention
4. **Reviewable processing** - Categorization happens after collection, can review before finalizing
5. **Full enrichment** - Metadata for filtering: media types, reply chains, quotes, retweets

---

## Architecture Decisions

### Scraping Approach

**Chosen:** Dev-browser server (Playwright) with manual login persistence

**Rationale:**
- User already has working infrastructure (`~/.claude/skills/dev-browser`)
- Avoids dealing with auth tokens, cookies, or CAPTCHA challenges
- Reuses existing scraper patterns from `fetch-and-expand-v2.mjs` and `scrape-profile.mjs`
- Twitter/X requires login for profile scraping beyond ~50 tweets

**Tradeoffs:**
- Requires manual login setup before first run
- Browser instance must remain running during scrape
- More resource-intensive than API alternatives

**Alternative considered:** Third-party frontends (Nitter) - rejected due to reliability concerns and incomplete data

### Data Completeness

**Include:**
- Original tweets (type: tweet)
- Replies (type: tweet, isReply: true)
- Quote tweets (type: tweet, hasQuote: true)
- Retweets (type: retweet) - includes endorsement signal

**Exclude:**
- Engagement metrics (likes, RTs, replies) - user specified skip
- Media downloads - URLs only, fetch on-demand
- Full reply threads under tweets - capture URL only

### Output Structure

**Format:** One file per tweet

**Location:** `C:\Users\USER\Documents\ObsidianVault\Clippings\`

**Filename Strategy:**
- Primary: `topic-slug-termsheetinator.md` (inferred from content)
- Fallback: `YYYY-MM-DD-termsheetinator.md` (when topic unclear)

**Rationale for one-file-per-tweet:**
- Aligns with PKM atomic note philosophy
- Enables linking individual tweets via [[wiki links]]
- Fine-grained categorization per tweet
- Granular search/retrieval

**Tradeoff:** Creates thousands of files. Mitigation: Flat Clippings/ folder per vault conventions.

### Content Format

**Frontmatter (YAML):**
```yaml
---
author: "@termsheetinator"
tweet_date: YYYY-MM-DD
processed_date: YYYY-MM-DD
url: https://x.com/termsheetinator/status/...
categories: [topic1, topic2, topic3]
type: tweet  # tweet, retweet, or article
status: active
hasThread: false
hasQuote: true
isReply: false
hasImage: false
hasVideo: false
hasArticle: false  # true if contains embedded article
quotedAuthor: "@username"  # if hasQuote
tweetId: "1234567890"
---
```

**Article Frontmatter (YAML):**
```yaml
---
author: "@termsheetinator"
article_date: YYYY-MM-DD
processed_date: YYYY-MM-DD
url: https://x.com/termsheetinator/articles/...
categories: [topic1, topic2, topic3]
type: article
status: active
hasCoverImage: false
hasEmbeddedTweets: false
wordCount: 1250
articleId: "1234567890"
---
```

**Body Format:**
```markdown
Tweet text content preserved exactly as written.

## Quoted Tweet
> Quoted tweet text goes here
> — @quotedAuthor

## Related
- [[related-topic-termsheetinator]]
- [[category-note]]
```

**Quote Formatting Rationale:**
- Standard Markdown blockquote for readability
- Clear attribution header separates from main content
- Preserves context of what they were responding to

### Two-Pass Architecture

**Pass 1: Collection (Browser-Dependent)**
- Scrape all content raw → `raw-data/termsheetinator-raw.json`
- Fast extraction only: URL, text, timestamp, media flags, raw HTML
- No categorization, no Markdown generation
- Rate limiting is the only constraint
- Save progress every N scrolls for crash recovery

**Pass 2: Processing (Offline)**
- Read from JSON → categorize → write Markdown
- Can batch process, review, retry
- No browser needed, no rate limits
- Can change categorization logic and re-run
- Optional: Review `pending-review.json` before finalizing

**Benefits of Two-Pass:**

| Aspect | During Scrape | Collect First |
|--------|--------------|---------------|
| **Retry cost** | Re-scrape (slow, risky) | Re-categorize (instant) |
| **Review workflow** | Can't see all content first | See everything, then decide |
| **Browser uptime** | Hours (fragile) | Minutes (just collection) |
| **Categorization time** | Rushed (rate limit pressure) | Relaxed (offline) |
| **Selector breaks** | Lose work in progress | Raw data already saved |

**Intermediate Data Format:**

`raw-data/termsheetinator-raw.json`:
```json
{
  "metadata": {
    "username": "termsheetinator",
    "collectedAt": "2026-02-03T10:30:00Z",
    "totalCount": 1247,
    "contentTypes": { "tweets": 1100, "articles": 5, "retweets": 142 }
  },
  "items": [
    {
      "id": "1758236482901234567",
      "type": "tweet",
      "url": "https://x.com/termsheetinator/[URL_FORMAT_TBD]/1758236482901234567",
      "text": "Cold email is still the best way to get B2B clients...",
      "timestamp": "2024-01-15T14:30:00Z",
      "hasImage": false,
      "hasVideo": false,
      "hasQuote": false,
      "isReply": false,
      "rawHtml": "<article>...</article>"
    },
    {
      "id": "1893847562847123456",
      "type": "article",
      "url": "https://x.com/termsheetinator/[URL_FORMAT_TBD]/1893847562847123456",
      "title": "The Cold Outreach Playbook",
      "text": "Full article text with paragraphs...",
      "timestamp": "2024-05-20T09:00:00Z",
      "hasCoverImage": true,
      "wordCount": 1847,
      "rawHtml": "<article>...</article>"
    }
  ]
}
```

### Resume/Crash Recovery

**Strategy:** State tracking per pass

**Pass 1 (Collection):**
1. Save discovered URLs to `discovered-urls.json` every 10 scrolls
2. Save extracted content to `raw-data/termsheetinator-raw.json` immediately after each extraction
3. On restart: Load existing raw data, skip already-collected IDs

**Pass 2 (Processing):**
1. Read raw data file
2. Check which items already have Markdown files (by ID)
3. Process only unprocessed items
4. Idempotent: Can re-run safely

**Rationale:**
- Separation of concerns: collection vs processing
- Raw data becomes source of truth
- Can re-categorize without re-scraping
- Allows review workflow between passes

### Server Management

**Chosen:** Auto-start dev-browser server if not running

**Implementation:**
1. Check if server responding on `http://localhost:9222`
2. If not, spawn server process: `cd ~/.claude/skills/dev-browser && ./server.sh`
3. Wait for server ready before proceeding
4. Keep server running after scrape (user can stop manually)

**Rationale:** Removes manual step, script is fully self-contained.

### Selector Discovery & Validation

**Chosen:** Smoke test before full collection

**Purpose:** Discover working selectors rather than assume they work

**Implementation:**
1. **Discover Tweet Selectors:**
   - Navigate to a known tweet from @termsheetinator
   - Attempt extraction using candidate selectors
   - If extraction fails, try alternative selector patterns
   - Log working selectors for collection phase
2. **Discover Article Selectors (if applicable):**
   - Check if @termsheetinator has any articles in their timeline
   - If found, attempt to discover article-specific selectors
   - Log whether articles are present and if selectors work
3. If no working selectors found for tweets (critical), abort with diagnostic output
4. If articles exist but selectors can't be determined, log warning and skip articles

**Benefit:** Adapts to current X/Twitter DOM, discovers selectors dynamically rather than hardcoding assumptions.

---

## Technical Implementation

### DOM Selectors (From Existing Scripts - To Validate)

These selectors come from your working scripts (`fetch-and-expand-v2.mjs`, `scrape-profile.mjs`) but must be validated during smoke testing as X/Twitter changes frequently:

**Tweet Selectors (TBD if still valid):**
- Tweet container: `article[data-testid="tweet"]`
- Tweet text: `[data-testid="tweetText"]`
- Username: `[data-testid="User-Name"] a[href^="/"]`
- Timestamp: `time` (within article)
- Status link: `a[href*="/status/"]`
- Media image: `[data-testid="tweetPhoto"]`
- Media video: `[data-testid="videoPlayer"]` or `video`
- Quote tweet container: `[data-testid="quoteTweet"]`
- Retweet indicator: `[data-testid="socialContext"]` (contains "reposted")

**X Article (Long-form) Selectors:**
- Container: `[data-testid="twitterArticleReadView"]`
- Title: `[data-testid="twitter-article-title"]`
- Body: `[data-testid="longformRichTextComponent"]`
- Cover image: `[data-testid="articleCoverImage"]`

**Note:** X Articles use `/status/` URLs (same as tweets), not a separate `/i/articles/` pattern. Detection is done via the `twitterArticleReadView` selector during extraction.

### X Articles (Long-form Content) Handling

**Challenge:** X introduced "Articles" (formerly Twitter Notes) - long-form content with potentially different structure than standard tweets.

**Requirements (What, not How):**
1. **Detect articles** during discovery phase (may have different URL pattern or DOM markers)
2. **Extract article-specific metadata:**
   - Title (articles have titles, tweets don't)
   - Full body text (longer format, preserve paragraphs)
   - Cover image flag (if present)
   - Word count
3. **Preserve formatting:** Headers, lists, bold/italic, links
4. **Content type flag:** `type: article` (distinct from `tweet` and `retweet`)
5. **Filename handling:** Use article title for slug when available
6. **Enhanced categorization:** Use title + content for better category inference

**Implementation Notes:**
- URL patterns, DOM selectors, and detection logic to be determined during smoke testing
- If @termsheetinator has no articles, the scraper should gracefully handle standard tweets only
- If articles exist but selectors are unknown, log for manual inspection

### Rate Limiting

**Settings:**
- Between actions: 10-20 seconds (randomized)
- Scroll phase delay: 2 seconds (same page, less aggressive)
- Page timeout: 20 seconds
- Selector timeout: 12 seconds
- Max consecutive errors: 3 (then abort)

**Rationale:** Conservative to avoid account flags. Twitter/X has aggressive rate limiting.

### Error Handling

**Categories:**
1. **Unavailable tweet** (deleted, suspended, doesn't exist) → Mark status: unavailable, archive file with minimal metadata
2. **Rate limited** → Wait 60s, retry current tweet
3. **Page load error** → Reload (max 5 reloads), then skip
4. **No content detected** → Mark status: no_content, archive minimal file
5. **Consecutive errors (3+)** → Abort with error message

### Categorization Strategy (Pass 2)

**Approach:** Human-in-the-loop with batch review option

**Expected categories for B2B agency content:**
- lead-generation
- cold-outreach
- sales-strategy
- client-acquisition
- agency-operations
- pricing-models
- case-studies
- linkedin-strategy
- email-marketing
- b2b-sales
- service-delivery
- positioning
- niches
- retainer-models
- outreach-automation
- playbooks
- frameworks
- systems

**Two-Phase Categorization:**

**Phase 1: Auto-Categorization (Script)**
1. Extract keywords/phrases from content
2. Match against category patterns
3. Assign categories with confidence scores
4. Flag low-confidence items for review

**Phase 2: Review (Optional - Human)**
1. Script outputs `pending-review.json` with flagged items
2. User reviews uncertain categorizations
3. User edits categories directly in JSON
4. Re-run processor to apply corrections

**Filename Selection (Post-Categorization):**
- Use primary category as topic slug
- Date fallback when categories are ambiguous
- Article: Use title-derived slug when available

---

## Execution Plan

### Pass 1: Collection (Browser-Dependent)

#### Phase 1.1: Validation
- [ ] Validate DOM selectors on known tweet (via `smoke-test.ts`)
- [ ] Validate article selectors (if account has articles)
- [ ] Load existing collection state (if resuming)

**Usage:**
```bash
cd ~/.claude/skills/dev-browser && npx tsx ~/Documents/termsheetinator-archive/scripts/smoke-test.ts
```

#### Phase 1.2: Discovery (Scroll Phase)
- [ ] Navigate to https://x.com/termsheetinator
- [ ] Scroll timeline, collect all content URLs
- [ ] **Detect content type:**
  - Standard tweets (via `time` element links)
  - Articles (via `/i/articles/` URL pattern)
  - Retweets (via `socialContext` text detection)
- [ ] Filter: include retweets, originals, replies, articles
- [ ] Save progress every 10 scrolls to `discovered-urls.json`
- [ ] Continue until no new content (100 empty scrolls) or target reached

**Usage:**
```bash
cd ~/.claude/skills/dev-browser && npx tsx ~/Documents/termsheetinator-archive/scripts/discover.ts
```

**Resuming:** The script automatically resumes from `discovered-urls.json` if interrupted.

#### Phase 1.3: Extraction (Collection Phase)
- [ ] For each discovered URL:
  - [ ] Skip if already in `raw-data/termsheetinator-raw.json`
  - [ ] Navigate to content page
  - [ ] **If article URL:**
    - [ ] Extract: title, body, author, timestamp, cover image flag, word count
    - [ ] Preserve raw HTML for backup
  - [ ] **If tweet URL:**
    - [ ] Extract: text, author, timestamp, media flags, quote info, reply context
    - [ ] Preserve raw HTML for backup
  - [ ] Append to `raw-data/termsheetinator-raw.json` immediately
  - [ ] Remove from `discovered-urls.json`
  - [ ] Random delay 10-20s before next

**Usage:**
```bash
cd ~/.claude/skills/dev-browser && npx tsx ~/Documents/termsheetinator-archive/scripts/extract.ts
```

#### Phase 1.4: Collection Complete
- [ ] Remove `discovered-urls.json`
- [ ] Generate collection summary
- [ ] Print raw data statistics

---

### Pass 2: Processing (Offline)

#### Phase 2.1: Load Raw Data
- [ ] Read `raw-data/termsheetinator-raw.json`
- [ ] Check which items already have Markdown files (by ID)
- [ ] Create list of items to process

#### Phase 2.2: Auto-Categorization
- [ ] For each unprocessed item:
  - [ ] Extract keywords/phrases from content
  - [ ] Match against category patterns
  - [ ] Assign categories with confidence scores
  - [ ] Flag items with low confidence (< 0.7) for review
  - [ ] Determine filename (topic-slug or date fallback)

#### Phase 2.3: Review (Optional)
- [ ] Export flagged items to `pending-review.json`
- [ ] User reviews and edits categories
- [ ] Import corrections back to processing queue

#### Phase 2.4: Markdown Generation
- [ ] For each item:
  - [ ] Generate frontmatter from metadata + categories
  - [ ] Format body text with proper Markdown
  - [ ] Handle quote tweets (blockquote formatting)
  - [ ] Handle articles (preserve headers, lists, links)
  - [ ] Write to `ObsidianVault/Clippings/`
  - [ ] Add backlinks to Related section

#### Phase 2.5: Processing Complete
- [ ] Generate final summary
- [ ] Print statistics by content type and category
- [ ] Output list of files created

---

## Output Schema

### File Structure
```
C:\Users\USER\Documents\ObsidianVault\Clippings\
├── lead-generation-termsheetinator.md
├── cold-outreach-termsheetinator.md
├── 2024-03-15-termsheetinator.md
├── agency-pricing-termsheetinator.md
└── ... (thousands of files)
```

### Example Output File

**File:** `cold-email-strategy-termsheetinator.md`

```markdown
---
author: "@termsheetinator"
tweet_date: 2024-01-15
processed_date: 2026-02-03
url: https://x.com/termsheetinator/status/1746239847563
categories: [cold-outreach, email-marketing, b2b-sales]
type: tweet
status: active
hasThread: false
hasQuote: false
isReply: false
hasImage: true
hasVideo: false
tweetId: "1746239847563"
---

The best cold emails don't sell. They start conversations.

3 questions that get replies:
1. Are you the right person for [outcome]?
2. Would you be open to a 2-min idea?
3. What's your current approach to [problem]?

Stop pitching. Start asking.

## Related
- [[linkedin-outreach-termsheetinator]]
- [[b2b-sales]]
- [[cold-outreach]]
```

### Example Article File

**File:** `cold-outreach-playbook-termsheetinator.md`

```markdown
---
author: "@termsheetinator"
article_date: 2024-05-20
processed_date: 2026-02-03
url: https://x.com/termsheetinator/articles/1893847562847
categories: [cold-outreach, b2b-sales, lead-generation, playbooks]
type: article
status: active
hasCoverImage: true
hasEmbeddedTweets: true
wordCount: 1847
articleId: "1893847562847"
---

# The Cold Outreach Playbook That Generated $2M in Pipeline

Most agencies struggle with outreach because they copy what everyone else is doing. Here's the system that actually works.

## The Problem With Traditional Cold Email

Everyone sends the same template:

> "Hi [Name], I noticed you're [Company]. We help companies like yours [Result]. Want to chat?"

This gets 0.5% reply rates because it's all about you, not them.

## The Pattern Interrupt Approach

Instead of pitching, start with observation + curiosity.

**Bad:** "We help agencies get more clients"
**Good:** "Noticed you shifted from done-for-you to coaching - what's driving that?"

The second email gets 15-20% reply rates because:
1. It shows you actually looked at their business
2. It doesn't ask for anything
3. It invites them to share their expertise

## The 3-Email Sequence

### Email 1: Observation (Day 1)
Subject: Quick question about [specific thing]

Body:
- Observation about their business
- Genuine question (not a setup for your pitch)
- No links, no pitch, no CTA

### Email 2: Value First (Day 4)
Subject: [Relevant insight]

Body:
- Share something useful related to their business
- Could be a tool, a tactic, a connection
- Still no pitch

### Email 3: Soft CTA (Day 7)
Subject: Worth a conversation?

Body:
- Reference previous emails
- Brief mention of what you do
- Soft ask: "Worth a 10-min chat to see if there's synergy?"

## Why This Works

By the time you mention what you do, you've:
- Demonstrated you understand their business
- Provided value without asking for anything
- Built a micro-relationship

Most people skip straight to pitch #3. That's why they fail.

## Related
- [[linkedin-outreach-termsheetinator]]
- [[b2b-sales]]
- [[agency-lead-generation]]
- [[pattern-interrupt]]
```

### Example Retweet File

**File:** `client-retention-advice-termsheetinator.md`

```markdown
---
author: "@termsheetinator"
tweet_date: 2024-02-20
processed_date: 2026-02-03
url: https://x.com/someexpert/status/175823746352
categories: [client-retention, agency-operations]
type: retweet
status: active
hasThread: false
hasQuote: false
isReply: false
hasImage: false
hasVideo: false
tweetId: "175823746352"
original_author: "@someexpert"
---

[Retweet of @someexpert]

Your biggest retention lever isn't results. It's communication.

Clients don't churn because you failed.
They churn because they felt ignored.

Weekly updates > monthly reports.

## Related
- [[agency-operations]]
- [[client-retention]]
```

---

## Risk Mitigation

| Risk | Mitigation |
|------|------------|
| Twitter changes selectors | Smoke test before Pass 1; clear error message if broken |
| Rate limiting during Pass 1 | Conservative delays; auto-retry with backoff; resume capability |
| Browser crash during Pass 1 | Progress saved every 10 scrolls; resume from last state |
| Power/internet failure | Resume from `discovered-urls.json` and raw data on restart |
| Account lockout | Conservative rate limiting; no aggressive scraping patterns |
| Pass 2 categorization wrong | Review `pending-review.json`; edit and re-run processor |
| Duplicate files | Pre-write existence check by ID in Pass 2 |
| Filename collisions | Append counter if slug collision occurs |
| Want different categories later | Re-run Pass 2 with new categorization logic (no re-scrape) |

---

## Success Criteria

### Pass 1 (Collection)
- [ ] All discoverable content collected (tweets + replies + retweets + articles)
- [ ] Raw data saved to `raw-data/termsheetinator-raw.json`
- [ ] Each item has: id, type, url, text, timestamp, media flags
- [ ] Articles include: title, word count, cover image flag
- [ ] Raw HTML preserved for backup/debugging
- [ ] Resume capability tested (kill and restart mid-collection)
- [ ] Collection summary generated with content type breakdown

### Pass 2 (Processing)
- [ ] All items from raw data converted to Markdown
- [ ] Each piece of content has individual file in Clippings/
- [ ] Proper frontmatter on every file per vault conventions
- [ ] Categories inferred automatically with confidence scores
- [ ] Low-confidence items flagged for review
- [ ] Quote tweets formatted with blockquote and attribution
- [ ] Articles preserve full formatting (headers, lists, links)
- [ ] Articles use title slug filenames
- [ ] No duplicate files (idempotent writes working)
- [ ] Can re-run processor without re-collecting
- [ ] Final summary generated with statistics

---

## Post-Collection Actions (Between Passes)

After Pass 1 completes:

1. **Review raw data**: Inspect `raw-data/termsheetinator-raw.json` for completeness
2. **Backup**: Copy raw data file as backup before processing
3. **Sample check**: Verify a few items manually in browser
4. **Launch Pass 2**: Run processor to generate Markdown

## Post-Processing Actions (After Pass 2)

After Pass 2 completes:

1. **Review flagged items**: Check `pending-review.json` for uncertain categorizations
2. **Index generation** (optional): Create `termsheetinator-index.md` with backlinks to all content by category
3. **Cross-linking**: Add backlinks between related content
4. **Vault integration**: Sync Obsidian, verify files appear correctly
5. **Insight extraction**: Query, search, and analyze patterns in your PKM

## Re-Processing (Without Re-Collection)

If you want to change categorization later:

1. Delete or move existing Markdown files
2. Modify categorization logic
3. Re-run Pass 2 only
4. New Markdown files generated with updated categories

---

## Implementation Notes

### Dependencies
- Node.js/Bun runtime
- Playwright (via dev-browser skill)
- Existing dev-browser server at `~/.claude/skills/dev-browser`

### Files Created During Run

**Pass 1 (Collection):**
- `discovered-urls.json` - Temporary, deleted on Pass 1 completion
- `raw-data/termsheetinator-raw.json` - Intermediate data, preserve as source of truth
- `collection-state.json` - Resume state for crash recovery

**Pass 2 (Processing):**
- `pending-review.json` - Optional, items flagged for human review
- `C:\Users\USER\Documents\ObsidianVault\Clippings\*.md` - Final archive

### Expected Duration

**Pass 1 (Collection):**
- Discovery phase: 10-30 minutes
- Extraction phase: 10-20 seconds per item
- Total for 1000 items: ~4-6 hours with rate limiting
- Browser needed: Entire duration

**Pass 2 (Processing):**
- Auto-categorization: ~1-2 minutes for 1000 items
- Review phase (optional): User-dependent
- Markdown generation: ~30 seconds for 1000 items
- Total: ~2-5 minutes (without review)
- Browser needed: None

### Concurrency
- Single-threaded by design (rate limiting requirement in Pass 1)
- No parallel page loads
- Pass 2 can be parallelized (no rate limits)

---

## Future Enhancements (Out of Scope)

- Incremental updates (Pass 1: Collect only new items since last run)
- Media download and local embedding (enhance Pass 2)
- Sentiment analysis in frontmatter (Pass 2 enhancement)
- Thread reconstruction (link related tweets in Related section)
- Engagement tracking over time (periodic re-scrape via Pass 1)
- Full-text search index generation (Pass 2 output)
- Alternative categorization algorithms (swap Pass 2 logic)
- Export to other formats (CSV, SQLite from raw data)

