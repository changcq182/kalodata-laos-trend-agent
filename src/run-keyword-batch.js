import { getDb } from "./database/db.js";
import { KEYWORD_BATCHES } from "./config/product-keyword-batches.js";
import { execSync } from "child_process";
import fs from "fs";
import path from "path";

const OUTPUT_DIR = "data/exports";

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const summary = [];
  const db = getDb();

  // Load configuration from environment variables
  const keywordBatchName = process.env.KEYWORD_BATCH || "laos_home_lifestyle_v1";
  const presetName = process.env.PRESET_NAME || "laos_safe_product_v0";

  console.log(`Loading keyword batch: ${keywordBatchName}`);
  console.log(`Using filter preset: ${presetName}`);

  const keywordBatch = KEYWORD_BATCHES[keywordBatchName];
  if (!keywordBatch) {
    throw new Error(`Keyword batch "${keywordBatchName}" not found in config.`);
  }

  console.log(`Starting keyword batch run with ${keywordBatch.length} keywords...`);

  for (const item of keywordBatch) {
    const keyword = item.keyword;
    const note = item.note || "";

    console.log(`\n==================================================`);
    console.log(`PROCESSING KEYWORD: ${keyword} (${note})`);
    console.log(`==================================================`);

    const started_at = new Date().toISOString();
    let status = "failed";
    let productsParsed = 0;
    let runId = null;
    let errorMessage = null;
    let reportJsonPath = null;
    let reportCsvPath = null;

    try {
      // Run the preset collector
      console.log(`Running collector for keyword: "${keyword}"...`);
      execSync("npm run apply-product-filter-preset", {
        env: {
          ...process.env,
          SEARCH_KEYWORD: keyword,
          PRESET_NAME: presetName
        },
        stdio: "inherit"
      });

      // Get the run ID from database
      const latestRun = db
        .prepare(`
          SELECT id, status
          FROM collection_runs
          WHERE source_section = 'product_filter_preset'
          ORDER BY id DESC
          LIMIT 1
        `)
        .get();

      if (latestRun) {
        runId = latestRun.id;
        if (latestRun.status === "success") {
          status = "success";
        } else {
          status = "failed";
          errorMessage = "Collector run status in database is failed";
        }
      } else {
        errorMessage = "No run entry found in database after collector run";
      }

      if (status === "success" && runId) {
        // Count products from SQLite
        const productCountRow = db
          .prepare(`
            SELECT COUNT(*) as count
            FROM product_search_results
            WHERE run_id = ?
          `)
          .get(runId);
        productsParsed = productCountRow ? productCountRow.count : 0;

        // Run evaluator
        console.log(`Running evaluator for latest run (run_id: ${runId})...`);
        execSync("npm run evaluate-product-search", {
          env: process.env,
          stdio: "inherit"
        });

        // Run exporter and capture stdout to parse JSON/CSV report paths
        console.log(`Running exporter for latest run (run_id: ${runId})...`);
        const exportStdout = execSync("npm run export-product-search-report", {
          env: process.env,
          encoding: "utf8"
        });
        
        console.log(exportStdout);

        // Parse paths
        const lines = exportStdout.split("\n");
        for (const line of lines) {
          if (line.includes("JSON:")) {
            reportJsonPath = line.split("JSON:")[1].trim();
          }
          if (line.includes("CSV:")) {
            reportCsvPath = line.split("CSV:")[1].trim();
          }
        }
      } else {
        throw new Error(errorMessage || "Collector execution failed.");
      }

    } catch (err) {
      status = "failed";
      errorMessage = err.message;
      console.error(`Error processing keyword "${keyword}":`, err.message);

      // Check if error contains indicators of CAPTCHA/checkpoint/login
      const lowercaseErr = err.message.toLowerCase();
      const isSecurityCheckpoint =
        lowercaseErr.includes("captcha") ||
        lowercaseErr.includes("verification") ||
        lowercaseErr.includes("login") ||
        lowercaseErr.includes("security") ||
        lowercaseErr.includes("checkpoint") ||
        lowercaseErr.includes("sign in");

      summary.push({
        keyword,
        keyword_note: note,
        keyword_batch: keywordBatchName,
        preset_name: presetName,
        status,
        products_parsed: productsParsed,
        run_id: runId,
        error: errorMessage,
        started_at,
        finished_at: new Date().toISOString(),
        report_json_path: reportJsonPath,
        report_csv_path: reportCsvPath
      });

      // Write summary JSON before exiting to preserve progress
      const timestamp = Date.now();
      const summaryPath = path.join(OUTPUT_DIR, `keyword-batch-summary-${timestamp}.json`);
      fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2), "utf8");
      console.log(`Saved partial batch summary to: ${summaryPath}`);

      if (isSecurityCheckpoint) {
        console.error("CAPTCHA / Checkpoint / Login error detected! Aborting the batch runner.");
        db.close();
        process.exit(1);
      } else {
        console.log("Aborting batch run on error to prevent cascading issues.");
        db.close();
        process.exit(1);
      }
    }

    const finished_at = new Date().toISOString();
    summary.push({
      keyword,
      keyword_note: note,
      keyword_batch: keywordBatchName,
      preset_name: presetName,
      status,
      products_parsed: productsParsed,
      run_id: runId,
      error: errorMessage,
      started_at,
      finished_at,
      report_json_path: reportJsonPath,
      report_csv_path: reportCsvPath
    });

    console.log(`Keyword "${keyword}" processed successfully. Status: ${status}, Products: ${productsParsed}, Run ID: ${runId}`);
    
    // Brief delay between keywords
    console.log("Waiting 5 seconds before the next keyword...");
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }

  db.close();

  const timestamp = Date.now();
  const summaryPath = path.join(OUTPUT_DIR, `keyword-batch-summary-${timestamp}.json`);
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2), "utf8");

  console.log(`\n==================================================`);
  console.log(`BATCH KEYWORD RUN COMPLETED`);
  console.log(`==================================================`);
  console.log(`Summary JSON saved to: ${summaryPath}`);
  console.table(summary.map(s => ({
    keyword: s.keyword,
    note: s.keyword_note,
    status: s.status,
    products: s.products_parsed,
    run_id: s.run_id,
    error: s.error ? s.error.slice(0, 50) : "N/A"
  })));
}

main().catch((error) => {
  console.error("Batch keyword runner failed:");
  console.error(error);
  process.exit(1);
});
