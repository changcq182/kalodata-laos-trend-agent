import { chromium } from "playwright";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import {
  initDb,
  createCollectionRun,
  finishCollectionRun,
  insertProducts
} from "../database/db.js";

dotenv.config();

const CDP_ENDPOINT = process.env.CDP_ENDPOINT || "http://172.30.128.1:9223";
const OUTPUT_DIR = "data/exports";
const SCREENSHOT_DIR = "data/screenshots";
const TARGET_URL = "https://www.kalodata.com/explore";

function parseTopProductsFromText(text) {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const startIndex = lines.findIndex((line) => line.includes("Top sản phẩm"));

  if (startIndex === -1) {
    return {
      found: false,
      reason: "Cannot find 'Top sản phẩm' section",
      products: [],
      rawLines: lines.slice(0, 200)
    };
  }

  const sectionLines = lines.slice(startIndex);

  const products = [];
  let i = 0;

  while (i < sectionLines.length) {
    const name = sectionLines[i];

    const isSkipLine =
      name.includes("Top sản phẩm") ||
      name === "Nhiều hơn" ||
      /^\(.+~.+\)$/.test(name) ||
      name === "Doanh thu" ||
      name === "Lượt bán";

    if (isSkipLine) {
      i += 1;
      continue;
    }

    const price = sectionLines[i + 1];
    const revenueLabel = sectionLines[i + 2];
    const revenue = sectionLines[i + 3];
    const salesLabel = sectionLines[i + 4];
    const sales = sectionLines[i + 5];

    const looksLikeProduct =
      price?.startsWith("₫") &&
      revenueLabel === "Doanh thu" &&
      revenue?.startsWith("₫") &&
      salesLabel === "Lượt bán" &&
      sales &&
      /^[\d,.]+$/.test(sales.replace(/\s/g, ""));

    if (looksLikeProduct) {
      products.push({
        rank: products.length + 1,
        product_name: name,
        price,
        revenue,
        sales,
        source_section: "explore_top_products"
      });

      i += 6;
      continue;
    }

    i += 1;
  }

  return {
    found: true,
    products,
    rawSectionLines: sectionLines.slice(0, 160)
  };
}

async function saveFailureDebug(page, parsed) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  const debug = await page.evaluate(() => ({
    url: location.href,
    title: document.title,
    bodyText: document.body?.innerText?.slice(0, 12000) || ""
  }));

  const timestamp = Date.now();
  const debugPath = path.join(OUTPUT_DIR, `collect-failed-debug-${timestamp}.json`);
  const screenshotPath = path.join(SCREENSHOT_DIR, `collect-failed-${timestamp}.png`);

  fs.writeFileSync(
    debugPath,
    JSON.stringify(
      {
        ...debug,
        parser_result: parsed
      },
      null,
      2
    ),
    "utf8"
  );

  await page.screenshot({
    path: screenshotPath,
    fullPage: true
  });

  console.log("Failure debug JSON:", debugPath);
  console.log("Failure screenshot:", screenshotPath);
}

async function prepareExplorePage(page) {
  console.log("Navigating to:", TARGET_URL);

  await page.goto(TARGET_URL, {
    waitUntil: "domcontentloaded",
    timeout: 30000
  });

  await page.waitForTimeout(3000);

  // Scroll để kích hoạt lazy-load nếu block Top sản phẩm chưa render ngay.
  await page.mouse.wheel(0, 700);
  await page.waitForTimeout(1500);
  await page.mouse.wheel(0, -700);
  await page.waitForTimeout(3000);

  // Không throw ngay nếu không thấy, vì ta còn parser/debug phía sau.
  await page.getByText("Top sản phẩm").first().waitFor({
    state: "visible",
    timeout: 15000
  }).catch(() => {});
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const startedAt = new Date().toISOString();

  const browser = await chromium.connectOverCDP(CDP_ENDPOINT);
  const context = browser.contexts()[0];

  if (!context) {
    throw new Error("No browser context found.");
  }

  const page = context.pages()[0] || await context.newPage();

  await prepareExplorePage(page);

  const pageData = await page.evaluate(() => ({
    url: location.href,
    title: document.title,
    bodyText: document.body?.innerText || ""
  }));

  const collectedAt = new Date().toISOString();
  const parsed = parseTopProductsFromText(pageData.bodyText);

  if (!parsed.found || parsed.products.length === 0) {
    await saveFailureDebug(page, parsed);
    throw new Error(
      `No products collected. Current URL: ${pageData.url}. Parser reason: ${parsed.reason || "Unknown"}`
    );
  }

  const output = {
    source: "kalodata",
    market: "thailand",
    page_url: pageData.url,
    page_title: pageData.title,
    source_section: "explore_top_products",
    started_at: startedAt,
    collected_at: collectedAt,
    parser: "explore_top_products_v3_wait_scroll_debug",
    product_count: parsed.products.length,
    ...parsed
  };

  const outputPath = path.join(
    OUTPUT_DIR,
    `explore-top-products-${Date.now()}.json`
  );

  fs.writeFileSync(outputPath, JSON.stringify(output, null, 2), "utf8");

  const db = initDb();

  const runId = createCollectionRun(db, {
    source: output.source,
    market: output.market,
    page_url: output.page_url,
    page_title: output.page_title,
    source_section: output.source_section,
    status: "running",
    started_at: output.started_at,
    note: ""
  });

  try {
    insertProducts(db, runId, output.products, collectedAt);

    finishCollectionRun(
      db,
      runId,
      "success",
      `Inserted ${output.products.length} products`
    );

    console.log("Collected Explore Top Products");
    console.log("Run ID:", runId);
    console.log("URL:", output.page_url);
    console.log("Title:", output.page_title);
    console.log("Found section:", output.found);
    console.log("Products:", output.product_count);
    console.log("JSON saved:", outputPath);
    console.log("SQLite saved: data/kalodata.sqlite");

    console.log("\nPreview:");
    console.log(JSON.stringify(output.products.slice(0, 10), null, 2));
  } catch (error) {
    finishCollectionRun(db, runId, "failed", error.message);
    throw error;
  } finally {
    db.close();
    await browser.close();
  }
}

main().catch((error) => {
  console.error("Collect Explore Top Products failed:");
  console.error(error);
  process.exit(1);
});
