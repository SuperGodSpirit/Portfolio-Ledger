// Store money in integer paise and percentages in hundredths of a percent.
export const maxInvestorAmount = 100_000_000_000;

export function parseTwoDecimals(value: string): number | null {
  if (!/^\d+(?:\.\d{0,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(amount) && amount <= maxInvestorAmount ? amount : null;
}

export const formatInvestorMoney = (paise: number) =>
  (paise / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });

export const investorDay = (date = new Date()) => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
}).format(date);

export const formatInvestorDay = (date: string) => new Date(
  date.length === 10 ? `${date}T00:00:00Z` : date,
).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });

export function allocateInvestorShares(gross: number, splits: { mode: "percent" | "amount"; value: number }[]) {
  const scale = 10_000;
  const basis = Math.abs(gross);
  const exact = splits.map(row => row.mode === "amount" ? row.value * scale : Math.min(row.value, scale) * basis);
  const exactTotal = exact.reduce((total, value) => total + value, 0);
  const amounts = exact.map(value => Math.floor(value / scale));
  const total = Math.round(exactTotal / scale);
  const extra = total - amounts.reduce((sum, amount) => sum + amount, 0);
  // Round the combined cut once. Give any residual paise to the largest fractions.
  const roundingOrder = exact.map((value, index) => ({ index, fraction: value % scale }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of roundingOrder.slice(0, extra)) amounts[index]++;
  return {
    amounts,
    total,
    exceeds: exactTotal > basis * scale || splits.some(row => row.mode === "percent" && row.value > scale),
  };
}
