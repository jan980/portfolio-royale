import { randomInt } from "node:crypto";
import {
  BASE,
  END,
  LOCK,
  WINDOWS,
  symbol,
  canFill,
  indexMark,
} from "../src/lib/rules.js";

export class RuleError extends Error {}
export function check(ok, msg) {
  if (!ok) throw new RuleError(msg);
}

export function draw(players, rand = randomInt, retired = []) {
  const excluded = new Set(retired);
  const order = players.filter((p) => p.list.length >= 10).map((p) => p.name);
  for (let i = order.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const picks = [],
    taken = new Set();
  for (let round = 1; round <= 5; round++) {
    for (const name of round % 2 ? order : [...order].reverse()) {
      const list = players.find((p) => p.name === name).list;
      const pick =
        list.find((p) => !taken.has(p) && !excluded.has(symbol(p))) || null;
      if (pick) taken.add(pick);
      picks.push({ name, round, pick });
    }
  }
  const draft = { order, picks };
  startingPicks({ draft });
  return draft;
}

// Keep the draw immutable. Only the starting holdings include later claims.
function startingPicks(state) {
  if (!state.draft) return [];
  const { order } = state.draft;
  const picks = state.draft.picks.map((event) => {
    if (event.pick) return event;
    return (
      state.fills?.find(
        (f) => f.name === event.name && f.round === event.round,
      ) ?? event
    );
  });
  const held = new Set();
  check(
    new Set(order).size === order.length && picks.length === order.length * 5,
    "Invalid draft size.",
  );
  for (const name of order) {
    const slots = picks.filter((e) => e.name === name);
    check(
      slots.length === 5 && slots.every((e, i) => e.round === i + 1),
      "Invalid draft slots.",
    );
    checkHoldings(slots, held);
  }
  return picks;
}

function checkHoldings(slots, held) {
  const own = new Set();
  for (const { pick } of slots) {
    if (pick === null) continue;
    check(
      !held.has(pick) && !own.has(symbol(pick)),
      "Conflicting positions. Settlement stopped.",
    );
    held.add(pick);
    own.add(symbol(pick));
  }
}

export function fillEmpty(state, name, pick, catalog, now) {
  check(
    canFill(state.draft, now),
    "Empty slots can only be filled after the reveal and before January 3 at 18:00 Berlin.",
  );
  validateList([pick], catalog);
  const picks = startingPicks(state);
  const slot = picks.find((event) => event.name === name && !event.pick);
  check(slot, "You have no empty draft slots.");
  check(
    !picks.some((p) => p.pick === pick),
    "Someone already took that direction. Choose another pick.",
  );
  check(
    !picks.some(
      (p) => p.name === name && p.pick && symbol(p.pick) === symbol(pick),
    ),
    "You already hold this ticker.",
  );
  state.fills ??= [];
  state.fills.push({ name, round: slot.round, pick, at: now });
}

export function validateList(list, catalog) {
  check(Array.isArray(list) && list.length <= 15, "Rank up to 15 picks.");
  check(
    list.every(
      (p) =>
        typeof p === "string" &&
        /^-?[A-Z]{1,6}(?:-[A-Z])?$/.test(p) &&
        catalog.has(symbol(p)),
    ),
    "Choose a stock or ETF from the list.",
  );
  check(
    new Set(list.map(symbol)).size === list.length,
    "Choose each ticker only once.",
  );
}
export function validateChanges(changes, board, name, catalog) {
  check(
    Array.isArray(changes) && changes.length === 5,
    "Use one replacement per slot.",
  );
  const own = board.find((p) => p.name === name);
  check(own, "You didn't enter this draft.");
  validateList(
    changes.filter((p) => p !== null),
    catalog,
  );
  const occupied = new Set(
    board.flatMap((p) => p.slots.map((s) => s.pick)).filter(Boolean),
  );
  changes.forEach((p, i) => {
    if (p === null) return;
    check(!occupied.has(p), "That direction is already held.");
    check(
      !own.slots.some(
        (slot, j) => i !== j && slot.pick && symbol(slot.pick) === symbol(p),
      ),
      "That ticker is in another slot.",
    );
    check(own.slots[i].value > 0, "A wiped-out position cannot be replaced.");
  });
  const next = own.slots.map((s, i) => changes[i] || s.pick).filter(Boolean);
  check(
    new Set(next.map(symbol)).size === next.length,
    "You can't hold the same ticker twice.",
  );
}

function cents(value) {
  return Math.round(value * 100) / 100;
}
const total = (p) => cents(p.slots.reduce((a, s) => a + s.value, 0));
const slot = (pick, amount, entry, date) => ({
  pick,
  amount,
  entry,
  date,
  value: amount,
  price: entry,
});

// Recompute on a single split-adjusted basis. Trades persist as slot changes,
// so neither a split nor a new closing price can ever rerun a claim contest.
const missingLimit = 5;
const exitKey = (name, i, s) => JSON.stringify([name, i, s.date, s.pick]);
function cashOut(slot, exit) {
  slot.cashExit = exit;
  slot.value = exit.value;
  slot.pick = null;
}

export function score(state, { closures, delayed, exits, now } = {}) {
  const { order } = state.draft;
  const picks = startingPicks(state);
  const { quotes = {}, dates = [] } = state.market || {};
  const price = (p, d) => (p ? quotes[symbol(p)]?.[d] : null);
  const players = order.map((name) => ({
    name,
    slots: picks
      .filter((e) => e.name === name)
      .map(({ pick }) => slot(pick, 20000, price(pick, BASE), BASE)),
  }));
  const points = [];
  const trades = {};
  for (const date of dates.length ? dates : [BASE]) {
    for (const player of players) {
      for (const [i, s] of player.slots.entries()) {
        const close = price(s.pick, date);
        if (!s.pick || s.value === 0) continue;
        // A confirmed cash conversion must survive backfilled quotes and splits.
        const exit = state.cashExits?.[exitKey(player.name, i, s)];
        if (exit && exit.date === date) {
          cashOut(s, exit);
          continue;
        }
        const key = s.pick.startsWith("-")
          ? JSON.stringify([player.name, i, s.date, s.pick])
          : null;
        // A released short can be claimed by another player. A later price
        // correction must never restore the former owner's position.
        if (key && state.closures?.[key] === date) {
          s.value = 0;
          s.closed = date;
          s.pick = null;
          continue;
        }
        if (!s.entry || !close) continue;
        s.price = close;
        const ratio = close / s.entry;
        s.value = Math.max(
          0,
          s.amount * (s.pick.startsWith("-") ? 2 - ratio : ratio),
        );
        if (s.value === 0 && exit) {
          // A correction must not turn a settled cash exit into an earlier short wipeout.
          s.value = exit.value;
          continue;
        }
        if (s.value === 0) {
          if (closures && key) closures[key] = date;
          s.closed = date;
          s.pick = null;
        }
      }
    }
    // Only publish trades once the execution day is in the price history.
    // Use that close, not the priority-day quote or a later portfolio value.
    if (state.trades?.[date]) {
      trades[date] = [];
      const replaced = new Set();
      const occupied = new Set(
        players.flatMap((p) => p.slots.map((s) => s.pick)),
      );
      for (const trade of state.trades[date]) {
        const slots = players.find((p) => p.name === trade.name).slots;
        const old = slots[trade.index];
        const id = JSON.stringify([trade.name, trade.index]);
        check(
          !replaced.has(id) && !occupied.has(trade.pick),
          "Conflicting transfer. Settlement stopped.",
        );
        replaced.add(id);
        if (old.value <= 0) continue;

        trades[date].push({
          ...trade,
          from: old.pick,
          value: cents(old.value),
        });
        slots[trade.index] = slot(
          trade.pick,
          old.value,
          price(trade.pick, date),
          date,
        );
      }
      const held = new Set();
      for (const player of players) checkHoldings(player.slots, held);
    }
    if (delayed && date === dates.at(-1)) {
      // Only current positions can still be waiting for a price. Count
      // exchange sessions, never scheduler attempts, holidays or weekends.
      const missing = [];
      const live = new Set();
      for (const player of players)
        for (const [i, s] of player.slots.entries()) {
          if (!s.pick) continue;
          live.add(symbol(s.pick));
          if (!s.entry || !price(s.pick, date)) missing.push({ player, i, s });
        }
      const affected = new Set(missing.map(({ s }) => symbol(s.pick)));
      const outage = affected.size >= 3 && affected.size * 2 > live.size;
      for (const { player, i, s } of missing) {
        const last = dates.slice(-missingLimit);
        const expired =
          last.length === missingLimit &&
          last[0] >= s.date &&
          (!s.entry || last.every((d) => !price(s.pick, d)));
        const finalGrace =
          date === END && now >= Date.parse("2028-01-06T00:00:00Z");
        if (!exits || outage || (!expired && !finalGrace)) {
          delayed.add(symbol(s.pick));
          continue;
        }
        const exit = {
          date,
          pick: s.pick,
          value: cents(s.value),
          missingEntry: !s.entry,
        };
        exits[exitKey(player.name, i, s)] = exit;
        cashOut(s, exit);
      }
    }
    points.push({
      date,
      benchmark: indexMark(quotes.SPY, date),
      values: Object.fromEntries(
        players.map((p) => {
          const value = total(p);
          return [p.name, { value, returnPct: (value / 100000 - 1) * 100 }];
        }),
      ),
    });
  }
  const board = players
    .map((p) => ({ ...p, value: total(p) }))
    .sort((a, b) => b.value - a.value);
  return { board, points, trades };
}

// Worst to first, one request per player per pass. Ties use reverse draft order.
// Requests are ranked by slot number. A missed swap leaves its old holding intact.
export function resolve(state, w, board) {
  const results = [],
    taken = new Set(board.flatMap((p) => p.slots.map((s) => s.pick)));
  const queues = board
    .slice()
    .reverse()
    .map((p) => ({
      name: p.name,
      slots: p.slots,
      reserved: new Set(),
      requests: (
        state.players.find((u) => u.name === p.name).changes[w.date] || []
      )
        .map((pick, index) => ({ index, pick }))
        .filter((x) => x.pick),
    }));
  for (let pass = 0; pass < 5; pass++) {
    for (const { name, requests, slots, reserved } of pass % 2
      ? [...queues].reverse()
      : queues) {
      const request = requests[pass];
      if (
        !request ||
        taken.has(request.pick) ||
        state.retired?.includes(symbol(request.pick)) ||
        !slots[request.index]?.value ||
        reserved.has(symbol(request.pick)) ||
        slots.some(
          (s, i) =>
            i !== request.index &&
            s.pick &&
            symbol(s.pick) === symbol(request.pick),
        )
      )
        continue;
      results.push({ name, ...request });
      taken.add(request.pick);
      reserved.add(symbol(request.pick));
    }
  }
  return results;
}

export function advance(state, now) {
  if (now < LOCK) return;
  state.draft ??= draw(state.players, randomInt, state.retired);
  for (const w of WINDOWS) {
    if (
      now < w.lock ||
      state.trades[w.date] ||
      !state.market?.dates.includes(w.prior)
    )
      continue;
    const before = {
      ...state,
      market: {
        ...state.market,
        dates: state.market.dates.filter((d) => d < w.date),
      },
    };
    state.trades[w.date] = resolve(state, w, score(before).board);
  }
}
export function required(state, now) {
  const symbols = new Set(["SPY", "QQQ"]);
  for (const event of startingPicks(state))
    if (event.pick) symbols.add(symbol(event.pick));
  for (const w of WINDOWS) {
    if (now < w.lock) continue;
    const settled = state.trades[w.date];
    const picks = settled
      ? settled.map((t) => t.pick)
      : state.players.flatMap((p) => p.changes[w.date] || []);
    for (const pick of picks) if (pick) symbols.add(symbol(pick));
  }
  return [...symbols];
}
export function acceptMarket(state, market, now, cutoff) {
  const { quotes, dates } = market;
  check(
    dates?.[0] === BASE &&
      dates.at(-1) <= END &&
      dates.at(-1) <= cutoff &&
      dates.every((d, i) => !i || d > dates[i - 1]),
    "Invalid session dates",
  );
  check(
    (state.market?.dates || []).every((d) => dates.includes(d)),
    "Incomplete refresh",
  );
  const good = (v) => Number.isFinite(v) && v > 0;
  check(
    dates.every((d) => good(quotes.SPY?.[d]) && good(quotes.QQQ?.[d])),
    "Missing benchmark prices",
  );
  // Never splice two price bases. If a provider loses a previously saved
  // observation, retain the entire verified series for that security.
  for (const ticker of required(state, now)) {
    const saved = state.market?.quotes[ticker];
    if (saved && Object.keys(saved).some((d) => !good(quotes[ticker]?.[d]))) {
      quotes[ticker] = saved;
    }
  }
  for (const w of WINDOWS)
    if (dates.at(-1) >= w.date)
      check(
        dates.includes(w.prior) && dates.includes(w.date),
        "Missing reshuffle date",
      );
  state.market = market;
  advance(state, now);
  // Only dates actually held matter. A former holding or an unsuccessful
  // claim should never block later scores, even if it is delisted.
  const delayed = new Set();
  const closures = { ...state.closures };
  const exits = { ...state.cashExits };
  score(state, { closures, delayed, exits, now });
  state.cashExits = exits;
  state.closures = closures;
  state.market.delayed = [...delayed];
}
