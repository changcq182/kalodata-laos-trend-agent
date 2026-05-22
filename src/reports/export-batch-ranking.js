import { getDb } from "../database/db.js";
import fs from "fs";
import path from "path";

const EXPORTS_DIR = "data/exports";

function escapeCsv(value) {
  if (value === null || value === undefined) return "";
  const text = String(value).replace(/"/g, '""');
  return `"${text}"`;
}

function toCsv(rows) {
  if (rows.length === 0) return "";

  const headers = Object.keys(rows[0]);

  const lines = [
    headers.map(escapeCsv).join(","),
    ...rows.map((row) => headers.map((header) => escapeCsv(row[header])).join(","))
  ];

  return lines.join("\n");
}

async function main() {
  fs.mkdirSync(EXPORTS_DIR, { recursive: true });

  // Find latest keyword-batch-summary-*.json
  const files = fs.readdirSync(EXPORTS_DIR);
  const summaryFiles = files
    .filter((f) => f.startsWith("keyword-batch-summary-") && f.endsWith(".json"))
    .map((f) => {
      const parts = f.replace("keyword-batch-summary-", "").replace(".json", "").split("-");
      const timestamp = parseInt(parts[0], 10);
      return { file: f, timestamp };
    })
    .sort((a, b) => b.timestamp - a.timestamp);

  if (summaryFiles.length === 0) {
    throw new Error("No keyword-batch-summary-*.json files found.");
  }

  const latestSummaryFile = summaryFiles[0].file;
  const summaryPath = path.join(EXPORTS_DIR, latestSummaryFile);
  console.log(`Reading latest batch summary from: ${summaryPath}`);

  const summaryData = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
  const successfulRuns = summaryData
    .filter((item) => item.status === "success" && item.run_id)
    .map((item) => item.run_id);

  if (successfulRuns.length === 0) {
    throw new Error("No successful runs found in the latest keyword batch summary.");
  }

  console.log(`Found ${successfulRuns.length} successful run IDs:`, successfulRuns);

  const db = getDb();

  const placeholders = successfulRuns.map(() => "?").join(",");
  const sql = `
    SELECT
      r.keyword,
      r.run_id,
      r.rank,
      r.product_name,
      r.price_text,
      r.revenue_text,
      r.item_sold_text,
      r.revenue_growth_rate_text,
      e.trend_score,
      e.laos_fit_score,
      e.risk_score,
      e.final_score,
      e.decision,
      e.reason
    FROM product_search_evaluations e
    JOIN product_search_results r ON r.id = e.product_search_result_id
    WHERE e.run_id IN (${placeholders})
    ORDER BY
      CASE e.decision
        WHEN 'shortlist' THEN 1
        WHEN 'watch' THEN 2
        ELSE 3
      END,
      e.final_score DESC
  `;

  const rows = db.prepare(sql).all(...successfulRuns);

  db.close();

  // Statistics
  const total = rows.length;
  let shortlistCount = 0;
  let watchCount = 0;
  let rejectCount = 0;

  for (const row of rows) {
    if (row.decision === "shortlist") shortlistCount++;
    else if (row.decision === "watch") watchCount++;
    else rejectCount++;
  }

  const timestamp = Date.now();
  const jsonPath = path.join(EXPORTS_DIR, `batch-product-ranking-${timestamp}.json`);
  const csvPath = path.join(EXPORTS_DIR, `batch-product-ranking-${timestamp}.csv`);

  fs.writeFileSync(jsonPath, JSON.stringify({
    exported_at: new Date().toISOString(),
    summary_source: latestSummaryFile,
    run_ids: successfulRuns,
    total,
    shortlist_count: shortlistCount,
    watch_count: watchCount,
    reject_count: rejectCount,
    rows
  }, null, 2), "utf8");

  fs.writeFileSync(csvPath, toCsv(rows), "utf8");

  console.log("\n==================================================");
  console.log("BATCH EXPORT COMPLETED");
  console.log("==================================================");
  console.log("Total rows compiled:", total);
  console.log(`Shortlist count: ${shortlistCount}`);
  console.log(`Watch count: ${watchCount}`);
  console.log(`Reject count: ${rejectCount}`);
  console.log("JSON saved to:", jsonPath);
  console.log("CSV saved to:", csvPath);

  console.log("\nTop 10 products:");
  console.table(rows.slice(0, 10).map((row) => ({
    keyword: row.keyword,
    rank: row.rank,
    product_name: row.product_name.slice(0, 60),
    final_score: row.final_score,
    decision: row.decision
  })));
}

main().catch((error) => {
  console.error("Export batch ranking report failed:");
  console.error(error);
  process.exit(1);
});
