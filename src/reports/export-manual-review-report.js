import fs from "fs";
import path from "path";

const EXPORTS_DIR = "data/exports";

function escapeCsv(value) {
  if (value === null || value === undefined) return "";
  const text = String(value).replace(/"/g, '""');
  return `"${text}"`;
}

function toCsv(rows) {
  if (rows.length === 0) return "";

  const headers = Object.keys(rows[0]);

  const lines = [
    headers.map(escapeCsv).join(","),
    ...rows.map((row) => headers.map((header) => escapeCsv(row[header])).join(","))
  ];

  return lines.join("\n");
}

function parsePriceToVnd(priceText) {
  if (!priceText) return 0;
  const prices = priceText.split("-").map((p) => {
    let cleaned = p.replace(/[^\d,kMtr]/g, "").replace(",", ".");
    let multiplier = 1;
    if (cleaned.includes("tr")) {
      multiplier = 1_000_000;
      cleaned = cleaned.replace("tr", "");
    } else if (cleaned.includes("k")) {
      multiplier = 1_000;
      cleaned = cleaned.replace("k", "");
    }
    const val = parseFloat(cleaned);
    return isNaN(val) ? 0 : val * multiplier;
  });
  return Math.max(...prices);
}

function parseItemSold(soldText) {
  if (!soldText) return 0;
  let cleaned = soldText.replace(/[^\d,kM]/g, "").replace(",", ".");
  let multiplier = 1;
  if (cleaned.includes("k")) {
    multiplier = 1_000;
    cleaned = cleaned.replace("k", "");
  }
  const val = parseFloat(cleaned);
  return isNaN(val) ? 0 : val * multiplier;
}

function parseGrowthRate(growthText) {
  if (!growthText) return 0;
  if (growthText.includes(">999.9%")) return 1000;
  let cleaned = growthText.replace(/[^\d\-.]/g, "");
  const val = parseFloat(cleaned);
  return isNaN(val) ? 0 : val;
}

function containsAny(text, keywords) {
  const value = String(text || "").toLowerCase();
  return keywords.some((keyword) => value.includes(keyword.toLowerCase()));
}

async function main() {
  fs.mkdirSync(EXPORTS_DIR, { recursive: true });

  // Find latest batch-product-ranking-*.json
  const files = fs.readdirSync(EXPORTS_DIR);
  const rankingFiles = files
    .filter((f) => f.startsWith("batch-product-ranking-") && f.endsWith(".json"))
    .map((f) => {
      const parts = f.replace("batch-product-ranking-", "").replace(".json", "").split("-");
      const timestamp = parseInt(parts[0], 10);
      return { file: f, timestamp };
    })
    .sort((a, b) => b.timestamp - a.timestamp);

  if (rankingFiles.length === 0) {
    throw new Error("No batch-product-ranking-*.json files found.");
  }

  const latestRankingFile = rankingFiles[0].file;
  const rankingPath = path.join(EXPORTS_DIR, latestRankingFile);
  console.log(`Reading latest batch ranking from: ${rankingPath}`);

  const rankingData = JSON.parse(fs.readFileSync(rankingPath, "utf8"));
  const inputRows = rankingData.rows || [];

  // Filter: decision = shortlist or watch
  // Sort: final_score DESC
  // Limit: top 20
  const filteredRows = inputRows
    .filter((row) => row.decision === "shortlist" || row.decision === "watch")
    .sort((a, b) => b.final_score - a.final_score)
    .slice(0, 20);

  console.log(`Filtered ${filteredRows.length} candidates from ${inputRows.length} total rows.`);

  const brandKeywords = [
    "iphone", "apple", "samsung", "xiaomi", "sony", "nike", "adidas", "gucci", "chanel", 
    "louis vuitton", "lv", "dior", "hermes", "mangu", "adidas", "kuro", "kuromi", "owala"
  ];
  const healthKeywords = [
    "thực phẩm", "supplement", "protein", "lactose", "sữa", "milk", "thuốc", "medicine", 
    "vitamin", "sức khỏe", "health", "diet", "giảm cân", "ăn kiêng", "collagen", "sâm", 
    "ginseng", "trà", "tea", "kẹo", "candy", "bánh", "cake", "food"
  ];

  const reviewedRows = filteredRows.map((row) => {
    // 1. manual_review_priority
    let priority = "low";
    if (row.final_score >= 60) {
      priority = "high";
    } else if (row.final_score >= 50) {
      priority = "medium";
    }

    // Parse metrics for logic
    const priceVnd = parsePriceToVnd(row.price_text);
    const itemSoldCount = parseItemSold(row.item_sold_text);
    const growthRate = parseGrowthRate(row.revenue_growth_rate_text);

    // 2. suggested_action logic
    let suggestedAction = "general_review";
    
    const isBrandOrSupplement = containsAny(row.product_name, brandKeywords) || containsAny(row.product_name, healthKeywords);
    const isHighPrice = priceVnd >= 500000;
    const isHighRisk = row.risk_score >= 30;
    const isGoodSalesAndGrowth = itemSoldCount >= 150 && growthRate >= 30;

    if (isBrandOrSupplement) {
      suggestedAction = "risk_review";
    } else if (isHighPrice || isHighRisk) {
      suggestedAction = "check_supplier_and_risk";
    } else if (isGoodSalesAndGrowth) {
      suggestedAction = "check_supplier";
    }

    // 3. supplier_check helper suggestions
    let supplierCheck = "Verify supplier rating, transaction history, and response rate on the source platform.";
    if (isHighPrice) {
      supplierCheck = "Check wholesale price tiers, bulk discounts, and return/refund policies for high-ticket items.";
    } else if (containsAny(row.product_name, ["กระเป๋า", "bag", "backpack"])) {
      supplierCheck = "Confirm bag material durability, zipper quality, and packaging volume for shipping cost optimization.";
    } else if (containsAny(row.product_name, ["ชั้นวาง", "shelf", "rack"])) {
      supplierCheck = "Confirm steel thickness, load capacity, and weight of packaging to calculate shipping costs.";
    }

    // 4. content_angle helper suggestions
    let contentAngle = "Demonstrate problem-solving capabilities, step-by-step usage guide, and high-quality close-up product details.";
    if (containsAny(row.product_name, ["กระเป๋า", "bag", "backpack"])) {
      contentAngle = "Focus on capacity test, waterproof features, fashion styling matching, and travel/daily use scenarios in short videos.";
    } else if (containsAny(row.product_name, ["ชั้นวาง", "shelf", "rack"])) {
      contentAngle = "Highlight easy assembly, heavy-load test, space-saving features, and home organization transformations.";
    } else if (containsAny(row.product_name, ["ขวดน้ำ", "bottle"])) {
      contentAngle = "Showcase temperature retention, leak-proof test, cute/aesthetic design, and school/sports convenience.";
    }

    // 5. review_reason
    const reviewReason = `Final Score: ${row.final_score}/100. Trend: ${row.trend_score}/100. Laos Fit: ${row.laos_fit_score}/100. Risk: ${row.risk_score}/100. Growth: ${row.revenue_growth_rate_text}. Sales: ${row.item_sold_text} units.`;

    return {
      keyword: row.keyword,
      run_id: row.run_id,
      rank: row.rank,
      product_name: row.product_name,
      price_text: row.price_text,
      revenue_text: row.revenue_text,
      item_sold_text: row.item_sold_text,
      revenue_growth_rate_text: row.revenue_growth_rate_text,
      trend_score: row.trend_score,
      laos_fit_score: row.laos_fit_score,
      risk_score: row.risk_score,
      final_score: row.final_score,
      decision: row.decision,
      reason: row.reason,
      manual_review_priority: priority,
      review_reason: reviewReason,
      suggested_action: suggestedAction,
      supplier_check: supplierCheck,
      content_angle: contentAngle
    };
  });

  // Statistics
  const totalExported = reviewedRows.length;
  let highCount = 0;
  let mediumCount = 0;
  let lowCount = 0;

  for (const row of reviewedRows) {
    if (row.manual_review_priority === "high") highCount++;
    else if (row.manual_review_priority === "medium") mediumCount++;
    else lowCount++;
  }

  const timestamp = Date.now();
  const jsonPath = path.join(EXPORTS_DIR, `manual-review-report-${timestamp}.json`);
  const csvPath = path.join(EXPORTS_DIR, `manual-review-report-${timestamp}.csv`);

  fs.writeFileSync(jsonPath, JSON.stringify({
    exported_at: new Date().toISOString(),
    source_ranking_file: latestRankingFile,
    total_exported: totalExported,
    priority_stats: {
      high: highCount,
      medium: mediumCount,
      low: lowCount
    },
    rows: reviewedRows
  }, null, 2), "utf8");

  fs.writeFileSync(csvPath, toCsv(reviewedRows), "utf8");

  console.log("\n==================================================");
  console.log("MANUAL REVIEW REPORT EXPORT COMPLETED");
  console.log("==================================================");
  console.log("Total rows exported:", totalExported);
  console.log(`High priority count: ${highCount}`);
  console.log(`Medium priority count: ${mediumCount}`);
  console.log(`Low priority count: ${lowCount}`);
  console.log("JSON saved to:", jsonPath);
  console.log("CSV saved to:", csvPath);

  console.log("\nTop 10 reviewed products:");
  console.table(reviewedRows.slice(0, 10).map((row) => ({
    keyword: row.keyword,
    product_name: row.product_name.slice(0, 50),
    final_score: row.final_score,
    priority: row.manual_review_priority,
    action: row.suggested_action
  })));
}

main().catch((error) => {
  console.error("Export manual review report failed:");
  console.error(error);
  process.exit(1);
});
