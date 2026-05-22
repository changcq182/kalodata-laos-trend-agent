import { initDb } from "./db.js";

const db = initDb();

const columnsToAdd = [
  { name: "price_min_vnd", type: "INTEGER" },
  { name: "price_max_vnd", type: "INTEGER" },
  { name: "revenue_vnd", type: "INTEGER" },
  { name: "revenue_growth_rate", type: "REAL" },
  { name: "item_sold_count", type: "INTEGER" },
  { name: "avg_unit_price_vnd", type: "INTEGER" },
  { name: "creator_count", type: "INTEGER" },
  { name: "creator_conversion_rate", type: "REAL" },
  { name: "video_revenue_vnd", type: "INTEGER" }
];

console.log("Starting migration to add normalized columns...");

for (const col of columnsToAdd) {
  try {
    db.exec(`ALTER TABLE product_search_results ADD COLUMN ${col.name} ${col.type}`);
    console.log(`Column ${col.name} added successfully.`);
  } catch (error) {
    if (error.message.includes("duplicate column name")) {
      console.log(`Column ${col.name} already exists, skipping.`);
    } else {
      console.error(`Failed to add column ${col.name}:`, error.message);
      throw error;
    }
  }
}

console.log("Migration completed.");

const columns = db
  .prepare("PRAGMA table_info(product_search_results)")
  .all();

console.table(columns.map((col) => ({
  name: col.name,
  type: col.type
})));

db.close();
