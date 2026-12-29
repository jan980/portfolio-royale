export const BASE = "2026-12-31";
export const END = "2027-12-31";
export const LOCK = Date.parse("2027-01-02T13:00:00+01:00");
export const REVEAL = Date.parse("2027-01-02T17:00:00+01:00");
export const PACE = 8000;
export const WINDOWS = ["04", "07", "10"].map((month) => {
  const date = "2027-" + month + "-01";
  const lock = Date.parse(date + "T13:00:00+02:00");
  return {
    date,
    lock,
    open: lock - 7 * 86400000,
    prior: new Date(lock - 86400000).toISOString().slice(0, 10),
  };
});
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
