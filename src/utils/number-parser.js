export function parseVietnameseMoneyToVnd(value) {
  if (!value || typeof value !== "string") return null;

  const cleaned = value
    .replace("₫", "")
    .replace(/\s/g, "")
    .trim()
    .toLowerCase();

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

export function parseSalesCount(value) {
  if (!value || typeof value !== "string") return null;

  const cleaned = value.replace(/[^\d]/g, "");
  if (!cleaned) return null;

  const number = Number(cleaned);
  return Number.isNaN(number) ? null : number;
}
