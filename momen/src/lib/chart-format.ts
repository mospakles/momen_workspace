// Shared by the dashboard page (server) and the charts (client).

// Chart colours, checked for colour-blind separation and contrast on the white card:
// plum is a step lighter than the brand plum so it clears the chart lightness band.
export const SERIES = ["#7a3569", "#b8893a"] as const;

const CURRENCY = process.env.NEXT_PUBLIC_CURRENCY_SYMBOL ?? "₦";
export const naira = (n: number) => `${n < 0 ? "−" : ""}${CURRENCY}${Math.abs(n).toLocaleString("en-NG")}`;
/** ₦950, ₦12.5K, ₦1.2M */
export function compact(n: number, currency = true) {
  const a = Math.abs(n);
  const s = a >= 1e6 ? `${+(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M` : a >= 1e4 ? `${+(a / 1e3).toFixed(0)}K` : a >= 1e3 ? `${+(a / 1e3).toFixed(1)}K` : String(a);
  return `${n < 0 ? "−" : ""}${currency ? CURRENCY : ""}${s}`;
}
