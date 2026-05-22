import { execSync } from "child_process";
import fs from "fs";
import path from "path";

const EXPORTS_DIR = "data/exports";

function findLatestFile(prefix, extension) {
  if (!fs.existsSync(EXPORTS_DIR)) return null;
  const files = fs.readdirSync(EXPORTS_DIR);
  const matchingFiles = files
    .filter((f) => f.startsWith(prefix) && f.endsWith(extension))
    .map((f) => {
      const filePath = path.join(EXPORTS_DIR, f);
      const stat = fs.statSync(filePath);
      return { file: f, path: filePath, mtime: stat.mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);

  return matchingFiles.length > 0 ? matchingFiles[0].path : null;
}

async function main() {
  const startedAt = new Date().toISOString();
  const keywordBatchName = process.env.KEYWORD_BATCH || "laos_home_lifestyle_v1";
  const presetName = process.env.PRESET_NAME || "laos_safe_product_v0";

  console.log("==================================================");
  console.log("STARTING DAILY PIPELINE RUNNER");
  console.log("==================================================");
  console.log(`Started At: ${startedAt}`);
  console.log(`Keyword Batch: ${keywordBatchName}`);
  console.log(`Preset Name: ${presetName}`);
  console.log("==================================================\n");

  let status = "success";
  let errorMessage = null;

  try {
    // 1. Run Keyword Batch
    console.log("--> STEP 1: Running keyword batch collection and evaluation...");
    execSync("npm run run-keyword-batch", {
      env: {
        ...process.env,
        KEYWORD_BATCH: keywordBatchName,
        PRESET_NAME: presetName
      },
      stdio: "inherit"
    });

    // 2. Export Batch Ranking
    console.log("\n--> STEP 2: Aggregating evaluations and exporting batch ranking...");
    execSync("npm run export-batch-ranking", {
      env: process.env,
      stdio: "inherit"
    });

    // 3. Export Manual Review Report
    console.log("\n--> STEP 3: Generating manual review report...");
    execSync("npm run export-manual-review-report", {
      env: process.env,
      stdio: "inherit"
    });

  } catch (error) {
    status = "failed";
    errorMessage = error.message;
    console.error("\n[ERROR] Daily pipeline execution failed:");
    console.error(error);
  }

  const finishedAt = new Date().toISOString();

  // Find generated files
  const batchSummaryPath = findLatestFile("keyword-batch-summary-", ".json");
  const batchRankingJsonPath = findLatestFile("batch-product-ranking-", ".json");
  const batchRankingCsvPath = findLatestFile("batch-product-ranking-", ".csv");
  const manualReviewJsonPath = findLatestFile("manual-review-report-", ".json");
  const manualReviewCsvPath = findLatestFile("manual-review-report-", ".csv");

  const summary = {
    started_at: startedAt,
    finished_at: finishedAt,
    keyword_batch: keywordBatchName,
    preset_name: presetName,
    batch_summary_path: batchSummaryPath,
    batch_ranking_json_path: batchRankingJsonPath,
    batch_ranking_csv_path: batchRankingCsvPath,
    manual_review_json_path: manualReviewJsonPath,
    manual_review_csv_path: manualReviewCsvPath,
    status,
    error: errorMessage
  };

  const timestamp = Date.now();
  const summaryPath = path.join(EXPORTS_DIR, `daily-pipeline-summary-${timestamp}.json`);
  
  fs.mkdirSync(EXPORTS_DIR, { recursive: true });
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2), "utf8");

  console.log("\n==================================================");
  console.log(`DAILY PIPELINE RUN COMPLETED: ${status.toUpperCase()}`);
  console.log("==================================================");
  console.log("Summary saved to:", summaryPath);
  console.log(JSON.stringify(summary, null, 2));

  if (status === "failed") {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Daily pipeline runner process failed:");
  console.error(error);
  process.exit(1);
});
