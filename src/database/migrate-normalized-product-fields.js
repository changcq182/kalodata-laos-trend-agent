import { initDb } from "./db.js";

const db = initDb();

const columns = db
  .prepare("PRAGMA table_info(products)")
  .all()
  .map((col) => col.name);

function addColumnIfMissing(columnName, columnSql) {
  if (!columns.includes(columnName)) {
    db.exec(`ALTER TABLE products ADD COLUMN ${columnSql}`);
    console.log(`Added column: ${columnName}`);
  } else {
    console.log(`Column already exists: ${columnName}`);
  }
}

addColumnIfMissing("price_vnd", "price_vnd INTEGER");
addColumnIfMissing("revenue_vnd", "revenue_vnd INTEGER");
addColumnIfMissing("sales_count", "sales_count INTEGER");

db.close();

console.log("Migration completed.");
