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
      WHERE status = 'success'
      ORDER BY id DESC
      LIMIT 1
    `)
    .get();

  if (!latestRun) {
    throw new Error("No successful collection run found.");
  }

  const rows = db
    .prepare(`
      SELECT
        p.rank,
        p.product_name,
        p.price_text,
        p.price_vnd,
        p.revenue_text,
        p.revenue_vnd,
        p.sales_text,
        p.sales_count,
        e.trend_score,
        e.laos_fit_score,
        e.risk_score,
        e.final_score,
        e.decision,
        e.reason
      FROM evaluations e
      JOIN products p ON p.id = e.product_id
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

  const jsonPath = path.join(OUTPUT_DIR, `evaluation-report-run-${latestRun.id}-${timestamp}.json`);
  const csvPath = path.join(OUTPUT_DIR, `evaluation-report-run-${latestRun.id}-${timestamp}.csv`);

  fs.writeFileSync(jsonPath, JSON.stringify({
    run_id: latestRun.id,
    exported_at: new Date().toISOString(),
    total: rows.length,
    rows
  }, null, 2), "utf8");

  fs.writeFileSync(csvPath, toCsv(rows), "utf8");

  console.log("Evaluation report exported.");
  console.log("Run ID:", latestRun.id);
  console.log("Rows:", rows.length);
  console.log("JSON:", jsonPath);
  console.log("CSV:", csvPath);

  console.log("\nTop results:");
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
  console.error("Export evaluation report failed:");
  console.error(error);
  process.exit(1);
});
