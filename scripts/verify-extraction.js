const fs = require('fs');
const path = require('path');

const RAW_FILE = path.join(__dirname, '..', 'raw-data', 'termsheetinator-raw.json');
const CLEAN_FILE = path.join(__dirname, '..', 'raw-data', 'termsheetinator-raw-clean.json');

const data = JSON.parse(fs.readFileSync(RAW_FILE, 'utf-8'));

// Create clean copy without rawHtml
const clean = {
  metadata: data.metadata,
  items: data.items.map(item => {
    const { rawHtml, ...rest } = item;
    return rest;
  })
};

fs.writeFileSync(CLEAN_FILE, JSON.stringify(clean, null, 2));

console.log('EXTRACTION VERIFICATION REPORT');
console.log('==============================');
console.log(`Total items: ${data.items.length}`);
console.log(`Types: ${data.items.map(i => i.type).join(', ')}`);
console.log('');

data.items.forEach((item, i) => {
  console.log(`${i+1}. ${item.type.toUpperCase()} - ${item.id}`);
  console.log(`   Author: ${item.username?.split('\n')[0]}`);
  console.log(`   Timestamp: ${item.timestamp}`);
  console.log(`   Word Count: ${item.wordCount}`);
  console.log(`   Text Preview: ${item.text?.substring(0, 60).replace(/\n/g, ' ')}...`);
  console.log(`   hasImage: ${item.hasImage}, imageCount: ${item.imageCount}`);
  console.log(`   hasVideo: ${item.hasVideo}, videoPoster: ${item.videoPoster ? 'YES' : 'NO'}`);
  console.log(`   imageUrls: ${item.imageUrls?.length || 0} URLs`);
  console.log(`   isReply: ${item.isReply}, isRetweet: ${item.isRetweet}`);
  if (item.isXArticle) {
    console.log(`   Title: ${item.title?.substring(0, 50)}...`);
  }
  console.log('');
});

// Verification checks
console.log('\nVERIFICATION CHECKS');
console.log('==================');
let passCount = 0;
let failCount = 0;

data.items.forEach(item => {
  // Check 1: Has text or title
  if (!item.text && !item.title) {
    console.log(`FAIL ${item.id}: No text or title`);
    failCount++;
  } else {
    passCount++;
  }

  // Check 2: Word count is reasonable
  if (item.wordCount === undefined || item.wordCount === null) {
    console.log(`FAIL ${item.id}: Missing wordCount`);
    failCount++;
  } else {
    passCount++;
  }

  // Check 3: Has timestamp
  if (!item.timestamp) {
    console.log(`FAIL ${item.id}: Missing timestamp`);
    failCount++;
  } else {
    passCount++;
  }

  // Check 4: Image consistency
  if (item.hasImage && (!item.imageUrls || item.imageUrls.length === 0)) {
    console.log(`WARN ${item.id}: hasImage=true but no imageUrls`);
  }

  // Check 5: Video consistency
  if (item.hasVideo && item.videoPoster === undefined) {
    console.log(`WARN ${item.id}: hasVideo=true but videoPoster is undefined`);
  }
});

console.log(`\nChecks: ${passCount} passed, ${failCount} failed`);
console.log(`Clean file saved to: ${CLEAN_FILE}`);
