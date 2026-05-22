import { initDb } from "./db.js";

const db = initDb();

db.exec(`
CREATE TABLE IF NOT EXISTS product_search_evaluations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_search_result_id INTEGER NOT NULL,
  run_id INTEGER NOT NULL,
  keyword TEXT NOT NULL,
  trend_score INTEGER,
  laos_fit_score INTEGER,
  risk_score INTEGER,
  final_score INTEGER,
  decision TEXT,
  reason TEXT,
  evaluated_at TEXT NOT NULL,
  raw_json TEXT NOT NULL,
  FOREIGN KEY (product_search_result_id) REFERENCES product_search_results(id),
  FOREIGN KEY (run_id) REFERENCES collection_runs(id)
);

CREATE INDEX IF NOT EXISTS idx_product_search_evaluations_result_id ON product_search_evaluations(product_search_result_id);
CREATE INDEX IF NOT EXISTS idx_product_search_evaluations_run_id ON product_search_evaluations(run_id);
CREATE INDEX IF NOT EXISTS idx_product_search_evaluations_final_score ON product_search_evaluations(final_score);
CREATE INDEX IF NOT EXISTS idx_product_search_evaluations_decision ON product_search_evaluations(decision);
`);

console.log("product_search_evaluations table initialized.");

const columns = db
  .prepare("PRAGMA table_info(product_search_evaluations)")
  .all();

console.table(columns.map((col) => ({
  name: col.name,
  type: col.type
})));

db.close();
