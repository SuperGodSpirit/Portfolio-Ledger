/** A real zero premium and an unavailable premium are different values. */
export function parseGmp(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const match = value.replace(/[,\s]/g, "").replace(/\u2212/g, "-").match(/^(?:₹|Rs\.?)?([+-]?\d+(?:\.\d+)?)$/i);
  return match && Number.isFinite(Number(match[1])) ? Number(match[1]) : null;
}
