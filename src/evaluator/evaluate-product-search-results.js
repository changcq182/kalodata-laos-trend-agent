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

  // 2. Revenue growth rate (max 15, severe penalty for drops)
  if (product.revenue_growth_rate >= 100) score += 15;
  else if (product.revenue_growth_rate >= 50) score += 10;
  else if (product.revenue_growth_rate >= 10) score += 5;
  else if (product.revenue_growth_rate >= 0) score += 2;
  else if (product.revenue_growth_rate <= -50) score -= 20;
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

  // Price fit (max increase: 20, max decrease: -25)
  const avgPrice = product.avg_unit_price_vnd || ((product.price_min_vnd + product.price_max_vnd) / 2) || 0;
  if (avgPrice > 0) {
    if (avgPrice <= 100_000) score += 20;
    else if (avgPrice <= 250_000) score += 15;
    else if (avgPrice <= 500_000) score += 5;
    else if (avgPrice <= 1_000_000) score -= 10;
    else score -= 25;
  }

  // Matches search intent keyword (e.g. keyword is bag/túi/กระเป๋า)
  const isBag = containsAny(name, ["túi", "bag", "กระเป๋า", "backpack", "balo", "clutch", "ví nam", "ví nữ", "wallet", "pouch"]);
  if (isBag) {
    score += 15;
  }

  // Light, easy to transport and demo content
  const lightEasyKeywords = [
    "áo", "quần", "shirt", "pants", "dress", "váy", "t-shirt", "jeans", "skirt",
    "skincare", "kem", "son", "lipstick", "cosmetic", "serum", "cleanser", "toner",
    "phụ kiện", "accessory", "accessories", "kính", "glasses", "vòng", "ring",
    "nhỏ", "nhẹ", "mini"
  ];
  if (containsAny(name, lightEasyKeywords)) {
    score += 10;
  }

  // Unbranded or no brand dependency
  const brandKeywords = [
    "iphone", "apple", "samsung", "xiaomi", "sony", "nike", "adidas", "gucci", "chanel", "louis vuitton", "lv", "dior", "hermes"
  ];
  if (containsAny(name, brandKeywords)) {
    score -= 15;
  }

  // Heavy/bulky items (difficult/expensive to ship to Laos)
  const heavyBulkyKeywords = [
    "tủ", "cabinet", "giường", "bed", "sofa", "bàn", "table", "nệm", "mattress", "xe máy", "motorcycle", "tạ", "dumbbell", "sắt", "thép", "iron", "steel", "nặng", "heavy"
  ];
  if (containsAny(name, heavyBulkyKeywords)) {
    score -= 20;
  }

  return Math.max(0, Math.min(score, 100));
}

function scoreRisk(product) {
  let score = 15; // base risk
  const name = String(product.product_name || "").toLowerCase();
  const keyword = String(product.keyword || "").toLowerCase();

  // Brands risk (authenticity/copyright issues)
  const brandKeywords = [
    "iphone", "apple", "samsung", "xiaomi", "sony", "dell", "hp", "asus", "nike", "adidas", "gucci", "chanel", "louis vuitton", "lv", "dior", "hermes"
  ];
  if (containsAny(name, brandKeywords)) {
    score += 35;
  }

  // Food/supplement/health risk
  const healthKeywords = [
    "thực phẩm", "supplement", "protein", "lactose", "sữa", "milk", "thuốc", "medicine", "vitamin", "sức khỏe", "health", "diet", "giảm cân", "ăn kiêng", "collagen", "sâm", "ginseng"
  ];
  if (containsAny(name, healthKeywords)) {
    score += 30;
  }

  // Heavy/bulky risk
  const heavyKeywords = [
    "tủ", "cabinet", "giường", "bed", "sofa", "bàn", "table", "nệm", "mattress", "xe máy", "motorcycle", "tạ", "dumbbell", "sắt", "thép", "iron", "steel", "nặng", "heavy", "máy giặt", "tủ lạnh"
  ];
  if (containsAny(name, heavyKeywords)) {
    score += 20;
  }

  // Fragile risk
  const fragileKeywords = [
    "kính", "glass", "gương", "mirror", "gốm", "ceramic", "sứ", "porcelain", "dễ vỡ", "fragile"
  ];
  if (containsAny(name, fragileKeywords)) {
    score += 15;
  }

  // Price risk
  const avgPrice = product.avg_unit_price_vnd || ((product.price_min_vnd + product.price_max_vnd) / 2) || 0;
  if (avgPrice >= 1_500_000) {
    score += 20;
  } else if (avgPrice >= 700_000) {
    score += 10;
  }

  // Deep negative growth risk
  if (product.revenue_growth_rate <= -50) {
    score += 20;
  } else if (product.revenue_growth_rate < 0) {
    score += 10;
  }

  // Launch date too old risk (> 6 months or > 1 year)
  if (product.launch_date) {
    const parts = product.launch_date.split("/");
    if (parts.length === 3) {
      const day = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const year = parseInt(parts[2], 10);
      const launchDate = new Date(year, month, day);
      const now = new Date();
      const ageInDays = (now - launchDate) / (1000 * 60 * 60 * 24);
      if (ageInDays > 365) {
        score += 15;
      } else if (ageInDays > 180) {
        score += 8;
      }
    }
  }

  // Keyword intent mismatch
  const isBag = containsAny(name, ["túi", "bag", "กระเป๋า", "backpack", "balo", "clutch", "ví nam", "ví nữ", "wallet", "pouch"]);
  if (!isBag && keyword.includes("กระเป๋า")) {
    score += 15;
  }

  return Math.max(0, Math.min(score, 100));
}

function makeDecision(product, { trend_score, laos_fit_score, risk_score }) {
  const final_score = Math.round(
    trend_score * 0.45 + laos_fit_score * 0.35 - risk_score * 0.2
  );

  let decision = "reject";

  if (risk_score >= 60) {
    decision = "reject";
  } else if (laos_fit_score < 45) {
    decision = "reject";
  } else if (final_score < 45) {
    decision = "reject";
  } else {
    let canShortlist = true;

    // Rule 5: revenue_growth_rate <= -50% cannot shortlist
    if (product.revenue_growth_rate <= -50) {
      canShortlist = false;
    }

    // Rule 6: price_min_vnd > 700000 cannot shortlist
    if (product.price_min_vnd > 700_000) {
      canShortlist = false;
    }

    // Rule 7: shortlist conditions
    if (final_score >= 65 && laos_fit_score >= 70 && risk_score <= 30 && canShortlist) {
      decision = "shortlist";
    } else if (final_score >= 45) {
      decision = "watch";
    } else {
      decision = "reject";
    }
  }

  return { final_score, decision };
}

function buildReason(product, scores, decision) {
  const reasons = [];

  reasons.push(`Trend: ${scores.trend_score}/100 (Rev: ${product.revenue_text}, Sales: ${product.item_sold_text}, Growth: ${product.revenue_growth_rate_text}).`);
  reasons.push(`Laos Fit: ${scores.laos_fit_score}/100 (Avg Price: ${product.avg_unit_price_text || "N/A"}).`);
  reasons.push(`Risk: ${scores.risk_score}/100.`);

  if (decision === "reject") {
    const rejectReasons = [];
    if (scores.risk_score >= 60) {
      rejectReasons.push(`High risk score (${scores.risk_score} >= 60) due to brand/supplement/bulky properties.`);
    }
    if (scores.laos_fit_score < 45) {
      rejectReasons.push(`Low Laos market fit (${scores.laos_fit_score} < 45) due to high pricing or shipping size.`);
    }
    if (scores.final_score < 45) {
      rejectReasons.push(`Low overall final score (${scores.final_score} < 45).`);
    }
    if (rejectReasons.length === 0) {
      rejectReasons.push("Low performance across primary metrics.");
    }
    reasons.push("REJECTED: " + rejectReasons.join(" "));
  } else if (decision === "shortlist") {
    reasons.push("SHORTLISTED: Excellent market velocity, high compatibility with Laos shipping/price constraints, and minimal risk.");
  } else {
    // watch
    const watchReasons = [];
    if (product.revenue_growth_rate <= -50) {
      watchReasons.push("Revenue growth is declining sharply (<= -50%).");
    }
    if (product.price_min_vnd > 700_000) {
      watchReasons.push("Minimum price exceeds 700,000 VND limit.");
    }
    if (watchReasons.length > 0) {
      reasons.push("WATCH: Kept on watchlist because " + watchReasons.join(" and "));
    } else {
      reasons.push("WATCH: Decent trend signals but moderate fit or risk flags require closer review.");
    }
  }

  return reasons.join(" ");
}

async function main() {
  const db = initDb();

  const latestRun = db
    .prepare(`
      SELECT id
      FROM collection_runs
      WHERE status = 'success' AND source_section IN ('product_search', 'product_filter_preset')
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
      const decisionResult = makeDecision(product, {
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

      evaluation.reason = buildReason(product, evaluation, decisionResult.decision);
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
