import { chromium } from "playwright";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";

dotenv.config();

const CDP_ENDPOINT = process.env.CDP_ENDPOINT || "http://172.30.128.1:9223";
const OUTPUT_DIR = "data/exports";
const SCREENSHOT_DIR = "data/screenshots";
const TARGET_URL = "https://www.kalodata.com/product";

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

  await page.waitForTimeout(8000);

  // Scroll nhẹ để kích hoạt lazy-load.
  await page.mouse.wheel(0, 800);
  await page.waitForTimeout(2000);
  await page.mouse.wheel(0, -800);
  await page.waitForTimeout(2000);

  const data = await page.evaluate(() => {
    const text = document.body?.innerText || "";

    const buttons = Array.from(document.querySelectorAll("button"))
      .map((button, index) => ({
        index,
        text: (button.innerText || "").trim(),
        className: String(button.className || "").slice(0, 300)
      }))
      .filter((item) => item.text);

    const inputs = Array.from(document.querySelectorAll("input, textarea, select"))
      .map((el, index) => ({
        index,
        tag: el.tagName,
        type: el.getAttribute("type") || "",
        placeholder: el.getAttribute("placeholder") || "",
        value: el.value || "",
        className: String(el.className || "").slice(0, 300)
      }));

    const tables = Array.from(document.querySelectorAll("table")).map((table, index) => ({
      index,
      text: table.innerText.slice(0, 5000)
    }));

    const possibleCards = Array.from(
      document.querySelectorAll("[class*='card'], [class*='Card'], [class*='product'], [class*='Product'], [class*='item'], [class*='Item'], [class*='row'], [class*='Row']")
    )
      .map((el, index) => {
        const rect = el.getBoundingClientRect();
        return {
          index,
          text: (el.innerText || "").trim().slice(0, 1000),
          className: String(el.className || "").slice(0, 300),
          visible: rect.width > 0 && rect.height > 0,
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        };
      })
      .filter((item) => item.visible && item.text)
      .slice(0, 120);

    return {
      url: location.href,
      title: document.title,
      bodyText: text.slice(0, 20000),
      buttons,
      inputs,
      tables,
      possibleCards
    };
  });

  const timestamp = Date.now();
  const jsonPath = path.join(OUTPUT_DIR, `product-page-inspect-${timestamp}.json`);
  const screenshotPath = path.join(SCREENSHOT_DIR, `product-page-inspect-${timestamp}.png`);

  fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2), "utf8");

  await page.screenshot({
    path: screenshotPath,
    fullPage: true
  });

  console.log("Product page inspected.");
  console.log("URL:", data.url);
  console.log("Title:", data.title);
  console.log("Buttons:", data.buttons.length);
  console.log("Inputs:", data.inputs.length);
  console.log("Tables:", data.tables.length);
  console.log("Possible cards:", data.possibleCards.length);
  console.log("JSON:", jsonPath);
  console.log("Screenshot:", screenshotPath);

  console.log("\nBody preview:");
  console.log(data.bodyText.slice(0, 3000));

  await browser.close();
}

main().catch((error) => {
  console.error("Inspect product page failed:");
  console.error(error);
  process.exit(1);
});
