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
  await page.waitForTimeout(5000);

  const data = await page.evaluate(() => {
    const allElements = Array.from(document.querySelectorAll("*"));

    const visibleTextElements = allElements
      .map((el, index) => {
        const rect = el.getBoundingClientRect();
        const text = (el.innerText || el.textContent || "").trim();

        return {
          index,
          tag: el.tagName,
          text: text.slice(0, 500),
          id: el.id || "",
          className: String(el.className || "").slice(0, 300),
          role: el.getAttribute("role") || "",
          href: el.href || "",
          ariaLabel: el.getAttribute("aria-label") || "",
          title: el.getAttribute("title") || "",
          visible: rect.width > 0 && rect.height > 0,
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        };
      })
      .filter((item) => item.visible && item.text)
      .slice(0, 500);

    const links = Array.from(document.querySelectorAll("a")).map((a, index) => ({
      index,
      text: (a.innerText || a.textContent || "").trim(),
      href: a.href,
      target: a.target || "",
      className: String(a.className || "").slice(0, 300)
    }));

    const inputs = Array.from(document.querySelectorAll("input, textarea, select")).map((el, index) => ({
      index,
      tag: el.tagName,
      type: el.getAttribute("type") || "",
      placeholder: el.getAttribute("placeholder") || "",
      value: el.value || "",
      ariaLabel: el.getAttribute("aria-label") || "",
      name: el.getAttribute("name") || "",
      id: el.id || "",
      className: String(el.className || "").slice(0, 300)
    }));

    const iframes = Array.from(document.querySelectorAll("iframe")).map((iframe, index) => ({
      index,
      src: iframe.src,
      title: iframe.title || "",
      width: iframe.width || "",
      height: iframe.height || ""
    }));

    const scripts = Array.from(document.querySelectorAll("script[src]"))
      .map((script) => script.src)
      .slice(0, 100);

    return {
      location: location.href,
      title: document.title,
      bodyText: (document.body?.innerText || "").slice(0, 10000),
      visibleTextElements,
      links,
      inputs,
      iframes,
      scripts
    };
  });

  fs.writeFileSync("data/app-structure.json", JSON.stringify(data, null, 2), "utf8");

  console.log("Saved: data/app-structure.json");
  console.log("URL:", data.location);
  console.log("Title:", data.title);
  console.log("Visible text elements:", data.visibleTextElements.length);
  console.log("Links:", data.links.length);
  console.log("Inputs:", data.inputs.length);
  console.log("Iframes:", data.iframes.length);
  console.log("Scripts:", data.scripts.length);

  const keywords = [
    "product",
    "products",
    "สินค้า",
    "sản phẩm",
    "shop",
    "creator",
    "video",
    "ranking",
    "rank",
    "trend",
    "analytics",
    "dashboard",
    "category"
  ];

  const matches = data.visibleTextElements.filter((item) => {
    const haystack = `${item.text} ${item.href} ${item.className} ${item.id} ${item.role} ${item.ariaLabel} ${item.title}`.toLowerCase();
    return keywords.some((keyword) => haystack.includes(keyword.toLowerCase()));
  });

  console.log("\nMatched visible elements:");
  console.log(JSON.stringify(matches.slice(0, 80), null, 2));

  console.log("\nLinks:");
  console.log(JSON.stringify(data.links.slice(0, 80), null, 2));

  await browser.close();
}

main().catch((error) => {
  console.error("Scan app structure failed:");
  console.error(error);
  process.exit(1);
});
