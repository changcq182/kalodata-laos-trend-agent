import { parseVietnameseMoneyToVnd, parseSalesCount, parsePriceRange, parsePercentage, parseNumericValue } from "../utils/number-parser.js";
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

export function insertProductSearchResults(db, runId, products, collectedAt) {
  const stmt = db.prepare(`
    INSERT INTO product_search_results (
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
      collected_at,
      raw_json,
      price_min_vnd,
      price_max_vnd,
      revenue_vnd,
      revenue_growth_rate,
      item_sold_count,
      avg_unit_price_vnd,
      creator_count,
      creator_conversion_rate,
      video_revenue_vnd
    )
    VALUES (
      @run_id,
      @keyword,
      @rank,
      @product_name,
      @price_text,
      @revenue_text,
      @revenue_growth_rate_text,
      @item_sold_text,
      @avg_unit_price_text,
      @most_viewed_video,
      @creator_count_text,
      @launch_date,
      @creator_conversion_rate_text,
      @video_revenue_text,
      @source_section,
      @collected_at,
      @raw_json,
      @price_min_vnd,
      @price_max_vnd,
      @revenue_vnd,
      @revenue_growth_rate,
      @item_sold_count,
      @avg_unit_price_vnd,
      @creator_count,
      @creator_conversion_rate,
      @video_revenue_vnd
    )
  `);

  const insertMany = db.transaction((items) => {
    for (const product of items) {
      const priceRange = parsePriceRange(product.price);
      stmt.run({
        run_id: runId,
        keyword: product.keyword,
        rank: product.rank,
        product_name: product.product_name,
        price_text: product.price,
        revenue_text: product.revenue,
        revenue_growth_rate_text: product.revenue_growth_rate,
        item_sold_text: product.item_sold,
        avg_unit_price_text: product.avg_unit_price,
        most_viewed_video: product.most_viewed_video,
        creator_count_text: product.creator_count,
        launch_date: product.launch_date,
        creator_conversion_rate_text: product.creator_conversion_rate,
        video_revenue_text: product.video_revenue,
        source_section: product.source_section,
        collected_at: collectedAt,
        raw_json: JSON.stringify(product),
        price_min_vnd: priceRange.min,
        price_max_vnd: priceRange.max,
        revenue_vnd: parseVietnameseMoneyToVnd(product.revenue),
        revenue_growth_rate: parsePercentage(product.revenue_growth_rate),
        item_sold_count: parseNumericValue(product.item_sold),
        avg_unit_price_vnd: parseVietnameseMoneyToVnd(product.avg_unit_price),
        creator_count: parseNumericValue(product.creator_count),
        creator_conversion_rate: parsePercentage(product.creator_conversion_rate),
        video_revenue_vnd: parseVietnameseMoneyToVnd(product.video_revenue)
      });
    }
  });

  insertMany(products);
}

