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

  console.log("Connecting to browser CDP...");
  const browser = await chromium.connectOverCDP(CDP_ENDPOINT);
  const context = browser.contexts()[0];

  if (!context) {
    throw new Error("No browser context found.");
  }

  const page = context.pages()[0] || await context.newPage();

  console.log("Navigating to:", TARGET_URL);

  await page.goto(TARGET_URL, {
    waitUntil: "domcontentloaded",
    timeout: 60000
  });

  // Wait for page to stabilize and render
  console.log("Waiting for page load...");
  await page.waitForTimeout(10000);

  // Scroll to trigger any lazy loaded sidebar components
  console.log("Scrolling page to trigger lazy layouts...");
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(2000);
  await page.mouse.wheel(0, -600);
  await page.waitForTimeout(2000);

  console.log("Detecting filters on left sidebar...");

  // Phase 1: Identify all filter items on the left side
  const detectedFilters = await page.evaluate(() => {
    const keywords = [
      // English
      "Filters", "Dates", "Category", "Revenue(₫)", "Sales", 
      "Revenue Source (Content)", "Revenue Source (Channel)", 
      "Revenue Growth Rate", "Avg. Unit Price(₫)", 
      "Is Affiliate Product", "Creator Number", 
      "Creator Conversion Ratio", "Shipping Option", 
      "Launch Date", "Commission Rate",
      // Vietnamese
      "Thời gian", "Danh mục", "Doanh thu", "Lượt bán",
      "Nguồn doanh thu(nội dung)", "Nguồn doanh thu(Kênh)",
      "Tỉ lệ tăng trưởng doanh thu", "Đơn giá bình quân",
      "Sản phẩm affiliate", "Số lượng nhà sáng tạo",
      "Tỷ lệ chuyển đổi của Nhà sáng tạo", "Phương thức gửi hàng",
      "Ngày đăng tải", "Tỉ lệ hoa hồng"
    ];

    const results = [];
    const allElements = Array.from(document.querySelectorAll('*'));
    
    // We also search by coordinates (left side, width > 50, height > 15, has text)
    const geometryCandidates = allElements.filter(el => {
      const rect = el.getBoundingClientRect();
      const isVisible = rect.width > 20 && rect.height > 10 && rect.left < 280 && rect.top > 60;
      if (!isVisible) return false;
      const text = (el.innerText || '').trim();
      return text.length > 0 && text.length < 50 && !text.includes('\n');
    });

    const addedTexts = new Set();

    // Helper to find clickable container
    function findClickableTarget(el) {
      let current = el;
      for (let i = 0; i < 4; i++) {
        if (!current) break;
        const style = window.getComputedStyle(current);
        if (
          style.cursor === 'pointer' ||
          current.tagName === 'BUTTON' ||
          current.className.includes('cursor-pointer') ||
          current.className.includes('ant-select') ||
          current.className.includes('ant-collapse-header')
        ) {
          return current;
        }
        current = current.parentElement;
      }
      return el;
    }

    // Process geometry-based candidates first
    geometryCandidates.forEach(el => {
      const text = (el.innerText || '').trim();
      if (addedTexts.has(text)) return;

      // Ignore actions like Submit, Reset, Save
      const lowerText = text.toLowerCase();
      if (
        lowerText === 'submit' || 
        lowerText === 'reset' || 
        lowerText === 'nộp' || 
        lowerText === 'lọc lại' ||
        lowerText === 'save selected filters' ||
        lowerText === 'lọc' ||
        lowerText === 'filters'
      ) {
        return;
      }

      const rect = el.getBoundingClientRect();
      const targetEl = findClickableTarget(el);
      const targetRect = targetEl.getBoundingClientRect();

      results.push({
        label: text,
        tagName: el.tagName,
        className: el.className || '',
        id: el.id || '',
        role: el.getAttribute('role') || '',
        ariaLabel: el.getAttribute('aria-label') || '',
        placeholder: el.getAttribute('placeholder') || '',
        rect: {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        },
        clickTargetRect: {
          x: Math.round(targetRect.x),
          y: Math.round(targetRect.y),
          width: Math.round(targetRect.width),
          height: Math.round(targetRect.height)
        }
      });
      addedTexts.add(text);
    });

    return results;
  });

  console.log(`Found ${detectedFilters.length} potential filter controls.`);

  const finalFilters = [];

  // Phase 2: Click each filter slowly, inspect options, and close it
  for (const filter of detectedFilters) {
    console.log(`\nInspecting: "${filter.label}"`);
    
    // Position to click
    const clickX = filter.clickTargetRect.x + filter.clickTargetRect.width / 2;
    const clickY = filter.clickTargetRect.y + filter.clickTargetRect.height / 2;

    try {
      // Move mouse and click slowly
      await page.mouse.move(clickX, clickY);
      await page.mouse.down();
      await page.waitForTimeout(100);
      await page.mouse.up();

      // Wait for dropdown/popup to appear
      await page.waitForTimeout(1500);

      // Check what appeared in the page DOM
      const openedDetails = await page.evaluate(() => {
        // Find dropdowns and popups that are currently visible
        const dropdowns = Array.from(document.querySelectorAll('.ant-select-dropdown, .ant-picker-dropdown, .ant-popover, .ant-tooltip, [class*="dropdown"], [class*="popover"]'))
          .filter(el => {
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          });

        // Find visible inputs in the DOM
        const visibleInputs = Array.from(document.querySelectorAll('input, select, textarea, [role="combobox"]'))
          .filter(el => {
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          })
          .map(el => {
            const rect = el.getBoundingClientRect();
            return {
              tag: el.tagName,
              type: el.getAttribute('type') || el.type || '',
              placeholder: el.getAttribute('placeholder') || '',
              className: el.className || '',
              value: el.value || '',
              rect: {
                x: Math.round(rect.x),
                y: Math.round(rect.y),
                width: Math.round(rect.width),
                height: Math.round(rect.height)
              }
            };
          });

        // Find dropdown options
        const options = dropdowns.flatMap(dd => {
          return Array.from(dd.querySelectorAll('.ant-select-item, [class*="item"], li, [role="option"]'))
            .map(opt => (opt.innerText || '').trim())
            .filter(Boolean);
        });

        // Get inner text of dropdowns
        const dropdownTexts = dropdowns.map(dd => (dd.innerText || '').trim()).filter(Boolean);

        return {
          hasDropdown: dropdowns.length > 0,
          dropdownTexts,
          options,
          inputs: visibleInputs
        };
      });

      // Classify the filter type based on inputs and labels
      let type = "unknown";
      const lowerLabel = filter.label.toLowerCase();
      
      const isDate = lowerLabel.includes("time") || lowerLabel.includes("date") || lowerLabel.includes("ngày") || lowerLabel.includes("thời gian");
      const isAffiliateOrShip = lowerLabel.includes("affiliate") || lowerLabel.includes("shipping") || lowerLabel.includes("gửi hàng") || lowerLabel.includes("vận chuyển");
      
      if (isDate) {
        type = "date";
      } else if (openedDetails.inputs.length >= 2 && openedDetails.inputs.some(inp => inp.tag === 'INPUT' && (inp.type === 'text' || inp.type === 'number'))) {
        type = "range input";
      } else if (openedDetails.options.length > 0 || openedDetails.hasDropdown) {
        type = "dropdown";
      } else if (openedDetails.inputs.length === 1 && openedDetails.inputs[0].type === 'checkbox') {
        type = "toggle";
      } else if (isAffiliateOrShip) {
        type = "dropdown"; // usually dropdown or multiselect
      }

      filter.type = type;
      filter.details = openedDetails;

      console.log(`  > Type determined: ${type}`);
      if (openedDetails.options.length > 0) {
        console.log(`  > Options detected: ${openedDetails.options.slice(0, 5).join(', ')}...`);
      }
      if (openedDetails.inputs.length > 0) {
        console.log(`  > Inputs detected: ${openedDetails.inputs.length} items.`);
      }

      // Close the dropdown/popover safely by clicking the neutral header zone (Filters title area: x=30, y=88) or pressing Escape
      await page.keyboard.press('Escape');
      await page.mouse.click(30, 88);
      await page.waitForTimeout(1000);

    } catch (clickError) {
      console.error(`  > Failed to inspect filter "${filter.label}":`, clickError.message);
      filter.type = "unknown";
      filter.error = clickError.message;
    }

    finalFilters.push(filter);
  }

  const timestamp = Date.now();
  const jsonPath = path.join(OUTPUT_DIR, `product-filters-inspect-${timestamp}.json`);
  const screenshotPath = path.join(SCREENSHOT_DIR, `product-filters-inspect-${timestamp}.png`);

  const outputData = {
    url: page.url(),
    title: await page.title(),
    timestamp,
    filtersCount: finalFilters.length,
    filters: finalFilters
  };

  fs.writeFileSync(jsonPath, JSON.stringify(outputData, null, 2), "utf8");

  await page.screenshot({
    path: screenshotPath,
    fullPage: false
  });

  console.log("\n==================================================");
  console.log("INSPECTION COMPLETED SUCCESSFULLY");
  console.log("==================================================");
  console.log("JSON saved to:", jsonPath);
  console.log("Screenshot saved to:", screenshotPath);
  console.log("Total filters detected:", finalFilters.length);

  await browser.close();
}

main().catch((error) => {
  console.error("Inspect product filters failed:");
  console.error(error);
  process.exit(1);
});
