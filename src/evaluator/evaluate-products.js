import { initDb } from "../database/db.js";

function containsAny(text, keywords) {
  const value = String(text || "").toLowerCase();
  return keywords.some((keyword) => value.includes(keyword.toLowerCase()));
}

function scoreTrend(product) {
  let score = 0;

  if (product.revenue_vnd >= 40_000_000_000) score += 40;
  else if (product.revenue_vnd >= 30_000_000_000) score += 35;
  else if (product.revenue_vnd >= 20_000_000_000) score += 25;
  else if (product.revenue_vnd >= 10_000_000_000) score += 15;

  if (product.sales_count >= 70_000) score += 35;
  else if (product.sales_count >= 20_000) score += 25;
  else if (product.sales_count >= 10_000) score += 15;
  else if (product.sales_count >= 1_000) score += 8;

  if (product.rank <= 3) score += 15;
  else if (product.rank <= 5) score += 10;

  return Math.min(score, 100);
}

function scoreLaosFit(product) {
  let score = 50;
  const name = product.product_name || "";

  if (product.price_vnd <= 100_000) score += 20;
  else if (product.price_vnd <= 300_000) score += 15;
  else if (product.price_vnd <= 700_000) score += 5;
  else if (product.price_vnd >= 1_000_000) score -= 20;

  if (
    containsAny(name, [
      "400g",
      "โปรตีน",
      "ถุงมือ",
      "อุปกรณ์",
      "น้ำพริก",
      "มุมกระจก"
    ])
  ) {
    score += 10;
  }

  if (
    containsAny(name, [
      "iphone",
      "โทรศัพท์",
      "ที่นอน",
      "mattress",
      "spring",
      "เครื่อง"
    ])
  ) {
    score -= 25;
  }

  return Math.max(0, Math.min(score, 100));
}

function scoreRisk(product) {
  let score = 20;
  const name = product.product_name || "";

  if (
    containsAny(name, [
      "iphone",
      "โทรศัพท์",
      "protein",
      "โปรตีน",
      "อาหาร",
      "น้ำพริก",
      "supplement",
      "วิตามิน"
    ])
  ) {
    score += 30;
  }

  if (
    containsAny(name, [
      "ที่นอน",
      "mattress",
      "spring",
      "เครื่อง",
      "128 GB"
    ])
  ) {
    score += 20;
  }

  if (product.price_vnd >= 1_000_000) score += 20;

  return Math.max(0, Math.min(score, 100));
}

function makeDecision({ trend_score, laos_fit_score, risk_score }) {
  const final_score = Math.round(
    trend_score * 0.45 + laos_fit_score * 0.35 - risk_score * 0.2
  );

  let decision = "reject";

  if (risk_score >= 70) {
    decision = "reject";
  } else if (final_score >= 60 && laos_fit_score >= 60) {
    decision = "shortlist";
  } else if (final_score >= 40) {
    decision = "watch";
  }

  return { final_score, decision };
}

function buildReason(product, scores) {
  const reasons = [];

  reasons.push(`Trend score ${scores.trend_score} dựa trên doanh thu ${product.revenue_text} và lượt bán ${product.sales_text}.`);
  reasons.push(`Laos fit score ${scores.laos_fit_score} dựa trên giá ${product.price_text} và loại sản phẩm.`);
  reasons.push(`Risk score ${scores.risk_score} dựa trên rủi ro hàng nặng, hàng brand, thực phẩm/sức khỏe hoặc giá trị cao.`);

  return reasons.join(" ");
}

async function main() {
  const db = initDb();

  const latestRun = db
    .prepare(`
      SELECT id
      FROM collection_runs
      WHERE status = 'success'
      ORDER BY id DESC
      LIMIT 1
    `)
    .get();

  if (!latestRun) {
    throw new Error("No successful collection run found.");
  }

  const products = db
    .prepare(`
      SELECT *
      FROM products
      WHERE run_id = ?
      ORDER BY rank ASC
    `)
    .all(latestRun.id);

  const insertEvaluation = db.prepare(`
    INSERT INTO evaluations (
      product_id,
      run_id,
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
      @product_id,
      @run_id,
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
        product_id: product.id,
        run_id: product.run_id,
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
        p.rank,
        p.product_name,
        p.price_text,
        p.revenue_text,
        p.sales_text,
        e.trend_score,
        e.laos_fit_score,
        e.risk_score,
        e.final_score,
        e.decision
      FROM evaluations e
      JOIN products p ON p.id = e.product_id
      WHERE e.run_id = ?
      ORDER BY e.final_score DESC
    `)
    .all(latestRun.id);

  console.log(`Evaluated run ID: ${latestRun.id}`);
  console.table(results);

  db.close();
}

main().catch((error) => {
  console.error("Evaluate products failed:");
  console.error(error);
  process.exit(1);
});
