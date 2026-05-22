import { initDb } from "./db.js";

const db = initDb();

db.exec(`
CREATE TABLE IF NOT EXISTS product_search_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER,
  keyword TEXT NOT NULL,
  rank INTEGER,
  product_name TEXT NOT NULL,

  price_text TEXT,
  revenue_text TEXT,
  revenue_growth_rate_text TEXT,
  item_sold_text TEXT,
  avg_unit_price_text TEXT,
  most_viewed_video TEXT,
  creator_count_text TEXT,
  launch_date TEXT,
  creator_conversion_rate_text TEXT,
  video_revenue_text TEXT,

  source_section TEXT,
  collected_at TEXT NOT NULL,
  raw_json TEXT NOT NULL,

  FOREIGN KEY (run_id) REFERENCES collection_runs(id)
);

CREATE INDEX IF NOT EXISTS idx_product_search_results_keyword
ON product_search_results(keyword);

CREATE INDEX IF NOT EXISTS idx_product_search_results_run_id
ON product_search_results(run_id);

CREATE INDEX IF NOT EXISTS idx_product_search_results_rank
ON product_search_results(rank);

CREATE INDEX IF NOT EXISTS idx_product_search_results_collected_at
ON product_search_results(collected_at);
`);

console.log("product_search_results table initialized.");

const columns = db
  .prepare("PRAGMA table_info(product_search_results)")
  .all();

console.table(columns.map((col) => ({
  name: col.name,
  type: col.type
})));

db.close();
