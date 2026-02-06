/**
 * Smoke Test Script
 *
 * Uses the tested SmokeTester module to discover working selectors.
 * Run this first to validate selectors against current X/Twitter DOM.
 *
 * Usage:
 *   cd ~/.claude/skills/dev-browser && npx tsx ~/Documents/termsheetinator-archive/scripts/smoke-test.ts
 */

import { connect } from "@/client.js";
import * as fs from "fs";
import * as path from "path";

// Import tested module
const { SmokeTester } = require("../src/smoke-tester.js");

const USERNAME = "termsheetinator";
const OUTPUT_DIR = "C:\\Users\\USER\\Documents\\termsheetinator-archive";

async function runSmokeTest() {
  console.log("🔍 Starting smoke test...\n");

  const client = await connect();
  const tester = new SmokeTester({
    serverUrl: "http://localhost:9222",
  });

  try {
    // Run the smoke test using the tested module
    const result = await tester.run(client, USERNAME);

    // Save results
    const outputPath = path.join(OUTPUT_DIR, "smoke-test-results.json");
    fs.writeFileSync(outputPath, JSON.stringify(result, null, 2));

    if (result.canProceed) {
      console.log("\n✅ Smoke test PASSED - Ready for collection\n");
      console.log("Tweet selectors discovered:");
      console.log(result.tweetSelectors.selectors);
    } else {
      console.log("\n❌ Smoke test FAILED\n");
      console.log("Error:", result.tweetSelectors.error);
      process.exit(1);
    }

    await tester.cleanup(client);
    await client.disconnect();

    return result;
  } catch (error) {
    console.error("\n❌ Smoke test failed with error:", error);
    await tester.cleanup(client);
    await client.disconnect();
    process.exit(1);
  }
}

// Run if executed directly
if (require.main === module) {
  runSmokeTest();
}

export { runSmokeTest };
