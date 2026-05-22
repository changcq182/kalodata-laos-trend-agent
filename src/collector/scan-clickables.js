import { chromium } from "playwright";
import dotenv from "dotenv";
import fs from "fs";

dotenv.config();

const CDP_ENDPOINT = process.env.CDP_ENDPOINT || "http://172.30.128.1:9223";

async function main() {
  const browser = await chromium.connectOverCDP(CDP_ENDPOINT);
  const context = browser.contexts()[0];

  if (!context) {
    throw new Error("No browser context found.");
  }

  const page = context.pages()[0] || await context.newPage();

  await page.waitForLoadState("domcontentloaded", { timeout: 30000 });
  await page.waitForTimeout(3000);

  const clickables = await page.evaluate(() => {
    const selector = [
      "a",
      "button",
      "[role='button']",
      "[onclick]",
      "[class*='menu']",
      "[class*='Menu']",
      "[class*='tab']",
      "[class*='Tab']",
      "[class*='nav']",
      "[class*='Nav']"
    ].join(",");

    return Array.from(document.querySelectorAll(selector))
      .map((el, index) => {
        const rect = el.getBoundingClientRect();

        return {
          index,
          tag: el.tagName,
          text: (el.innerText || el.textContent || "").trim().slice(0, 300),
          href: el.href || "",
          role: el.getAttribute("role") || "",
          ariaLabel: el.getAttribute("aria-label") || "",
          title: el.getAttribute("title") || "",
          className: String(el.className || "").slice(0, 300),
          id: el.id || "",
          visible: rect.width > 0 && rect.height > 0,
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        };
      })
      .filter((item) => item.visible && (item.text || item.href || item.ariaLabel || item.title));
  });

  fs.writeFileSync(
    "data/clickables.json",
    JSON.stringify(
      {
        url: page.url(),
        title: await page.title(),
        total: clickables.length,
        clickables
      },
      null,
      2
    ),
    "utf8"
  );

  console.log("URL:", page.url());
  console.log("Title:", await page.title());
  console.log("Clickable elements:", clickables.length);
  console.log("Saved: data/clickables.json");

  const keywords = [
    "sản phẩm",
    "Top sản phẩm",
    "Product",
    "Products",
    "ranking",
    "trend",
    "Gợi ý"
  ];

  const matched = clickables.filter((item) =>
    keywords.some((keyword) =>
      `${item.text} ${item.href} ${item.ariaLabel} ${item.title} ${item.className}`
        .toLowerCase()
        .includes(keyword.toLowerCase())
    )
  );

  console.log("\nMatched clickables:");
  console.log(JSON.stringify(matched.slice(0, 30), null, 2));

  await browser.close();
}

main().catch((error) => {
  console.error("Scan clickables failed:");
  console.error(error);
  process.exit(1);
});
