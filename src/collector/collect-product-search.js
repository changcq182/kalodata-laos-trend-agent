import { chromium } from "playwright";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import {
  initDb,
  createCollectionRun,
  finishCollectionRun,
  insertProductSearchResults
} from "../database/db.js";

dotenv.config();

const CDP_ENDPOINT = process.env.CDP_ENDPOINT || "http://172.30.128.1:9223";
const OUTPUT_DIR = "data/exports";
const TARGET_URL = "https://www.kalodata.com/product";
const KEYWORD = process.env.SEARCH_KEYWORD || "กระเป๋า";

const PAGE_LOAD_TIMEOUT = 90000;
const ELEMENT_TIMEOUT = 60000;
const RESULT_TIMEOUT = 120000;
const POLL_INTERVAL = 5000;

function looksLikeProductBlock(tokens, startIndex) {
  const rank = tokens[startIndex];
  if (!/^\d+$/.test(rank)) return false;

  const productName = tokens[startIndex + 1];
  const price = tokens[startIndex + 2];
  const revenue = tokens[startIndex + 3];
  
  if (!productName || !price || !revenue) return false;
  
  // Price and revenue should look like money (e.g. starts with ₫)
  if (!price.startsWith("₫") || !revenue.startsWith("₫")) return false;
  
  return true;
}

function parseBlock(blockTokens) {
  if (blockTokens.length < 11) return null;
  
  const rank = Number(blockTokens[0]);
  const productName = blockTokens[1];
  const price = blockTokens[2];
  const revenue = blockTokens[3];
  const revenueGrowthRate = blockTokens[4];
  const itemSold = blockTokens[5];
  const avgUnitPrice = blockTokens[6];
  
  const dateRegex = /^\d{2}\/\d{2}\/\d{4}$/;
  
  let mostViewedVideo = "";
  let creatorCount = "";
  let launchDate = "";
  let creatorConversionRate = "";
  let videoRevenue = "";
  
  if (dateRegex.test(blockTokens[8])) {
    creatorCount = blockTokens[7] || "";
    launchDate = blockTokens[8];
    creatorConversionRate = blockTokens[9] || "";
    videoRevenue = blockTokens[10] || "";
  } else if (dateRegex.test(blockTokens[9])) {
    mostViewedVideo = blockTokens[7] || "";
    creatorCount = blockTokens[8] || "";
    launchDate = blockTokens[9];
    creatorConversionRate = blockTokens[10] || "";
    videoRevenue = blockTokens[11] || "";
  } else {
    // Search for launch date
    const dateIdx = blockTokens.findIndex((t, idx) => idx >= 7 && dateRegex.test(t));
    if (dateIdx !== -1) {
      if (dateIdx === 8) {
        creatorCount = blockTokens[7] || "";
        launchDate = blockTokens[8];
        creatorConversionRate = blockTokens[9] || "";
        videoRevenue = blockTokens[10] || "";
      } else if (dateIdx === 9) {
        mostViewedVideo = blockTokens[7] || "";
        creatorCount = blockTokens[8] || "";
        launchDate = blockTokens[9];
        creatorConversionRate = blockTokens[10] || "";
        videoRevenue = blockTokens[11] || "";
      }
    } else {
      return null;
    }
  }
  
  return {
    rank,
    product_name: productName,
    price,
    revenue,
    revenue_growth_rate: revenueGrowthRate,
    item_sold: itemSold,
    avg_unit_price: avgUnitPrice,
    most_viewed_video: mostViewedVideo,
    creator_count: creatorCount,
    launch_date: launchDate,
    creator_conversion_rate: creatorConversionRate,
    video_revenue: videoRevenue,
    source_section: "product_search",
    keyword: KEYWORD,
    raw_row_text: blockTokens.slice(0, mostViewedVideo ? 12 : 11).join(" | ")
  };
}

async function extractProductsFromPage(page) {
  // 1. Try to extract rows via DOM selectors first
  const domRows = await page.evaluate(() => {
    const selectors = [
      'tr.ant-table-row',
      'tbody tr',
      '[class*="ant-table-row"]',
      '[role="row"]',
      '.ant-virtual-list-holder-inner > div'
    ];
    
    for (const selector of selectors) {
      const found = Array.from(document.querySelectorAll(selector));
      if (found.length > 0) {
        // Filter rows that look like data rows
        const candidateRows = found.filter(row => {
          const text = (row.innerText || '').trim();
          return text.includes('₫') || text.includes('%');
        });
        if (candidateRows.length >= 5) {
          return candidateRows.map(row => {
            let cells = Array.from(row.querySelectorAll('td'));
            if (cells.length === 0) {
              cells = Array.from(row.children);
            }
            return cells.map(cell => (cell.innerText || '').trim()).filter(Boolean);
          });
        }
      }
    }
    return null;
  });

  if (domRows && domRows.length > 0) {
    const products = [];
    for (const cells of domRows) {
      const parsed = parseBlock(cells);
      if (parsed) {
        products.push(parsed);
      }
    }
    if (products.length >= 5) {
      return { products, source: "DOM_SELECTORS", tableText: "" };
    }
  }

  // 2. Fallback: collect all tables or text blocks containing the rank and data
  const tableText = await page.evaluate(() => {
    const tables = Array.from(document.querySelectorAll("table"));
    if (tables.length > 0) {
      return tables.map((table) => table.innerText).join("\n\n");
    }
    const listBody = document.querySelector('.ant-table-body') || document.querySelector('.ant-table-content') || document.body;
    return listBody ? listBody.innerText : "";
  });

  const flatTokens = tableText
    .split(/[\n\t]+/)
    .map(t => t.trim())
    .filter(Boolean);

  const products = [];
  const startIndices = [];
  
  for (let idx = 0; idx < flatTokens.length; idx++) {
    if (looksLikeProductBlock(flatTokens, idx)) {
      startIndices.push(idx);
    }
  }

  for (let k = 0; k < startIndices.length; k++) {
    const start = startIndices[k];
    const end = startIndices[k + 1] || flatTokens.length;
    const block = flatTokens.slice(start, end);
    const parsed = parseBlock(block);
    if (parsed) {
      products.push(parsed);
    }
  }

  return { products, source: "TEXT_TOKENS", tableText };
}

async function findSearchInput(page) {
  const selectors = [
    'input[placeholder="Search product name (use local language)"]',
    'input[type="text"]',
    'input.ant-input'
  ];

  for (const selector of selectors) {
    const locator = page.locator(selector).first();

    try {
      await locator.waitFor({
        state: "visible",
        timeout: ELEMENT_TIMEOUT
      });
      return locator;
    } catch {
      // Try next selector.
    }
  }

  throw new Error("Search input not found.");
}

async function saveFailureDebug(page, errorMsg) {
  const timestamp = Date.now();
  const screenshotPath = path.join("data/screenshots", `product-search-failed-${timestamp}.png`);
  const debugPath = path.join(OUTPUT_DIR, `product-search-failed-${timestamp}.json`);

  fs.mkdirSync("data/screenshots", { recursive: true });
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => {});

  const debugInfo = await page.evaluate(() => {
    const bodyText = document.body ? document.body.innerText : "";
    const tables = Array.from(document.querySelectorAll("table"));
    const tableText = tables.map(t => t.innerText).join("\n\n");
    
    const selectors = [
      'tr.ant-table-row',
      'tbody tr',
      '[class*="ant-table-row"]',
      '[role="row"]',
      '.ant-virtual-list-holder-inner > div'
    ];
    const selectorsCount = {};
    for (const sel of selectors) {
      selectorsCount[sel] = document.querySelectorAll(sel).length;
    }

    return {
      url: window.location.href,
      bodyText: bodyText.slice(0, 50000),
      tableText: tableText.slice(0, 50000),
      selectorsCount
    };
  }).catch(err => ({ error: err.message }));

  fs.writeFileSync(
    debugPath,
    JSON.stringify({
      error: errorMsg,
      timestamp,
      screenshotPath,
      ...debugInfo
    }, null, 2),
    "utf8"
  );

  console.error(`Debug info saved to: ${debugPath}`);
  console.error(`Screenshot saved to: ${screenshotPath}`);
}

async function waitForParsedProducts(page) {
  const startedAt = Date.now();
  let lastTableText = "";

  while (Date.now() - startedAt < RESULT_TIMEOUT) {
    const { products, source, tableText } = await extractProductsFromPage(page);
    lastTableText = tableText || "";

    console.log(`Polling result: ${products.length} products parsed (via ${source})`);

    if (products.length >= 5) {
      return { products, tableText: lastTableText };
    }

    await page.waitForTimeout(POLL_INTERVAL);
  }

  // Final check
  const { products, tableText } = await extractProductsFromPage(page);
  return {
    products,
    tableText: tableText || lastTableText
  };
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const db = initDb();
  const startedAt = new Date().toISOString();
  
  const runId = createCollectionRun(db, {
    source: "kalodata",
    market: "thailand",
    page_url: TARGET_URL,
    page_title: "Xếp hạng Sản phẩm trên TikTok ở Thái Lan",
    source_section: "product_search",
    status: "running",
    started_at: startedAt,
    note: `Searching keyword: ${KEYWORD}`
  });

  let browser;
  try {
    browser = await chromium.connectOverCDP(CDP_ENDPOINT);
    const context = browser.contexts()[0];

    if (!context) {
      throw new Error("No browser context found.");
    }

    const page = context.pages()[0] || await context.newPage();

    page.setDefaultTimeout(ELEMENT_TIMEOUT);
    page.setDefaultNavigationTimeout(PAGE_LOAD_TIMEOUT);

    console.log("Navigating to:", TARGET_URL);

    await page.goto(TARGET_URL, {
      waitUntil: "domcontentloaded",
      timeout: PAGE_LOAD_TIMEOUT
    });

    await page.waitForTimeout(10000);

    console.log("Searching keyword:", KEYWORD);

    const searchInput = await findSearchInput(page);

    await searchInput.click();
    await searchInput.fill("");
    await searchInput.fill(KEYWORD);
    await page.keyboard.press("Enter");

    console.log("Waiting for product rows...");

    const { products, tableText } = await waitForParsedProducts(page);

    if (products.length === 0) {
      await saveFailureDebug(page, `No product rows parsed. Products length is 0.`);
      throw new Error(`No product rows parsed.`);
    }

    const collectedAt = new Date().toISOString();

    const output = {
      source: "kalodata",
      market: "thailand",
      page_url: page.url(),
      keyword: KEYWORD,
      collected_at: collectedAt,
      parser: "product_search_table_v4_robust",
      product_count: products.length,
      products
    };

    const outputPath = path.join(
      OUTPUT_DIR,
      `product-search-products-${Date.now()}.json`
    );

    fs.writeFileSync(outputPath, JSON.stringify(output, null, 2), "utf8");

    console.log("Collected product search table.");
    console.log("Keyword:", KEYWORD);
    console.log("Products:", products.length);
    console.log("Saved:", outputPath);

    // Save to SQLite
    insertProductSearchResults(db, runId, products, collectedAt);
    
    // Update collection_runs title dynamically
    const pageTitle = await page.title().catch(() => "Xếp hạng Sản phẩm trên TikTok ở Thái Lan");
    db.prepare("UPDATE collection_runs SET page_title = ?, page_url = ? WHERE id = ?").run(pageTitle, page.url(), runId);
    
    finishCollectionRun(db, runId, "success", `Inserted ${products.length} products`);

    console.log("Saved to SQLite: product_search_results table.");
    console.log("Run ID:", runId);

    console.log("\nPreview:");
    console.log(JSON.stringify(products.slice(0, 10), null, 2));

    await browser.close();
  } catch (error) {
    finishCollectionRun(db, runId, "failed", error.message);
    throw error;
  } finally {
    db.close();
  }
}

main().catch(async (error) => {
  console.error("Collect product search failed:");
  console.error(error);
  process.exit(1);
});
