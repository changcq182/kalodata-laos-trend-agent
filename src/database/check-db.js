import { initDb } from "./db.js";

const db = initDb();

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
    ORDER BY id DESC
    LIMIT 10
  `)
  .all();

const products = db
  .prepare(`
    SELECT 
      p.id,
      p.run_id,
      p.rank,
      p.product_name,
      p.price_text,
      p.price_vnd,
      p.revenue_text,
      p.revenue_vnd,
      p.sales_text,
      p.sales_count,
      p.collected_at
    FROM products p
    ORDER BY p.id DESC
    LIMIT 20
  `)
  .all();

console.log("Recent collection runs:");
console.table(runs);

console.log("\nRecent products:");
console.table(products);

db.close();
