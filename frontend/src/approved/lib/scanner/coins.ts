export type CoinId = "quarter" | "nickel" | "dime" | "penny";

export interface CoinSpec {
  id: CoinId;
  name: string;
  /** Published diameter of the US denomination, in millimetres. */
  diameterMm: number;
  tone: "silver" | "copper";
  reeded: boolean;
  mark: string;
}

export const COINS: readonly CoinSpec[] = [
  { id: "quarter", name: "Quarter", diameterMm: 24.26, tone: "silver", reeded: true, mark: "25" },
  { id: "nickel", name: "Nickel", diameterMm: 21.21, tone: "silver", reeded: false, mark: "5" },
  { id: "dime", name: "Dime", diameterMm: 17.91, tone: "silver", reeded: true, mark: "10" },
  { id: "penny", name: "Penny", diameterMm: 19.05, tone: "copper", reeded: false, mark: "1" },
];

const FALLBACK: CoinSpec = { id: "quarter", name: "Quarter", diameterMm: 24.26, tone: "silver", reeded: true, mark: "25" };

export function getCoin(id: CoinId): CoinSpec {
  return COINS.find((coin) => coin.id === id) ?? FALLBACK;
}
