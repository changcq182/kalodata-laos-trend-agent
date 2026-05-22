export function parseNumericValue(value) {
  if (!value || typeof value !== "string") return null;
  const cleaned = value.replace(/\s/g, "").trim().toLowerCase();
  if (!cleaned) return null;

  let multiplier = 1;
  let numericPart = cleaned;

  if (cleaned.endsWith("k")) {
    multiplier = 1_000;
    numericPart = cleaned.slice(0, -1);
  } else if (cleaned.endsWith("tr")) {
    multiplier = 1_000_000;
    numericPart = cleaned.slice(0, -2);
  } else if (cleaned.endsWith("tỉ") || cleaned.endsWith("ty") || cleaned.endsWith("tỷ")) {
    multiplier = 1_000_000_000;
    numericPart = cleaned.slice(0, -2);
  }

  const normalizedNumber = numericPart.replace(",", ".");
  const number = Number(normalizedNumber);

  if (Number.isNaN(number)) return null;

  return Math.round(number * multiplier);
}

export function parseVietnameseMoneyToVnd(value) {
  if (!value || typeof value !== "string") return null;
  const withoutVnd = value.replace("₫", "").trim();
  return parseNumericValue(withoutVnd);
}

export function parsePriceRange(value) {
  if (!value || typeof value !== "string") return { min: null, max: null };
  const parts = value.split("-").map(p => p.trim());
  if (parts.length === 1) {
    const val = parseVietnameseMoneyToVnd(parts[0]);
    return { min: val, max: val };
  } else if (parts.length === 2) {
    const min = parseVietnameseMoneyToVnd(parts[0]);
    const max = parseVietnameseMoneyToVnd(parts[1]);
    return { min, max };
  }
  return { min: null, max: null };
}

export function parsePercentage(value) {
  if (!value || typeof value !== "string") return null;
  const cleaned = value.replace("%", "").replace(/\s/g, "").trim();
  if (!cleaned) return null;
  const normalizedNumber = cleaned.replace(",", ".");
  const number = Number(normalizedNumber);
  return Number.isNaN(number) ? null : number;
}

export function parseSalesCount(value) {
  if (!value || typeof value !== "string") return null;
  return parseNumericValue(value);
}

