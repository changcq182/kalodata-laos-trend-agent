import { initDb } from "../database/db.js";
import fs from "fs";
import path from "path";

const OUTPUT_DIR = "data/exports";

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
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const db = initDb();

  const latestRun = db
    .prepare(`
      SELECT id
      FROM collection_runs
      WHERE status = 'success' AND source_section IN ('product_search', 'product_filter_preset')
      ORDER BY id DESC
      LIMIT 1
    `)
    .get();

  if (!latestRun) {
    throw new Error("No successful product search collection run found.");
  }

  const rows = db
    .prepare(`
      SELECT
        r.rank,
        e.keyword,
        r.product_name,
        r.price_text,
        r.price_min_vnd,
        r.price_max_vnd,
        r.revenue_text,
        r.revenue_vnd,
        r.revenue_growth_rate_text,
        r.revenue_growth_rate,
        r.item_sold_text,
        r.item_sold_count,
        r.avg_unit_price_text,
        r.avg_unit_price_vnd,
        r.creator_count,
        r.creator_conversion_rate,
        r.video_revenue_vnd,
        e.trend_score,
        e.laos_fit_score,
        e.risk_score,
        e.final_score,
        e.decision,
        e.reason
      FROM product_search_evaluations e
      JOIN product_search_results r ON r.id = e.product_search_result_id
      WHERE e.run_id = ?
      ORDER BY
        CASE e.decision
          WHEN 'shortlist' THEN 1
          WHEN 'watch' THEN 2
          ELSE 3
        END,
        e.final_score DESC
    `)
    .all(latestRun.id);

  const timestamp = Date.now();

  const jsonPath = path.join(OUTPUT_DIR, `product-search-report-run-${latestRun.id}-${timestamp}.json`);
  const csvPath = path.join(OUTPUT_DIR, `product-search-report-run-${latestRun.id}-${timestamp}.csv`);

  fs.writeFileSync(jsonPath, JSON.stringify({
    run_id: latestRun.id,
    exported_at: new Date().toISOString(),
    total: rows.length,
    rows
  }, null, 2), "utf8");

  fs.writeFileSync(csvPath, toCsv(rows), "utf8");

  console.log("Product search evaluation report exported.");
  console.log("Run ID:", latestRun.id);
  console.log("Rows:", rows.length);
  console.log("JSON:", jsonPath);
  console.log("CSV:", csvPath);

  console.log("\nTop results (sorted by final_score):");
  console.table(rows.map((row) => ({
    rank: row.rank,
    product_name: row.product_name.slice(0, 60),
    final_score: row.final_score,
    decision: row.decision,
    risk_score: row.risk_score
  })));

  db.close();
}

main().catch((error) => {
  console.error("Export product search evaluation report failed:");
  console.error(error);
  process.exit(1);
});
