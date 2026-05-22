import { initDb } from "./db.js";

const db = initDb();

console.log("SQLite database initialized.");
console.log("Database path: data/kalodata.sqlite");

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
  .all();

console.log("Tables:");
console.log(tables.map((table) => `- ${table.name}`).join("\n"));

db.close();
