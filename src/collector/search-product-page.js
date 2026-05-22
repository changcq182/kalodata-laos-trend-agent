import { chromium } from "playwright";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";

dotenv.config();

const CDP_ENDPOINT = process.env.CDP_ENDPOINT || "http://172.30.128.1:9223";
const OUTPUT_DIR = "data/exports";
const SCREENSHOT_DIR = "data/screenshots";
const TARGET_URL = "https://www.kalodata.com/product";
const KEYWORD = process.env.SEARCH_KEYWORD || "กระเป๋า"; // túi/bag tiếng Thái

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  const browser = await chromium.connectOverCDP(CDP_ENDPOINT);
  const context = browser.contexts()[0];

  if (!context) {
    throw new Error("No browser context found.");
  }

  const page = context.pages()[0] || await context.newPage();

  console.log("Navigating to:", TARGET_URL);
  await page.goto(TARGET_URL, {
    waitUntil: "domcontentloaded",
    timeout: 30000
  });

  await page.waitForTimeout(6000);

  console.log("Searching keyword:", KEYWORD);

  const searchInput = page.locator('input[placeholder="Search product name (use local language)"]').first();

  await searchInput.waitFor({
    state: "visible",
    timeout: 15000
  });

  await searchInput.click();
  await searchInput.fill(KEYWORD);
  await page.keyboard.press("Enter");

  await page.waitForTimeout(10000);

  // Scroll nhẹ để kích hoạt virtual table/lazy render.
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(3000);
  await page.mouse.wheel(0, -500);
  await page.waitForTimeout(2000);

  const data = await page.evaluate(() => {
    const text = document.body?.innerText || "";

    const tables = Array.from(document.querySelectorAll("table")).map((table, index) => ({
      index,
      text: table.innerText.slice(0, 20000)
    }));

    const possibleRows = Array.from(
      document.querySelectorAll("tr, [class*='row'], [class*='Row'], [class*='product'], [class*='Product'], [class*='item'], [class*='Item']")
    )
      .map((el, index) => {
        const rect = el.getBoundingClientRect();

        return {
          index,
          tag: el.tagName,
          text: (el.innerText || "").trim().slice(0, 3000),
          className: String(el.className || "").slice(0, 300),
          visible: rect.width > 0 && rect.height > 0,
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        };
      })
      .filter((item) => item.visible && item.text)
      .slice(0, 250);

    return {
      url: location.href,
      title: document.title,
      keyword: window.__SEARCH_KEYWORD__ || "",
      bodyText: text.slice(0, 40000),
      tables,
      possibleRows
    };
  });

  data.keyword = KEYWORD;

  const timestamp = Date.now();
  const jsonPath = path.join(OUTPUT_DIR, `product-search-${timestamp}.json`);
  const screenshotPath = path.join(SCREENSHOT_DIR, `product-search-${timestamp}.png`);

  fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2), "utf8");

  await page.screenshot({
    path: screenshotPath,
    fullPage: true
  });

  console.log("Product search inspected.");
  console.log("URL:", data.url);
  console.log("Title:", data.title);
  console.log("Keyword:", data.keyword);
  console.log("Tables:", data.tables.length);
  console.log("Possible rows:", data.possibleRows.length);
  console.log("JSON:", jsonPath);
  console.log("Screenshot:", screenshotPath);

  console.log("\nBody preview:");
  console.log(data.bodyText.slice(0, 5000));

  await browser.close();
}

main().catch((error) => {
  console.error("Search product page failed:");
  console.error(error);
  process.exit(1);
});
