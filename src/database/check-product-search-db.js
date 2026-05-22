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
    WHERE source_section = 'product_search'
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
        id,
        run_id,
        keyword,
        rank,
        product_name,
        price_text,
        revenue_text,
        revenue_growth_rate_text,
        item_sold_text,
        avg_unit_price_text,
        most_viewed_video,
        creator_count_text,
        launch_date,
        creator_conversion_rate_text,
        video_revenue_text,
        source_section,
        collected_at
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
