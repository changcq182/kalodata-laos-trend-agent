import { chromium } from "playwright";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";

dotenv.config();

const CDP_ENDPOINT = process.env.CDP_ENDPOINT || "http://172.30.128.1:9223";
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR || "data/screenshots";

async function main() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  console.log("Connecting to browser via CDP...");
  console.log("CDP endpoint:", CDP_ENDPOINT);

  const browser = await chromium.connectOverCDP(CDP_ENDPOINT);

  const contexts = browser.contexts();
  console.log("Connected.");
  console.log("Contexts:", contexts.length);

  if (contexts.length === 0) {
    throw new Error("No browser context found. Make sure Chrome is opened with remote debugging enabled.");
  }

  const context = contexts[0];
  const pages = context.pages();

  console.log("Pages:", pages.length);

  const page = pages[0] || await context.newPage();

  const url = page.url();
  const title = await page.title();

  console.log("Current URL:", url);
  console.log("Title:", title);

  const screenshotPath = path.join(
    SCREENSHOT_DIR,
    `cdp-check-${Date.now()}.png`
  );

  await page.screenshot({
    path: screenshotPath,
    fullPage: true,
  });

  console.log("Screenshot saved:", screenshotPath);

  await browser.close();
}

main().catch((error) => {
  console.error("CDP connection test failed:");
  console.error(error);
  process.exit(1);
});
