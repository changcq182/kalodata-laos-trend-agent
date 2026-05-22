import { initDb } from "./db.js";

const db = initDb();

db.exec(`
CREATE TABLE IF NOT EXISTS evaluations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  run_id INTEGER NOT NULL,
  trend_score INTEGER,
  laos_fit_score INTEGER,
  risk_score INTEGER,
  final_score INTEGER,
  decision TEXT,
  reason TEXT,
  evaluated_at TEXT NOT NULL,
  raw_json TEXT NOT NULL,
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (run_id) REFERENCES collection_runs(id)
);

CREATE INDEX IF NOT EXISTS idx_evaluations_product_id ON evaluations(product_id);
CREATE INDEX IF NOT EXISTS idx_evaluations_run_id ON evaluations(run_id);
CREATE INDEX IF NOT EXISTS idx_evaluations_final_score ON evaluations(final_score);
CREATE INDEX IF NOT EXISTS idx_evaluations_decision ON evaluations(decision);
`);

console.log("Evaluations table initialized.");

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
  .all();

console.log("Tables:");
console.log(tables.map((table) => `- ${table.name}`).join("\n"));

db.close();
