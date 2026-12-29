import { START_DATE, getAllTickers } from "../data/portfolios.js";
import { latestEligibleDate, validateHistory } from "./history.js";

export const FINAL_DATE = "2026-12-31";
export const LIVE_END = Date.parse("2026-12-31T21:00:00Z"); // 16:00 New York

export function seasonCutoff(now) {
  const eligible = latestEligibleDate(now);
  return eligible > FINAL_DATE ? FINAL_DATE : eligible;
}

export function validateSeason(history) {
  validateHistory(history, getAllTickers(), START_DATE);
  if (history.endDate > FINAL_DATE) throw new Error("History extends beyond 2026");
  // The 2026 US equity calendar has 251 sessions. A common upstream
  // omission across every symbol must never seal an incomplete archive.
  if (history.endDate === FINAL_DATE && history.dates.length !== 251) {
    throw new Error("Incomplete 2026 calendar");
  }
  return history;
}

export function seasonPhase(history, now = Date.now()) {
  if (history?.endDate === FINAL_DATE) return "final";
  return now >= LIVE_END ? "pending" : "active";
}
