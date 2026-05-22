import { chromium } from "playwright";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";

dotenv.config();

const CDP_ENDPOINT = process.env.CDP_ENDPOINT || "http://172.30.128.1:9223";
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR || "data/screenshots";

async function saveDebug(page, name) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  const info = await page.evaluate(() => {
    const text = document.body?.innerText || "";

    const buttons = Array.from(document.querySelectorAll("button"))
      .map((button) => (button.innerText || "").trim())
      .filter(Boolean);

    const links = Array.from(document.querySelectorAll("a"))
      .map((a) => ({
        text: (a.innerText || "").trim(),
        href: a.href,
      }))
      .filter((item) => item.text || item.href);

    const tables = Array.from(document.querySelectorAll("table")).map((table) =>
      table.innerText.slice(0, 2000)
    );

    const possibleCards = Array.from(
      document.querySelectorAll("[class*='card'], [class*='Card'], [class*='item'], [class*='Item'], [class*='product'], [class*='Product']")
    )
      .slice(0, 50)
      .map((el) => el.innerText?.trim())
      .filter(Boolean)
      .slice(0, 20);

    return {
      url: location.href,
      title: document.title,
      textSample: text.slice(0, 5000),
      buttons,
      links: links.slice(0, 120),
      tables,
      possibleCards,
    };
  });

  const jsonPath = path.join("data", `${name}.json`);
  fs.writeFileSync(jsonPath, JSON.stringify(info, null, 2), "utf8");

  const screenshotPath = path.join(SCREENSHOT_DIR, `${name}-${Date.now()}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: true });

  console.log("Saved JSON:", jsonPath);
  console.log("Saved screenshot:", screenshotPath);
  console.log("URL:", info.url);
  console.log("Title:", info.title);
  console.log("Buttons:", info.buttons.length);
  console.log("Links:", info.links.length);
  console.log("Tables:", info.tables.length);
  console.log("Possible cards:", info.possibleCards.length);
}

async function main() {
  const browser = await chromium.connectOverCDP(CDP_ENDPOINT);
  const context = browser.contexts()[0];

  if (!context) {
    throw new Error("No browser context found.");
  }

  const page = context.pages()[0] || await context.newPage();

  await page.waitForLoadState("domcontentloaded", { timeout: 30000 });

  console.log("Current URL before click:", page.url());

  const productButtonText = "Gợi ý chọn sản phẩm";

  const productButton = page.getByText(productButtonText, { exact: true }).first();

  await productButton.waitFor({ state: "visible", timeout: 15000 });

  console.log("Clicking:", productButtonText);
  await productButton.click();

  await page.waitForTimeout(5000);

  await saveDebug(page, "products-section-inspect");

  await browser.close();
}

main().catch((error) => {
  console.error("Open products section failed:");
  console.error(error);
  process.exit(1);
});
