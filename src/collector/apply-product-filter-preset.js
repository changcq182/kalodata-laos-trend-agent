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
const SCREENSHOT_DIR = "data/screenshots";
const TARGET_URL = "https://www.kalodata.com/product";
const KEYWORD = "กระเป๋า";

const PAGE_LOAD_TIMEOUT = 30000;
const ELEMENT_TIMEOUT = 30000;
const RESULT_TIMEOUT = 30000;
const POLL_INTERVAL = 3000;

function looksLikeProductBlock(tokens, startIndex) {
  const rank = tokens[startIndex];
  if (!/^\d+$/.test(rank)) return false;

  const productName = tokens[startIndex + 1];
  const price = tokens[startIndex + 2];
  const revenue = tokens[startIndex + 3];
  
  if (!productName || !price || !revenue) return false;
  
  // Price and revenue should look like money (e.g. starts with ₫, ฿, $)
  if (!/^[₫฿$]/.test(price) || !/^[₫฿$]/.test(revenue)) return false;
  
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
    source_section: "product_filter_preset",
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
        const candidateRows = found.filter(row => {
          const text = (row.innerText || '').trim();
          return text.includes('₫') || text.includes('฿') || text.includes('$') || text.includes('%');
        });
        if (candidateRows.length >= 1) {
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
    if (products.length >= 1) {
      return { products, source: "DOM_SELECTORS" };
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

  return { products, source: "TEXT_TOKENS" };
}

async function findSearchInput(page) {
  const selectors = [
    'input[placeholder="Search product name (use local language)"]',
    'input[placeholder*="Tìm kiếm"]',
    'input[placeholder*="search"]',
    'input[type="text"]',
    'input.ant-input'
  ];

  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    try {
      await locator.waitFor({
        state: "visible",
        timeout: 10000
      });
      return locator;
    } catch {
      // Try next
    }
  }

  throw new Error("Search input not found.");
}

async function getSidebarText(page) {
  try {
    return await page.evaluate(() => {
      // Find element with x < 300, width > 150, height > 400 containing text "Lọc" or "Thời gian"
      const candidates = Array.from(document.querySelectorAll('*')).filter(x => {
        const rect = x.getBoundingClientRect();
        return rect.left < 50 && rect.width > 150 && rect.height > 300;
      });
      if (candidates.length === 0) return '';
      // Sort by area descending to find the container
      candidates.sort((a, b) => {
        const rectA = a.getBoundingClientRect();
        const rectB = b.getBoundingClientRect();
        return (rectB.width * rectB.height) - (rectA.width * rectA.height);
      });
      return (candidates[0].innerText || '').trim();
    });
  } catch (err) {
    return 'Error getting sidebar text: ' + err.message;
  }
}

async function applyFilterValue(page, filterRegex, minVal, maxVal, optionRegex) {
  console.log(`\n==================================================`);
  console.log(`[FILTER LOG] ĐANG CLICK FILTER: ${filterRegex.toString()}`);
  console.log(`==================================================`);
  
  try {
    // 1. Locate the sidebar filter label element using page.evaluate to check bounds
    const triggerInfo = await page.evaluate((regexStr) => {
      let pattern = regexStr;
      let flags = "";
      if (regexStr.startsWith("/") && regexStr.includes("/", 1)) {
        const lastSlashIdx = regexStr.lastIndexOf("/");
        pattern = regexStr.slice(1, lastSlashIdx);
        flags = regexStr.slice(lastSlashIdx + 1);
      }
      const regex = new RegExp(pattern, flags);
      
      const elements = Array.from(document.querySelectorAll('.cursor-pointer, #Dates_guild, button, [role="button"], div, span'));
      
      const matches = elements.filter(el => {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0 || rect.left > 300) return false;
        
        const text = (el.innerText || '').trim();
        return regex.test(text);
      });
      
      if (matches.length > 0) {
        // Sort by bounding box area ascending to get the innermost matching element
        matches.sort((a, b) => {
          const areaA = a.getBoundingClientRect().width * a.getBoundingClientRect().height;
          const areaB = b.getBoundingClientRect().width * b.getBoundingClientRect().height;
          return areaA - areaB;
        });
        
        const target = matches[0];
        const rect = target.getBoundingClientRect();
        return {
          found: true,
          tagName: target.tagName,
          className: target.className || '',
          text: (target.innerText || '').trim(),
          rect: {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height
          }
        };
      }
      return { found: false };
    }, filterRegex.toString());

    if (!triggerInfo.found) {
      throw new Error(`Filter trigger matching ${filterRegex} not found on the left sidebar.`);
    }

    console.log(`  > Found filter header element: <${triggerInfo.tagName}> with class "${triggerInfo.className}", text: "${triggerInfo.text}"`);
    console.log(`  > Element bounds: x=${triggerInfo.rect.x}, y=${triggerInfo.rect.y}, w=${triggerInfo.rect.width}, h=${triggerInfo.rect.height}`);

    // Scroll filter into view using scroll wheel / scrollTo coordinates
    console.log(`  > Scrolling page/sidebar to make sure coordinates are stable...`);
    await page.evaluate((y) => {
      window.scrollTo(0, Math.max(0, y - 150));
    }, triggerInfo.rect.y).catch(() => {});
    await page.waitForTimeout(1000);

    // Re-verify/re-get coordinates in viewport after scroll
    const updatedRect = await page.evaluate((regexStr) => {
      let pattern = regexStr;
      let flags = "";
      if (regexStr.startsWith("/") && regexStr.includes("/", 1)) {
        const lastSlashIdx = regexStr.lastIndexOf("/");
        pattern = regexStr.slice(1, lastSlashIdx);
        flags = regexStr.slice(lastSlashIdx + 1);
      }
      const regex = new RegExp(pattern, flags);
      const elements = Array.from(document.querySelectorAll('.cursor-pointer, #Dates_guild, button, [role="button"], div, span'));
      const matches = elements.filter(el => {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0 || rect.left > 300) return false;
        const text = (el.innerText || '').trim();
        return regex.test(text);
      });
      if (matches.length > 0) {
        matches.sort((a, b) => {
          const areaA = a.getBoundingClientRect().width * a.getBoundingClientRect().height;
          const areaB = b.getBoundingClientRect().width * b.getBoundingClientRect().height;
          return areaA - areaB;
        });
        const rect = matches[0].getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      }
      return null;
    }, filterRegex.toString());

    const finalRect = updatedRect || triggerInfo.rect;
    const clickX = finalRect.x + finalRect.width / 2;
    const clickY = finalRect.y + finalRect.height / 2;

    // Perform click using coordinate method
    console.log(`[FILTER LOG] Click bằng tọa độ: (${clickX}, ${clickY})`);
    await page.mouse.move(clickX, clickY);
    await page.mouse.down();
    await page.waitForTimeout(100);
    await page.mouse.up();
    
    // Wait for popovers or inputs to transition open
    await page.waitForTimeout(1500);

    // 2. Inspect state after click
    // Log visible inputs
    const visibleInputs = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('input, select, textarea, [role="combobox"]'))
        .filter(el => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .map(el => {
          return {
            tag: el.tagName,
            type: el.getAttribute('type') || el.type || '',
            placeholder: el.getAttribute('placeholder') || '',
            className: el.className || '',
            value: el.value || '',
            rect: { x: el.getBoundingClientRect().x, y: el.getBoundingClientRect().y }
          };
        });
    });
    console.log(`[FILTER LOG] SAU CLICK XUẤT HIỆN INPUTS: ${JSON.stringify(visibleInputs)}`);

    // Log active overlays/popups
    const visibleOverlays = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.ant-popover, .ant-select-dropdown, .ant-picker-dropdown, [class*="popover"], [class*="dropdown"]'))
        .filter(el => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .map(el => {
          return {
            className: el.className || '',
            text: (el.innerText || '').trim().slice(0, 150).replace(/\n/g, ' | ')
          };
        });
    });
    console.log(`[FILTER LOG] SAU CLICK XUẤT HIỆN OVERLAYS: ${JSON.stringify(visibleOverlays)}`);

    // Log sidebar text
    const sidebarText = await getSidebarText(page);
    console.log(`[FILTER LOG] TEXT VÙNG SIDEBAR SAU KHI CLICK: ${sidebarText.slice(0, 500).replace(/\n/g, ' | ')}`);

    // 3. Handle Option Selection (if optionRegex is provided)
    if (optionRegex) {
      console.log(`  > Option target regex: ${optionRegex}`);
      
      let optionLocator = null;
      let optionFound = false;
      
      // Try inside active overlays first
      const overlaySelectors = [
        '.ant-popover:visible',
        '.ant-select-dropdown:visible',
        '.ant-picker-dropdown:visible',
        '[class*="popover"]:visible',
        '[class*="dropdown"]:visible',
        '.ant-picker-panel-container:visible'
      ];
      
      for (const sel of overlaySelectors) {
        try {
          const locatorInsideOverlay = page.locator(sel).locator('span, div, li, [role="option"]').filter({ hasText: optionRegex }).filter({ visible: true }).first();
          if (await locatorInsideOverlay.count() > 0) {
            console.log(`  > Found option inside overlay: ${sel}`);
            optionLocator = locatorInsideOverlay;
            optionFound = true;
            break;
          }
        } catch (e) {
          // ignore
        }
      }
      
      // Try inside sidebar
      if (!optionFound) {
        try {
          const globalOptions = page.locator('span, div, li, [role="option"]').filter({ hasText: optionRegex }).filter({ visible: true });
          const count = await globalOptions.count();
          for (let i = 0; i < count; i++) {
            const opt = globalOptions.nth(i);
            const bbox = await opt.boundingBox();
            if (bbox && bbox.x < 300) {
              console.log(`  > Found option inside sidebar at x=${bbox.x}, y=${bbox.y}`);
              optionLocator = opt;
              optionFound = true;
              break;
            }
          }
        } catch (e) {
          // ignore
        }
      }
      
      // Fallback: global search
      if (!optionFound) {
        console.log(`  > Option not found in overlays or sidebar. Falling back to global search.`);
        optionLocator = page.locator('span, div, li, [role="option"]').filter({ hasText: optionRegex }).filter({ visible: true }).first();
      }
      
      console.log(`  > Waiting for option matching: ${optionRegex}`);
      await optionLocator.waitFor({ state: 'visible', timeout: 5000 });
      await optionLocator.click({ timeout: 5000 });
      console.log(`  > Option clicked successfully.`);
      await page.waitForTimeout(500);
    }

    // 4. Handle Min Value Input
    if (minVal !== null && minVal !== undefined) {
      console.log(`  > Target Min Value: ${minVal}`);
      
      let minInput = null;
      let minInputFound = false;
      
      // Try inside active overlays first
      const overlaySelectors = [
        '.ant-popover:visible',
        '.ant-select-dropdown:visible',
        '.ant-picker-dropdown:visible',
        '[class*="popover"]:visible',
        '[class*="dropdown"]:visible',
        '.ant-picker-panel-container:visible'
      ];
      
      for (const sel of overlaySelectors) {
        try {
          const locatorInsideOverlay = page.locator(sel).locator('input[placeholder="Tối thiểu"], input[placeholder="Min"]').filter({ visible: true }).first();
          if (await locatorInsideOverlay.count() > 0) {
            console.log(`  > Found min input inside overlay: ${sel}`);
            minInput = locatorInsideOverlay;
            minInputFound = true;
            break;
          }
        } catch (e) {
          // ignore
        }
      }
      
      // Try inside sidebar
      if (!minInputFound) {
        try {
          const globalInputs = page.locator('input[placeholder="Tối thiểu"], input[placeholder="Min"]').filter({ visible: true });
          const count = await globalInputs.count();
          for (let i = 0; i < count; i++) {
            const inp = globalInputs.nth(i);
            const bbox = await inp.boundingBox();
            if (bbox && bbox.x < 300) {
              console.log(`  > Found min input inside sidebar at x=${bbox.x}, y=${bbox.y}`);
              minInput = inp;
              minInputFound = true;
              break;
            }
          }
        } catch (e) {
          // ignore
        }
      }
      
      // Fallback: global search
      if (!minInputFound) {
        console.log(`  > Min input not found in overlays or sidebar. Falling back to global search.`);
        minInput = page.locator('input[placeholder="Tối thiểu"], input[placeholder="Min"]').filter({ visible: true }).first();
      }
      
      await minInput.waitFor({ state: 'visible', timeout: 5000 });
      await minInput.click({ timeout: 5000 });
      await minInput.fill('', { timeout: 5000 });
      await minInput.fill(String(minVal), { timeout: 5000 });
      console.log(`  > Filled Min Value.`);
      await page.waitForTimeout(200);
    }

    // 5. Handle Max Value Input
    if (maxVal !== null && maxVal !== undefined) {
      console.log(`  > Target Max Value: ${maxVal}`);
      
      let maxInput = null;
      let maxInputFound = false;
      
      // Try inside active overlays first
      const overlaySelectors = [
        '.ant-popover:visible',
        '.ant-select-dropdown:visible',
        '.ant-picker-dropdown:visible',
        '[class*="popover"]:visible',
        '[class*="dropdown"]:visible',
        '.ant-picker-panel-container:visible'
      ];
      
      for (const sel of overlaySelectors) {
        try {
          const locatorInsideOverlay = page.locator(sel).locator('input[placeholder="Tối đa"], input[placeholder="Max"]').filter({ visible: true }).first();
          if (await locatorInsideOverlay.count() > 0) {
            console.log(`  > Found max input inside overlay: ${sel}`);
            maxInput = locatorInsideOverlay;
            maxInputFound = true;
            break;
          }
        } catch (e) {
          // ignore
        }
      }
      
      // Try inside sidebar
      if (!maxInputFound) {
        try {
          const globalInputs = page.locator('input[placeholder="Tối đa"], input[placeholder="Max"]').filter({ visible: true });
          const count = await globalInputs.count();
          for (let i = 0; i < count; i++) {
            const inp = globalInputs.nth(i);
            const bbox = await inp.boundingBox();
            if (bbox && bbox.x < 300) {
              console.log(`  > Found max input inside sidebar at x=${bbox.x}, y=${bbox.y}`);
              maxInput = inp;
              maxInputFound = true;
              break;
            }
          }
        } catch (e) {
          // ignore
        }
      }
      
      // Fallback: global search
      if (!maxInputFound) {
        console.log(`  > Max input not found in overlays or sidebar. Falling back to global search.`);
        maxInput = page.locator('input[placeholder="Tối đa"], input[placeholder="Max"]').filter({ visible: true }).first();
      }
      
      await maxInput.waitFor({ state: 'visible', timeout: 5000 });
      await maxInput.click({ timeout: 5000 });
      await maxInput.fill('', { timeout: 5000 });
      await maxInput.fill(String(maxVal), { timeout: 5000 });
      console.log(`  > Filled Max Value.`);
      await page.waitForTimeout(200);
    }

    // 6. Handle Popover Apply Button (if visible)
    const applyBtn = page.locator('button, span, div').filter({ hasText: /^(Áp dụng|Apply|Confirm)$/ }).filter({ visible: true }).first();
    if (await applyBtn.count() > 0 && await applyBtn.isVisible()) {
      console.log("  > Click apply button to commit popover filters.");
      await applyBtn.click({ timeout: 5000 });
      await page.waitForTimeout(1000);
    } else {
      console.log("  > No visible apply button found or required (e.g. direct option closed it).");
    }

    console.log(`SUCCESSFULLY APPLIED FILTER: ${filterRegex}`);
  } catch (error) {
    console.error(`ERROR IN applyFilterValue for ${filterRegex}:`, error.message);
    console.log(`  > Pressing Escape to clear popups/dropdowns...`);
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(1000);
    throw error;
  }
}

const PRESETS = {
  laos_safe_product_v0: {
    name: "laos_safe_product_v0",
    fileKey: "laos-safe-v0",
    filters: [
      {
        name: "Lượt bán",
        regex: /^(Lượt bán|Sales)$/,
        min: 500,
        max: null,
        option: null
      },
      {
        name: "Tỉ lệ tăng trưởng doanh thu",
        regex: /^(Tỉ lệ tăng trưởng doanh thu|Revenue Growth Rate)$/,
        min: null,
        max: null,
        option: /^>0%$/,
        fallbackMin: 0
      }
    ]
  },
  laos_safe_product_v1: {
    name: "laos_safe_product_v1",
    fileKey: "laos-safe-v1",
    filters: [
      {
        name: "Lượt bán",
        regex: /^(Lượt bán|Sales)$/,
        min: 500,
        max: null,
        option: null
      },
      {
        name: "Tỉ lệ tăng trưởng doanh thu",
        regex: /^(Tỉ lệ tăng trưởng doanh thu|Revenue Growth Rate)$/,
        min: null,
        max: null,
        option: /^>0%$/,
        fallbackMin: 0
      },
      {
        name: "Đơn giá bình quân",
        regex: /Đơn giá bình quân|Avg\. Unit Price/,
        min: null,
        max: 300000,
        option: null
      },
      {
        name: "Tỷ lệ chuyển đổi của Nhà sáng tạo",
        regex: /Tỷ lệ chuyển đổi của Nhà sáng tạo|Creator Conversion/,
        min: null,
        max: null,
        option: /45%-75%/
      }
    ]
  }
};

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  const PRESET_NAME = process.env.PRESET_NAME || "laos_safe_product_v0";
  const preset = PRESETS[PRESET_NAME];
  if (!preset) {
    throw new Error(`Preset "${PRESET_NAME}" not found. Valid options: ${Object.keys(PRESETS).join(", ")}`);
  }
  console.log(`Using preset: ${preset.name}`);

  const db = initDb();
  const startedAt = new Date().toISOString();

  const runId = createCollectionRun(db, {
    source: "kalodata",
    market: "thailand",
    page_url: TARGET_URL,
    page_title: "Xếp hạng Sản phẩm trên TikTok ở Thái Lan",
    source_section: "product_filter_preset",
    status: "running",
    started_at: startedAt,
    note: `Preset: ${preset.name}, Keyword: ${KEYWORD}`
  });

  let browser;
  try {
    console.log("Connecting to browser CDP...");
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

    console.log("Waiting 10s for page to stabilize...");
    await page.waitForTimeout(10000);

    // Type search keyword first
    console.log("Searching keyword:", KEYWORD);
    const searchInput = await findSearchInput(page);
    await searchInput.click();
    await searchInput.fill("");
    await searchInput.fill(KEYWORD);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(5000);

    const appliedFilters = [];
    const failedFilters = [];

    for (const filterConfig of preset.filters) {
      try {
        await applyFilterValue(
          page,
          filterConfig.regex,
          filterConfig.min,
          filterConfig.max,
          filterConfig.option
        );
        let desc = `${filterConfig.name}`;
        if (filterConfig.min !== null) desc += ` >= ${filterConfig.min}`;
        if (filterConfig.max !== null) desc += ` <= ${filterConfig.max}`;
        if (filterConfig.option !== null) desc += ` (option ${filterConfig.option.toString()})`;
        appliedFilters.push(desc);
      } catch (err) {
        if (filterConfig.option && filterConfig.fallbackMin !== undefined) {
          console.log(`Failed option click for ${filterConfig.name}, trying input fallback with min: ${filterConfig.fallbackMin}...`);
          try {
            await applyFilterValue(
              page,
              filterConfig.regex,
              filterConfig.fallbackMin,
              null,
              null
            );
            appliedFilters.push(`${filterConfig.name} >= ${filterConfig.fallbackMin} (fallback)`);
            continue;
          } catch (err2) {
            console.error(`Failed to apply ${filterConfig.name} fallback:`, err2.message);
          }
        }
        console.error(`Failed to apply ${filterConfig.name}:`, err.message);
        failedFilters.push({ name: filterConfig.name, reason: err.message });
      }
    }

    // Submit filters on sidebar only if at least one filter was successfully applied
    if (appliedFilters.length > 0) {
      console.log("Submitting sidebar filters...");
      let submitBtn = page.locator('button, div.V2-Components-Button, div, span').filter({ hasText: /^(Submit|Nộp)$/ }).first();
      if (await submitBtn.count() > 0 && await submitBtn.isVisible()) {
        await submitBtn.click({ timeout: 5000 });
        console.log("  > Sidebar Submit clicked.");
      } else {
        console.log("  > Sidebar Submit button not found. Triggering reload via search Enter.");
        const searchInput = await findSearchInput(page);
        await searchInput.focus();
        await page.keyboard.press("Enter");
      }
    } else {
      console.log("No filters were successfully applied. Skipping sidebar submission.");
    }

    console.log("Waiting for results table to load...");
    await page.waitForTimeout(8000);

    // Poll for products
    let products = [];
    let source = "";
    const startedAtTime = Date.now();

    while (Date.now() - startedAtTime < RESULT_TIMEOUT) {
      const res = await extractProductsFromPage(page);
      products = res.products;
      source = res.source;
      console.log(`Polling: parsed ${products.length} products (via ${source})`);
      
      if (products.length >= 1) {
        break;
      }
      await page.waitForTimeout(POLL_INTERVAL);
    }

    const timestamp = Date.now();
    const jsonPath = path.join(OUTPUT_DIR, `product-filter-preset-${preset.fileKey}-${timestamp}.json`);
    const screenshotPath = path.join(SCREENSHOT_DIR, `product-filter-preset-${preset.fileKey}-${timestamp}.png`);

    const outputData = {
      preset: preset.name,
      keyword: KEYWORD,
      timestamp,
      appliedFilters,
      failedFilters,
      productsCount: products.length,
      products
    };

    fs.writeFileSync(jsonPath, JSON.stringify(outputData, null, 2), "utf8");

    await page.screenshot({
      path: screenshotPath,
      fullPage: false
    });

    console.log("\n==================================================");
    console.log("APPLY FILTER PRESET COMPLETED");
    console.log("==================================================");
    console.log("Preset used:", preset.name);
    console.log("Applied filters:", appliedFilters);
    console.log("Failed filters:", failedFilters);
    console.log("Products parsed:", products.length);
    console.log("JSON saved to:", jsonPath);
    console.log("Screenshot saved to:", screenshotPath);

    if (products.length === 0) {
      throw new Error("No products parsed.");
    }

    const collectedAt = new Date().toISOString();
    insertProductSearchResults(db, runId, products, collectedAt);

    // Update collection_runs title dynamically
    const pageTitle = await page.title().catch(() => "Xếp hạng Sản phẩm trên TikTok ở Thái Lan");
    db.prepare("UPDATE collection_runs SET page_title = ?, page_url = ? WHERE id = ?").run(pageTitle, page.url(), runId);

    finishCollectionRun(db, runId, "success", `Inserted ${products.length} products`);

    console.log("Saved to SQLite: product_search_results table.");
    console.log("Run ID:", runId);

    await browser.close();
  } catch (error) {
    if (runId) {
      finishCollectionRun(db, runId, "failed", error.message);
    }
    throw error;
  } finally {
    db.close();
  }
}

main().catch((error) => {
  console.error("Apply filter preset failed:");
  console.error(error);
  process.exit(1);
});
