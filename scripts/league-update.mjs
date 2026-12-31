import { XMLParser } from "fast-xml-parser";
import YahooFinance from "yahoo-finance2";
import { BASE, END, issueDate } from "../src/lib/rules.js";
import { marketDate, latestEligibleDate } from "../src/lib/history.js";
import { readFile } from "node:fs/promises";

const now = Date.now();
const cutoff = [END, latestEligibleDate(new Date(now))].sort()[0];
const smoke = process.argv.includes("--dry-run");
async function post(action, data = {}) {
  const r = await fetch("https://portfolio-royale.vercel.app/api/league", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + process.env.MARKET_KEY,
    },
    body: JSON.stringify({ action, ...data }),
    signal: AbortSignal.timeout(35000),
  });
  if (!r.ok)
    throw Error(
      "League sync failed (" + r.status + "). Previous data preserved.",
    );
  return r.json();
}
async function download(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error("Unavailable feed");
  return r.text();
}
async function directory() {
  const text = process.env.SYMBOL_FILE
    ? await readFile(process.env.SYMBOL_FILE, "utf8")
    : await download(
        "https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqtraded.txt",
      );
  const items = [];
  for (const line of text.split(/\r?\n/)) {
    const [traded, symbol, name, exchange, , etf, , test, status] =
      line.split("|");
    if (
      traded !== "Y" ||
      test !== "N" ||
      !["N", "Q", "P", "Z", "A"].includes(exchange) ||
      !["N", ""].includes(status) ||
      !/^[A-Z]{1,6}(?:\.[A-Z])?$/.test(symbol)
    )
      continue;
    if (
      etf !== "Y" &&
      /\b(warrants?|rights?|notes?|preferred|debentures?|bonds?|units?|depositary shares representing|senior secured)\b/i.test(
        name,
      )
    )
      continue;
    items.push([
      symbol.replace(".", "-"),
      name.trim().replace(/( -)? Common Stock$/i, ""),
      etf === "Y" ? "ETF" : "Stock",
    ]);
  }
  if (
    items.length < 3000 ||
    !["SPY", "QQQ", "NVDA", "TSM", "AMZN", "BRK-B"].every((t) =>
      items.some((i) => i[0] === t),
    )
  )
    throw Error("Rejecting incomplete symbol list");
  return items;
}
async function news() {
  try {
    const xml = await download(
      "https://feeds.content.dowjones.io/public/rss/mw_topstories",
    );
    const items = new XMLParser({ processEntities: false }).parse(xml).rss
      .channel.item;
    return items
      .filter(
        (i) =>
          /^https:\/\/www\.marketwatch\.com\//.test(i.link) &&
          Date.parse(i.pubDate) <= now &&
          Date.parse(i.pubDate) > now - 6 * 86400000,
      )
      .slice(0, 3)
      .map((i) => ({
        title: String(i.title)
          .replace(/&#x([\da-f]+);/gi, (_, hex) =>
            String.fromCodePoint(parseInt(hex, 16)),
          )
          .replaceAll("&amp;", "&")
          .slice(0, 220),
        href: i.link,
      }));
  } catch {
    return [];
  }
}
async function prices(tickers, first, last) {
  const yahoo = new YahooFinance({ suppressNotices: ["yahooSurvey"] });
  const quotes = {};
  const period2 = new Date(Date.parse(last) + 86400000);
  for (const ticker of tickers) {
    for (let n = 0; n < 3; n++) {
      try {
        const data = await yahoo.chart(ticker, {
          period1: first,
          period2,
          interval: "1d",
        });
        if (data.meta.currency !== "USD" || data.meta.symbol !== ticker)
          throw Error();
        const pairs = data.quotes
          .map((q) => [marketDate(q.date), q.close])
          .filter(
            ([d, v]) => d >= first && d <= last && Number.isFinite(v) && v > 0,
          );
        if (!pairs.length) throw Error();
        quotes[ticker] = Object.fromEntries(pairs);
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 1500 * (n + 1)));
      }
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  if (!quotes.SPY || !quotes.QQQ)
    throw Error("Unavailable benchmark. Keeping existing snapshot.");
  const dates = Object.keys(quotes.SPY).sort();
  if (Object.keys(quotes).length !== tickers.length)
    console.warn("Some quotes were unavailable. Retrying on the next sync.");
  return { quotes, dates };
}
if (smoke) {
  const items = await directory();
  const links = await news();
  const market = await prices(["SPY", "QQQ", "AMZN"], "2026-12-21", cutoff);
  console.log(
    items.length,
    "instruments,",
    links.length,
    "recent articles,",
    market.dates.length,
    "sessions.",
  );
} else {
  const job = await post("job");
  // Do not let a directory outage block a market refresh.
  try {
    const items = await directory();
    await post("catalog", { items });
    console.log("Directory ready:", items.length);
  } catch (e) {
    if (!job.catalog) throw e;
    console.error(
      "Directory refresh failed. Retaining last verified directory.",
    );
    process.exitCode = 1;
  }
  if (job.ready && (job.through !== END || job.delayed)) {
    const market = await prices(job.tickers, BASE, cutoff);
    const date = issueDate(now + 8 * 3600000);
    const links =
      date > "2027-01-02" && date > cutoff && Date.parse(date) - now < 86400000
        ? await news()
        : [];
    const issue = links.length ? { date, links } : undefined;
    const saved = await post("market", { market, issue });
    console.log(
      "Updated through",
      saved.through,
      "pending series:",
      saved.delayed,
    );
    // A dated health receipt keeps scheduled workflows active without publishing picks.
    await import("node:fs/promises").then((fs) =>
      fs.writeFile("market-status.txt", saved.through.slice(0, 7) + "\n"),
    );
  }
}
