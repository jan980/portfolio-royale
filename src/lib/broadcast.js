import {
  INTRO,
  LOT,
  COUNTDOWN,
  PACE,
  BREAK,
  PRIZE,
  OUTRO,
  AWARDS,
  symbol,
} from "./rules.js";

// Live, replay, and the isolated demo all seek through the same timeline.
export function timeline({ order, picks }) {
  const n = order.length,
    scenes = [];
  let time = 0,
    count = 0;
  function add(kind, length, fields = {}) {
    scenes.push({ kind, start: time, length, count, ...fields });
    time += length;
  }
  add("intro", INTRO);
  for (let i = n - 1; i >= 0; i--) add("lot", LOT, { seat: i });
  add("countdown", COUNTDOWN);
  for (const [index, event] of picks.entries()) {
    if (index && index % n === 0)
      add("round", BREAK, { round: event.round - 1 });
    add("pick", PACE, { index, round: event.round });
    count++;
  }
  AWARDS.forEach((title, i) => add("award", PRIZE, { title, award: i }));
  add("final", OUTRO);
  return { scenes, duration: time };
}

export function frame(show, elapsed) {
  const scene =
    show.scenes.find((s) => elapsed < s.start + s.length) || show.scenes.at(-1);
  const ms = Math.max(0, Math.min(scene.length, elapsed - scene.start));
  const pick = scene.kind === "pick";
  const phase = pick
    ? ms < 2000
      ? "clock"
      : ms < 3000
        ? "in"
        : ms < 6000
          ? "reveal"
          : "board"
    : scene.kind;
  return {
    ...scene,
    phase,
    ms,
    shown: scene.count + Number(pick && ms >= 3000),
    placed: scene.count + Number(pick && ms >= 6000),
    seconds: Math.ceil((scene.length - ms) / 1000),
  };
}

export function insights({ picks, order }, demand = {}, heartbreak = {}) {
  const held = new Map();
  const cards = picks.map(({ name, pick, round }, index) => {
    if (!pick)
      return {
        headline: "List exhausted",
        line: "$20,000 in cash. Pick again after the show.",
      };
    const ticker = symbol(pick),
      side = pick === ticker ? "Long" : "Short";
    const rival = held.get(ticker);
    held.set(ticker, name);
    const fans = demand[pick] || 0;
    if (rival)
      return {
        ticker,
        side,
        rival,
        headline: "A rivalry is born",
        line:
          rival +
          " went " +
          (side === "Long" ? "short" : "long") +
          ". One of you will regret this.",
      };
    if (ticker === "KO")
      return {
        ticker,
        side,
        headline: "The Buffett pick",
        line: "A little fizz for the portfolio.",
      };
    if (fans > 1 && fans === Math.max(...Object.values(demand)))
      return {
        ticker,
        side,
        headline: "Most wanted",
        line: fans + " of " + order.length + " players wanted this side.",
      };
    if (heartbreak[pick])
      return {
        ticker,
        side,
        headline: "Heartbreak",
        line:
          heartbreak[pick] === 1
            ? "Somebody just lost their first choice."
            : heartbreak[pick] + " players just lost their first choice.",
      };
    if (fans > 1)
      return {
        ticker,
        side,
        headline: round > 2 ? "The steal" : "Hot property",
        line: fans + " of " + order.length + " players wanted this side.",
      };
    if (index === 0)
      return {
        ticker,
        side,
        headline: "First overall",
        line: "First choice of the entire market.",
      };
    if (round === 5 && index % 3 === 0)
      return {
        ticker,
        side,
        headline: "Last call",
        line: "The final round. No more turns to spare.",
      };
    return {
      ticker,
      side,
      headline: fans === 1 ? "The contrarian" : "Locked in",
      line:
        fans === 1
          ? "This side appeared on just one list."
          : "$20,000 in the opening portfolio.",
    };
  });
  const rounds = Array.from({ length: 5 }, (_, i) => {
    const start = i * order.length;
    const rows = cards.slice(start, start + order.length);
    const top = picks
      .slice(start, start + order.length)
      .filter((e) => e.pick)
      .sort((a, b) => demand[b.pick] - demand[a.pick])[0]?.pick;
    return {
      long: rows.filter((c) => c.side === "Long").length,
      short: rows.filter((c) => c.side === "Short").length,
      rivals: rows.filter((c) => c.rival).length,
      most:
        demand[top] > 1 ? symbol(top) + " · " + demand[top] + " lists" : null,
    };
  });
  return { cards, rounds };
}

export function rivalries(board) {
  const held = new Map(),
    pairs = [];
  for (const { name, slots } of board) {
    for (const { pick, entry, price, amount, value } of slots) {
      if (!pick) continue;
      const ticker = symbol(pick);
      const side = {
        name,
        change: entry && price && amount ? 100 * (value / amount - 1) : null,
      };
      const other = held.get(ticker);
      if (other) {
        const [long, short] = pick === ticker ? [side, other] : [other, side];
        pairs.push({
          ticker,
          long,
          short,
          spread:
            long.change === null || short.change === null
              ? null
              : Math.abs(long.change - short.change),
        });
      }
      held.set(ticker, side);
    }
  }
  return pairs.sort((a, b) => (b.spread ?? -1) - (a.spread ?? -1));
}
