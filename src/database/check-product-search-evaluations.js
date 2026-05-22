import { getDb } from "./db.js";

const db = getDb();

const latestRun = db
  .prepare(`
    SELECT id, note
    FROM collection_runs
    WHERE source_section = 'product_search' AND status = 'success'
    ORDER BY id DESC
    LIMIT 1
  `)
  .get();

if (!latestRun) {
  console.log("No successful product search runs found.");
  db.close();
  process.exit(0);
}

const evaluations = db
  .prepare(`
    SELECT 
      e.id,
      r.rank,
      r.product_name,
      e.trend_score,
      e.laos_fit_score,
      e.risk_score,
      e.final_score,
      e.decision,
      e.reason
    FROM product_search_evaluations e
    JOIN product_search_results r ON e.product_search_result_id = r.id
    WHERE e.run_id = ?
    ORDER BY e.final_score DESC
  `)
  .all(latestRun.id);

console.log(`\nEvaluations for latest product search run (run_id: ${latestRun.id}, note: ${latestRun.note}):`);
console.table(evaluations.map(e => ({
  rank: e.rank,
  name: e.product_name.slice(0, 40) + (e.product_name.length > 40 ? "..." : ""),
  trend: e.trend_score,
  fit: e.laos_fit_score,
  risk: e.risk_score,
  final: e.final_score,
  decision: e.decision,
  reason: e.reason.slice(0, 60) + (e.reason.length > 60 ? "..." : "")
})));

console.log(`Total evaluated products: ${evaluations.length}`);

// Print Decision Distribution
const distribution = db
  .prepare(`
    SELECT decision, COUNT(*) as count
    FROM product_search_evaluations
    WHERE run_id = ?
    GROUP BY decision
  `)
  .all(latestRun.id);

console.log("\nDecision Distribution:");
console.table(distribution);

// Print top 5 according to final_score
const top5 = evaluations.slice(0, 5);
console.log("\nTop 5 products by final_score:");
console.table(top5.map(e => ({
  rank: e.rank,
  name: e.product_name.slice(0, 50) + (e.product_name.length > 50 ? "..." : ""),
  trend: e.trend_score,
  fit: e.laos_fit_score,
  risk: e.risk_score,
  final: e.final_score,
  decision: e.decision
})));

db.close();
