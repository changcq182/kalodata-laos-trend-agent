import { chromium } from "playwright";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";

dotenv.config();

const CDP_ENDPOINT = process.env.CDP_ENDPOINT || "http://172.30.128.1:9223";
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR || "data/screenshots";

async function main() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  const browser = await chromium.connectOverCDP(CDP_ENDPOINT);
  const context = browser.contexts()[0];

  if (!context) {
    throw new Error("No browser context found.");
  }

  const page = context.pages()[0] || await context.newPage();

  await page.waitForLoadState("domcontentloaded", { timeout: 30000 });

  const pageInfo = await page.evaluate(() => {
    const text = document.body?.innerText || "";

    const links = Array.from(document.querySelectorAll("a"))
      .slice(0, 80)
      .map((a) => ({
        text: (a.innerText || "").trim(),
        href: a.href,
      }))
      .filter((item) => item.text || item.href);

    const buttons = Array.from(document.querySelectorAll("button"))
      .slice(0, 80)
      .map((button) => (button.innerText || "").trim())
      .filter(Boolean);

    const headings = Array.from(document.querySelectorAll("h1,h2,h3"))
      .slice(0, 50)
      .map((heading) => heading.innerText.trim())
      .filter(Boolean);

    return {
      url: location.href,
      title: document.title,
      textSample: text.slice(0, 3000),
      headings,
      buttons,
      links,
    };
  });

  const outputPath = path.join("data", "current-page-inspect.json");
  fs.writeFileSync(outputPath, JSON.stringify(pageInfo, null, 2), "utf8");

  const screenshotPath = path.join(
    SCREENSHOT_DIR,
    `inspect-${Date.now()}.png`
  );

  await page.screenshot({
    path: screenshotPath,
    fullPage: true,
  });

  console.log("Inspect completed.");
  console.log("URL:", pageInfo.url);
  console.log("Title:", pageInfo.title);
  console.log("Headings:", pageInfo.headings.length);
  console.log("Buttons:", pageInfo.buttons.length);
  console.log("Links:", pageInfo.links.length);
  console.log("JSON saved:", outputPath);
  console.log("Screenshot saved:", screenshotPath);

  await browser.close();
}

main().catch((error) => {
  console.error("Inspect failed:");
  console.error(error);
  process.exit(1);
});
