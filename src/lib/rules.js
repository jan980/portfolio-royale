export const BASE = "2026-12-31";
export const END = "2027-12-31";
export const LOCK = Date.parse("2027-01-02T13:00:00+01:00");
export const REVEAL = Date.parse("2027-01-02T17:00:00+01:00");
export const PACE = 8000;
export const FIRST_PICK = REVEAL + 10000;
export const FILL_END = Date.parse("2027-01-03T18:00:00+01:00");
export const revealEnd = (draft) => FIRST_PICK + draft.picks.length * PACE;
export function canFill(draft, now) {
  return !!draft && now >= revealEnd(draft) && now < FILL_END;
}
export function indexMark(quotes, date) {
  if (!quotes?.[BASE] || !quotes[date]) return null;
  const value = Math.round((10000000 * quotes[date]) / quotes[BASE]) / 100;
  return { value, returnPct: (value / 100000 - 1) * 100 };
}
// Second Fridays in 2027. All three weeks fall in Berlin summer time.
const DAY = 86400000;
export const WINDOWS = ["2027-04-09", "2027-07-09", "2027-10-08"].map(
  (date) => {
    const lock = Date.parse(date + "T13:00:00+02:00");
    const session = (days) =>
      new Date(lock + days * DAY).toISOString().slice(0, 10);
    return {
      date,
      lock,
      open: lock - 7 * DAY,
      prior: session(-1),
      reminder: session(-6),
      report: session(1),
    };
  },
);
export const activeWindow = (now) =>
  WINDOWS.find((w) => now >= w.open && now < w.lock);
export const symbol = (pick) => pick.replace(/^-/, "");
export const label = (pick) =>
  !pick ? "Cash" : symbol(pick) + (pick.startsWith("-") ? " short" : " long");
export const berlin = (ms) =>
  new Date(ms).toLocaleString("en-GB", {
    timeZone: "Europe/Berlin",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
export function issueDate(now) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const { year, month, day, hour } = Object.fromEntries(
    parts.map((x) => [x.type, x.value]),
  );
  const d = new Date(Date.UTC(+year, month - 1, +day));
  d.setUTCDate(
    d.getUTCDate() -
      ((d.getUTCDay() + 1) % 7) -
      (d.getUTCDay() === 6 && +hour < 8 ? 7 : 0),
  );
  return d.toISOString().slice(0, 10);
}
