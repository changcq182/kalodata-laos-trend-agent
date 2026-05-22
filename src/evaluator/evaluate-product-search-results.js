import { initDb } from "../database/db.js";

function containsAny(text, keywords) {
  const value = String(text || "").toLowerCase();
  return keywords.some((keyword) => value.includes(keyword.toLowerCase()));
}

function scoreTrend(product) {
  let score = 30; // base score

  // 1. Revenue (max 20)
  if (product.revenue_vnd >= 10_000_000_000) score += 20;
  else if (product.revenue_vnd >= 1_000_000_000) score += 15;
  else if (product.revenue_vnd >= 100_000_000) score += 10;
  else if (product.revenue_vnd >= 10_000_000) score += 5;

  // 2. Revenue growth rate (max 15)
  if (product.revenue_growth_rate >= 100) score += 15;
  else if (product.revenue_growth_rate >= 50) score += 10;
  else if (product.revenue_growth_rate >= 10) score += 5;
  else if (product.revenue_growth_rate < 0) score -= 10;

  // 3. Item sold count (max 20)
  if (product.item_sold_count >= 50_000) score += 20;
  else if (product.item_sold_count >= 10_000) score += 15;
  else if (product.item_sold_count >= 1_000) score += 10;
  else if (product.item_sold_count >= 100) score += 5;

  // 4. Creator count (max 15)
  if (product.creator_count >= 100) score += 15;
  else if (product.creator_count >= 50) score += 10;
  else if (product.creator_count >= 10) score += 5;

  // 5. Creator conversion rate (max 15)
  if (product.creator_conversion_rate >= 10) score += 15;
  else if (product.creator_conversion_rate >= 5) score += 10;
  else if (product.creator_conversion_rate >= 1) score += 5;

  // 6. Video revenue (max 15)
  if (product.video_revenue_vnd >= 1_000_000_000) score += 15;
  else if (product.video_revenue_vnd >= 100_000_000) score += 10;
  else if (product.video_revenue_vnd >= 10_000_000) score += 5;

  return Math.max(0, Math.min(score, 100));
}

function scoreLaosFit(product) {
  let score = 50; // base score
  const name = String(product.product_name || "").toLowerCase();
  const keyword = String(product.keyword || "").toLowerCase();

  // Price fit (max increase: 20, max decrease: -20)
  const avgPrice = product.avg_unit_price_vnd || ((product.price_min_vnd + product.price_max_vnd) / 2) || 0;
  if (avgPrice > 0) {
    if (avgPrice <= 150_000) score += 20;
    else if (avgPrice <= 400_000) score += 15;
    else if (avgPrice <= 800_000) score += 5;
    else if (avgPrice >= 1_500_000) score -= 20;
  }

  // Keywords that represent light, easy to ship, easy content (e.g. bags, accessories, simple cosmetics, clothes)
  const positiveKeywords = [
    "túi", "bag", "กระเป๋า",
    "mũ", "hat", "kính", "glasses",
    "áo", "quần", "shirt", "pants", "dress", "váy",
    "skincare", "kem", "son", "lipstick", "cosmetic",
    "phụ kiện", "accessory", "accessories",
    "nhỏ", "nhẹ", "mini"
  ];

  if (containsAny(name, positiveKeywords) || containsAny(keyword, positiveKeywords)) {
    score += 15;
  }

  // Avoid heavy items, large brand electronics, massive home furniture
  const negativeKeywords = [
    "iphone", "samsung", "apple", "xiaomi", "ipad", "laptop", "tivi", "tv",
    "tủ lạnh", "refrigerator", "máy giặt", "washing machine",
    "nệm", "đệm", "mattress", "giường", "bed", "sofa", "bàn ăn",
    "tạ", "dumbbell", "sắt", "thép", "iron", "steel",
    "nặng", "heavy"
  ];

  if (containsAny(name, negativeKeywords)) {
    score -= 25;
  }

  return Math.max(0, Math.min(score, 100));
}

function scoreRisk(product) {
  let score = 15; // base risk
  const name = String(product.product_name || "").toLowerCase();

  // Brands risk (high risk of copycat/copyright/authenticity)
  const brandKeywords = [
    "iphone", "apple", "samsung", "xiaomi", "sony", "dell", "hp", "asus", "nike", "adidas", "gucci", "chanel", "louis vuitton", "lv"
  ];
  if (containsAny(name, brandKeywords)) {
    score += 35;
  }

  // Health/Supplement/Food risk (regulatory import issues in Laos)
  const healthKeywords = [
    "thực phẩm", "supplement", "protein", "lactose", "sữa", "milk", "thuốc", "medicine", "vitamin", "sức khỏe", "health", "diet", "giảm cân", "ăn kiêng", "collagen"
  ];
  if (containsAny(name, healthKeywords)) {
    score += 30;
  }

  // Heavy/bulky risk
  const heavyKeywords = [
    "tủ", "cabinet", "giường", "bed", "sofa", "bàn", "table", "nệm", "mattress", "xe máy", "motorcycle", "tủ lạnh", "máy giặt"
  ];
  if (containsAny(name, heavyKeywords)) {
    score += 20;
  }

  // Fragile risk (glass, mirrors, ceramics)
  const fragileKeywords = [
    "kính", "glass", "gương", "mirror", "gốm", "ceramic", "sứ", "porcelain", "dễ vỡ", "fragile"
  ];
  if (containsAny(name, fragileKeywords)) {
    score += 15;
  }

  // High price risk
  const avgPrice = product.avg_unit_price_vnd || ((product.price_min_vnd + product.price_max_vnd) / 2) || 0;
  if (avgPrice >= 1_500_000) {
    score += 20;
  }

  return Math.max(0, Math.min(score, 100));
}

function makeDecision({ trend_score, laos_fit_score, risk_score }) {
  const final_score = Math.round(
    trend_score * 0.45 + laos_fit_score * 0.35 - risk_score * 0.2
  );

  let decision = "reject";

  if (risk_score >= 55 || laos_fit_score < 45) {
    decision = "reject";
  } else if (final_score >= 60 && laos_fit_score >= 60 && risk_score < 40) {
    decision = "shortlist";
  } else if (final_score >= 40) {
    decision = "watch";
  }

  return { final_score, decision };
}

function buildReason(product, scores) {
  const reasons = [];

  reasons.push(`Trend score ${scores.trend_score}/100 based on revenue (${product.revenue_text}), sales (${product.item_sold_text}), and video engagement.`);
  reasons.push(`Laos fit score ${scores.laos_fit_score}/100 based on price (${product.price_text}) and product type suitability.`);
  reasons.push(`Risk score ${scores.risk_score}/100 evaluating brand copyright, health supplements, shipping weight, and fragility.`);

  return reasons.join(" ");
}

async function main() {
  const db = initDb();

  const latestRun = db
    .prepare(`
      SELECT id
      FROM collection_runs
      WHERE status = 'success' AND source_section = 'product_search'
      ORDER BY id DESC
      LIMIT 1
    `)
    .get();

  if (!latestRun) {
    throw new Error("No successful collection run found for product search.");
  }

  const products = db
    .prepare(`
      SELECT *
      FROM product_search_results
      WHERE run_id = ?
      ORDER BY rank ASC
    `)
    .all(latestRun.id);

  if (products.length === 0) {
    console.log(`No products found for run ID: ${latestRun.id}`);
    db.close();
    return;
  }

  // Clear existing evaluations for this run to avoid duplicates if run multiple times
  db.prepare("DELETE FROM product_search_evaluations WHERE run_id = ?").run(latestRun.id);

  const insertEvaluation = db.prepare(`
    INSERT INTO product_search_evaluations (
      product_search_result_id,
      run_id,
      keyword,
      trend_score,
      laos_fit_score,
      risk_score,
      final_score,
      decision,
      reason,
      evaluated_at,
      raw_json
    )
    VALUES (
      @product_search_result_id,
      @run_id,
      @keyword,
      @trend_score,
      @laos_fit_score,
      @risk_score,
      @final_score,
      @decision,
      @reason,
      @evaluated_at,
      @raw_json
    )
  `);

  const insertMany = db.transaction((items) => {
    for (const product of items) {
      const trend_score = scoreTrend(product);
      const laos_fit_score = scoreLaosFit(product);
      const risk_score = scoreRisk(product);
      const decisionResult = makeDecision({
        trend_score,
        laos_fit_score,
        risk_score
      });

      const evaluation = {
        product_search_result_id: product.id,
        run_id: product.run_id,
        keyword: product.keyword,
        trend_score,
        laos_fit_score,
        risk_score,
        final_score: decisionResult.final_score,
        decision: decisionResult.decision,
        reason: "",
        evaluated_at: new Date().toISOString()
      };

      evaluation.reason = buildReason(product, evaluation);
      evaluation.raw_json = JSON.stringify({ product, evaluation });

      insertEvaluation.run(evaluation);
    }
  });

  insertMany(products);

  const results = db
    .prepare(`
      SELECT
        r.rank,
        r.product_name,
        r.price_text,
        r.revenue_text,
        e.trend_score,
        e.laos_fit_score,
        e.risk_score,
        e.final_score,
        e.decision
      FROM product_search_evaluations e
      JOIN product_search_results r ON r.id = e.product_search_result_id
      WHERE e.run_id = ?
      ORDER BY e.final_score DESC
    `)
    .all(latestRun.id);

  console.log(`Evaluated run ID: ${latestRun.id}`);
  console.table(results);

  db.close();
}

main().catch((error) => {
  console.error("Evaluate product search results failed:");
  console.error(error);
  process.exit(1);
});
