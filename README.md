# Termsheetinator Archive

> **Status: ABANDONED (70% Complete)**

A Twitter/X content archival system designed to extract and preserve tweets, threads, articles, and media from the @termsheetinator account (and others) into a structured format suitable for Obsidian vaults.

## Why Abandoned?

This project became a significant **time sink** due to the inherent fragility of scraping X/Twitter:

1. **X's DOM Virtualization** - Tweets are constantly added/removed from the DOM as you scroll, making reliable extraction extremely difficult
2. **Anti-Scraping Measures** - Rate limits, login walls, and dynamic content loading create endless edge cases
3. **Thread Detection Complexity** - Distinguishing actual thread tweets from unrelated tweets by the same author requires heuristics that are never 100% reliable
4. **Maintenance Burden** - Every time X changes their frontend, the extraction logic breaks

The effort required to achieve production-grade reliability far exceeds the value for a personal archival project.

## What Was Built

### Scripts

- **`scripts/discover.ts`** - Scrolls through a Twitter profile and collects all content URLs
- **`scripts/extract.ts`** - Extracts full content from discovered URLs with thread-aware clustering

### Features Implemented

- ✅ Timeline discovery with resume capability
- ✅ Rate limiting and error handling
- ✅ Support for all tweet types (standard, images, videos, GIFs, articles, polls, spaces)
- ✅ Thread detection using time-based clustering
- ✅ Bidirectional scrolling for thread completeness
- ✅ Poll/space detection and graceful skip
- ✅ X Articles (long-form) extraction
- ✅ Quote tweet handling

### Architecture

```
Discovery → URL Collection → Extraction → Raw Data → (Future: Transform → Obsidian)
```

## Usage (If You Want to Tinker)

```bash
# Discovery
npx tsx scripts/discover.ts

# Extraction
npx tsx scripts/extract.ts
```

## Project Stats

- **Lines of Code**: ~1,500
- **Test Coverage**: Manual only
- **Success Rate**: ~95% (threads occasionally miss tweets due to DOM virtualization)
- **Time Invested**: Too much

## Lessons Learned

1. **Don't scrape X** - Their anti-bot measures make it a nightmare
2. **Use the API** - If you need Twitter data, pay for the API or use a service
3. **Archive.org** - For static content, the Wayback Machine is more reliable
4. **Screenshot tools** - Sometimes a simple screenshot tool is better than complex extraction

## License

MIT - Do whatever you want with this code, but don't expect it to work reliably.

---

*Created with Claude Code, abandoned with regret.*
