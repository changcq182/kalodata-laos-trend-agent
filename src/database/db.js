import { parseVietnameseMoneyToVnd, parseSalesCount } from "../utils/number-parser.js";
import Database from "better-sqlite3";
import fs from "fs";
import path from "path";

const DB_PATH = process.env.DB_PATH || "data/kalodata.sqlite";
const SCHEMA_PATH = "src/database/schema.sql";

export function getDb() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");

  return db;
}

export function initDb() {
  const db = getDb();
  const schema = fs.readFileSync(SCHEMA_PATH, "utf8");
  db.exec(schema);
  return db;
}

export function createCollectionRun(db, run) {
  const stmt = db.prepare(`
    INSERT INTO collection_runs (
      source,
      market,
      page_url,
      page_title,
      source_section,
      status,
      started_at,
      note
    )
    VALUES (
      @source,
      @market,
      @page_url,
      @page_title,
      @source_section,
      @status,
      @started_at,
      @note
    )
  `);

  const result = stmt.run(run);
  return result.lastInsertRowid;
}

export function finishCollectionRun(db, runId, status, note = "") {
  const stmt = db.prepare(`
    UPDATE collection_runs
    SET status = @status,
        finished_at = @finished_at,
        note = @note
    WHERE id = @id
  `);

  stmt.run({
    id: runId,
    status,
    finished_at: new Date().toISOString(),
    note
  });
}

export function insertProducts(db, runId, products, collectedAt) {
	const stmt = db.prepare(`
	  INSERT INTO products (
		run_id,
		rank,
		product_name,
		price_text,
		revenue_text,
		sales_text,
		price_vnd,
		revenue_vnd,
		sales_count,
		source_section,
		collected_at,
		raw_json
	  )
	  VALUES (
		@run_id,
		@rank,
		@product_name,
		@price_text,
		@revenue_text,
		@sales_text,
		@price_vnd,
		@revenue_vnd,
		@sales_count,
		@source_section,
		@collected_at,
		@raw_json
	  )
	`);

  const insertMany = db.transaction((items) => {
    for (const product of items) {
      stmt.run({
        run_id: runId,
        rank: product.rank,
        product_name: product.product_name,
        price_text: product.price,
        revenue_text: product.revenue,
        sales_text: product.sales,
        source_section: product.source_section,
        collected_at: collectedAt,
		price_vnd: parseVietnameseMoneyToVnd(product.price),
		revenue_vnd: parseVietnameseMoneyToVnd(product.revenue),
		sales_count: parseSalesCount(product.sales),
        raw_json: JSON.stringify(product)
      });
    }
  });

  insertMany(products);
}
