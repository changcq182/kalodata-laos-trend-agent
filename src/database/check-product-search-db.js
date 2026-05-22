import { getDb } from "./db.js";

const db = getDb();

const runs = db
  .prepare(`
    SELECT 
      id,
      source,
      market,
      source_section,
      status,
      started_at,
      finished_at,
      note
    FROM collection_runs
    WHERE source_section IN ('product_search', 'product_filter_preset')
    ORDER BY id DESC
    LIMIT 5
  `)
  .all();

console.log("Recent collection runs (product_search):");
console.table(runs);

if (runs.length > 0) {
  const latestRunId = runs[0].id;
  const products = db
    .prepare(`
      SELECT 
        rank,
        product_name,
        revenue_text,
        revenue_vnd,
        item_sold_text,
        item_sold_count,
        avg_unit_price_text,
        avg_unit_price_vnd,
        revenue_growth_rate_text,
        revenue_growth_rate,
        creator_conversion_rate_text,
        creator_conversion_rate,
        price_text,
        price_min_vnd,
        price_max_vnd,
        creator_count_text,
        creator_count,
        video_revenue_text,
        video_revenue_vnd
      FROM product_search_results
      WHERE run_id = ?
      ORDER BY rank ASC
    `)
    .all(latestRunId);

  console.log(`\nProducts from latest run (run_id: ${latestRunId}):`);
  console.table(products);
  console.log(`Total rows in latest run: ${products.length}`);
} else {
  console.log("\nNo product search runs found.");
}

db.close();
