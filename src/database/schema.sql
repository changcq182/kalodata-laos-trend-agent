CREATE TABLE IF NOT EXISTS collection_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  market TEXT NOT NULL,
  page_url TEXT,
  page_title TEXT,
  source_section TEXT,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  note TEXT
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL,
  rank INTEGER,
  product_name TEXT NOT NULL,
  price_text TEXT,
  revenue_text TEXT,
  sales_text TEXT,
  source_section TEXT,
  collected_at TEXT NOT NULL,
  raw_json TEXT NOT NULL,
  FOREIGN KEY (run_id) REFERENCES collection_runs(id)
);

CREATE INDEX IF NOT EXISTS idx_products_run_id ON products(run_id);
CREATE INDEX IF NOT EXISTS idx_products_name ON products(product_name);
CREATE INDEX IF NOT EXISTS idx_products_collected_at ON products(collected_at);
