import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { FINAL_DATE, LIVE_END, seasonCutoff, seasonPhase, validateSeason } from "../src/lib/season2026.js";

test("live scoring closes two hours before the final snapshot is eligible", () => {
  assert.equal(seasonPhase(null, LIVE_END - 1), "active");
  assert.equal(seasonPhase({ endDate: "2026-12-30" }, LIVE_END), "pending");
  assert.equal(seasonCutoff(new Date("2026-12-31T22:59Z")), "2026-12-30");
  assert.equal(seasonCutoff(new Date("2026-12-31T23:00Z")), FINAL_DATE);
  assert.equal(seasonCutoff(new Date("2027-01-05T00:00Z")), FINAL_DATE);
});

test("only complete 2026 data can become final, even when all symbols omit a day", async () => {
  const snapshot = JSON.parse(await readFile(new URL("../public/data/market-history.json", import.meta.url), "utf8"));
  function append(date) {
    snapshot.dates.push(date);
    snapshot.endDate = date;
    for (const instrument of Object.values(snapshot.instruments)) instrument.prices.push([date, instrument.prices.at(-1)[1]]);
  }
  for (const date of ["2026-12-29", "2026-12-30", FINAL_DATE]) {
    if (date > snapshot.endDate) append(date);
  }
  assert.equal(seasonPhase(validateSeason(snapshot)), "final");
  const missing = structuredClone(snapshot);
  missing.dates.splice(-2, 1);
  for (const instrument of Object.values(missing.instruments)) instrument.prices.splice(-2, 1);
  assert.throws(() => validateSeason(missing), /Incomplete 2026 calendar/);
  append("2027-01-04");
  assert.throws(() => validateSeason(snapshot), /beyond 2026/);
});
