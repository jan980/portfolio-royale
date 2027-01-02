import { reshuffleNews } from "../src/lib/reshuffle-news.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  advance,
  fillEmpty,
  required,
  draw,
  validateList,
  score,
  validateChanges,
  resolve,
  acceptMarket,
} from "../server/game.js";
import {
  BASE,
  LOCK,
  REVEAL,
  WINDOWS,
  activeWindow,
  issueDate,
  revealEnd,
  FILL_END,
} from "../src/lib/rules.js";
const choices = "A B C D E F G H I J K L M N O".split(" ");
const catalog = new Set(choices);
const person = (name, list = choices) => ({ name, list, changes: {} });
const keepOrder = (n) => n - 1;
const state = (players) => ({
  players,
  trades: {},
  draft: draw(players, keepOrder),
});
const sample = (dates, moves = {}) => ({
  dates,
  quotes: Object.fromEntries(
    [...choices, "SPY", "QQQ"].map((t) => [
      t,
      Object.fromEntries(dates.map((d, i) => [d, moves[t]?.[i] ?? 100])),
    ]),
  ),
});

test("Berlin deadlines and Saturday issues handle both clock changes", () => {
  assert.equal(new Date(LOCK).toISOString(), "2027-01-03T12:00:00.000Z");
  assert.equal(new Date(REVEAL).toISOString(), "2027-01-03T14:00:00.000Z");
  assert.equal(REVEAL - LOCK, 2 * 3600000);
  assert.deepEqual(
    WINDOWS.map((w) => w.prior),
    ["2027-04-08", "2027-07-08", "2027-10-07"],
  );
  assert.equal(issueDate(Date.parse("2027-01-09T06:59Z")), "2027-01-02");
  assert.equal(issueDate(Date.parse("2027-01-09T07:00Z")), "2027-01-09");
  assert.equal(issueDate(Date.parse("2027-07-10T05:59Z")), "2027-07-03");
  assert.equal(issueDate(Date.parse("2027-07-10T06:00Z")), "2027-07-10");
});
test("validation rejects unknown tickers and opposite sides in the same list", () => {
  validateList(choices, catalog);
  for (const bad of [["Z"], ["A", "-A"], [...choices, "K"], [{}], ["--B"]])
    assert.throws(() => validateList(bad, catalog));
});
test("snake, privacy of unfinished entries, opposite sides and cash on exhaustion", () => {
  const players = [
    person("Jan"),
    person("Filip", ["-A", ...choices.slice(1)]),
    person("Nejc"),
    person("Nil"),
    person("Out", ["A"]),
  ];
  const d = draw(players, keepOrder);
  assert.deepEqual(d.order, ["Jan", "Filip", "Nejc", "Nil"]);
  assert.deepEqual(
    d.picks.slice(0, 8).map((e) => e.name),
    ["Jan", "Filip", "Nejc", "Nil", "Nil", "Nejc", "Filip", "Jan"],
  );
  assert.deepEqual(
    d.picks.slice(0, 3).map((e) => e.pick),
    ["A", "-A", "B"],
  );
  assert.equal(d.picks.filter((e) => !e.pick).length, 4);
  assert.equal(new Set(d.picks.map((e) => e.pick).filter(Boolean)).size, 16);
  const s = { players, trades: {} };
  advance(s, LOCK - 1);
  assert.equal(s.draft, undefined);
  advance(s, LOCK);
  const once = structuredClone(s.draft);
  advance(s, REVEAL);
  assert.deepEqual(s.draft, once);
});
test("returns include first session, short loss cannot rebound after a wipeout", () => {
  const s = state([person("Jan", ["-A", ...choices.slice(1)])]);
  s.market = sample([BASE, "2027-01-04", "2027-01-05", "2027-01-06"], {
    A: [100, 80, 210, 50],
    B: [100, 130, 130, 130],
  });
  const result = score(s);
  assert.deepEqual(
    result.points.map((p) => p.values.Jan.value),
    [100000, 110000, 86000, 86000],
  );
  assert.equal(result.board[0].slots[0].value, 0);
});
test("full-value swaps, no pooling or occupied direction, no reroll after settlement", () => {
  const s = state([person("Jan")]);
  const w = WINDOWS[0];
  s.market = sample([BASE, w.prior], { A: [100, 120] });
  const slots = ["F", "G", "H", "I", "J"];
  const { board } = score(s);
  validateChanges(slots, board, "Jan", catalog);
  assert.throws(() =>
    validateChanges(["A", null, null, null, null], board, "Jan", catalog),
  );
  assert.throws(() =>
    validateChanges(["-B", null, null, null, null], board, "Jan", catalog),
  );
  s.players[0].changes[w.date] = slots;
  advance(s, w.lock);
  assert.equal(s.trades[w.date].length, 5);
  s.market = sample([BASE, w.prior, w.date, "2027-04-12"], {
    A: [100, 120, 130, 10],
    F: [100, 100, 100, 110],
  });
  advance(s, w.lock + 1);
  const result = score(s);
  assert.equal(result.board[0].slots[0].amount, 26000);
  assert.equal(result.board[0].value, 108600);
  assert.equal(result.points[2].values.Jan.value, 106000);
});
test("two competing replacements snake from lowest score, losing slots stay put", () => {
  const s = state([person("Jan"), person("Nejc")]);
  const w = WINDOWS[0];
  s.market = sample([BASE, w.prior], { A: [100, 125] });
  for (const p of s.players) p.changes[w.date] = ["K", "L", null, null, null];
  const changes = resolve(s, w, score(s).board);
  assert.deepEqual(
    changes.map((r) => [r.name, r.pick]),
    [
      ["Nejc", "K"],
      ["Jan", "L"],
    ],
  );
});
test("failed and regressing refreshes do not replace saved prices", () => {
  const s = state([person("Jan")]);
  const good = sample([BASE, "2027-01-04"]);
  acceptMarket(s, good, REVEAL, "2027-01-04");
  const bad = structuredClone(good);
  delete bad.quotes.SPY[BASE];
  assert.throws(() => acceptMarket(s, bad, REVEAL, "2027-01-04"));
  assert.throws(() => acceptMarket(s, sample([BASE]), REVEAL, "2027-01-04"));
  assert.deepEqual(s.market, good);
});
test("an isolated stale ticker does not freeze the league or mix split bases", () => {
  const s = state([person("Jan")]);
  acceptMarket(
    s,
    sample([BASE, "2027-01-04"], { A: [100, 120] }),
    REVEAL,
    "2027-01-04",
  );
  const dates = [BASE, "2027-01-04", "2027-01-05"];
  const partial = sample(dates, { A: [50, 60, 65], B: [100, 100, 110] });
  delete partial.quotes.A[BASE];
  acceptMarket(s, partial, REVEAL, dates.at(-1));
  assert.deepEqual(s.market.delayed, ["A"]);
  assert.equal(score(s).board[0].value, 106000);
  acceptMarket(
    s,
    sample(dates, { A: [50, 60, 65], B: [100, 100, 110] }),
    REVEAL,
    dates.at(-1),
  );
  assert.deepEqual(s.market.delayed, []);
  assert.equal(score(s).board[0].value, 108000);
});

test("empty slots open after the reveal only, with a firm Berlin cutoff", () => {
  const s = state(
    Array.from({ length: 20 }, (_, i) => person("P" + i, choices.slice(0, 10))),
  );
  const end = revealEnd(s.draft);
  assert.equal(new Date(end).toISOString(), "2027-01-03T14:14:40.000Z");
  assert.equal(new Date(FILL_END).toISOString(), "2027-01-03T17:00:00.000Z");
  const draft = structuredClone(s.draft);
  const fill = (name, pick, now = end) =>
    fillEmpty(s, name, pick, catalog, now);
  assert.throws(() => fill("P1", "K", end - 1));
  assert.throws(() => fill("Spectator", "K"));
  assert.throws(() => fill("P1", "Z"));
  assert.throws(() => fill("P1", "A"));
  assert.throws(() => fill("P1", "-B"));
  fill("P1", "K");
  assert.throws(() => fill("P2", "K"));
  fill("P2", "-K");
  fill("P1", "L", FILL_END - 1);
  assert.throws(() => fill("P1", "M", FILL_END));
  assert.deepEqual(s.draft, draft);
  assert.equal(s.fills.length, 3);
  assert.ok(required(s, end).includes("K"));
  assert.equal(score(s).board.filter((p) => p.value === 100000).length, 20);
  assert.equal(
    score(s)
      .board.find((p) => p.name === "P1")
      .slots.filter((t) => !t.pick).length,
    2,
  );
});
test("late picks use the December close, cash remains flat and the index never competes", () => {
  const s = state([
    person("A", choices.slice(0, 10)),
    person("B", choices.slice(0, 10)),
    person("C", choices.slice(0, 10)),
  ]);
  const now = revealEnd(s.draft);
  const names = s.draft.picks.filter((p) => !p.pick).map((p) => p.name);
  const [first, second] = [...new Set(names)];
  fillEmpty(s, first, "K", catalog, now);
  fillEmpty(s, second, "-K", catalog, now);
  const dates = [BASE, "2027-01-04"];
  acceptMarket(
    s,
    sample(dates, { K: [100, 125], SPY: [100, 110] }),
    FILL_END + 86400000,
    dates[1],
  );
  const { board, points } = score(s);
  assert.deepEqual(
    board.map((p) => p.value),
    [105000, 100000, 95000],
  );
  assert.equal(points[0].benchmark.value, 100000);
  assert.equal(points[1].benchmark.value, 110000);
  assert.equal(Object.keys(points[1].values).length, 3);
  assert.equal(board[0].name, first);
  assert.equal(board.at(-1).name, second);
  assert.equal(board.flatMap((p) => p.slots).filter((t) => !t.pick).length, 3);
  const full = state([person("Full")]);
  assert.throws(() => fillEmpty(full, "Full", "O", catalog, now));
});
test("top-ups cannot bypass the 10–15 pick requirement or reserve the index", () => {
  const players = [
    person("A", choices.slice(0, 9)),
    person("B", ["SPY", ...choices.slice(0, 9)]),
  ];
  const s = state(players);
  assert.equal(s.draft.picks[0].pick, "SPY");
  assert.deepEqual(s.draft.order, ["B"]);
  assert.throws(() => fillEmpty(s, "A", "K", catalog, revealEnd(s.draft)));
  assert.throws(() =>
    validateList([...choices, "SPY"], new Set([...choices, "SPY"])),
  );
});

test("every reshuffle opens for one week and has exactly two Saturday editions", () => {
  for (const [i, [opens, reminder, lock, report]] of [
    ["04-02", "04-03", "04-09", "04-10"],
    ["07-02", "07-03", "07-09", "07-10"],
    ["10-01", "10-02", "10-08", "10-09"],
  ].entries()) {
    const berlin = (date, time) =>
      Date.parse("2027-" + date + "T" + time + ":00+02:00");
    const start = berlin(opens, "13:00");
    const end = berlin(lock, "13:00");
    const w = WINDOWS[i];
    assert.equal(w.date, "2027-" + lock);
    assert.equal(activeWindow(start - 1), undefined);
    assert.equal(activeWindow(start), w);
    assert.equal(activeWindow(end - 1), w);
    assert.equal(activeWindow(end), undefined);
    const before = berlin(reminder, "08:00");
    const after = berlin(report, "08:00");
    assert.equal(reshuffleNews(before - 1, {}), null);
    assert.equal(reshuffleNews(before, {}).reminder, true);
    assert.match(reshuffleNews(end - 1, {}).summary, /Friday.*13:00 Berlin/);
    assert.equal(reshuffleNews(end, {}), null);
    assert.equal(reshuffleNews(after - 1, {}), null);
    assert.match(reshuffleNews(after, {}).summary, /Waiting/);
    assert.match(
      reshuffleNews(after, { [w.date]: [] }).summary,
      /Everyone held/,
    );
    assert.equal(reshuffleNews(after + 7 * 86400000, {}), null);
  }
});
test("the report publishes only executed swaps at Friday values, including shorts and later quarters", () => {
  const s = state([person("Jan"), person("Nejc")]);
  const [april, july] = WINDOWS;
  s.players[0].changes[april.date] = ["-K", "L"];
  s.players[1].changes[april.date] = ["-K"];
  s.market = sample([BASE, april.prior]);
  advance(s, april.lock);
  assert.deepEqual(score(s).trades, {});
  s.market = sample(
    [BASE, april.prior, april.date, "2027-04-12", july.prior, july.date],
    {
      B: [100, 100, 130, 140, 110, 110],
      K: [100, 100, 100, 80, 95, 90],
      L: [100, 100, 100, 150, 125, 110],
    },
  );
  s.players[1].changes[july.date] = ["M"];
  advance(s, july.lock);
  const { trades } = score(s);
  const aprilIssue = reshuffleNews(Date.parse("2027-04-12T19:00Z"), trades);
  assert.deepEqual(aprilIssue.lines, [
    "Nejc · B long → K short ($26,000)",
    "Jan · D long → L long ($20,000)",
  ]);
  assert.deepEqual(
    reshuffleNews(Date.parse("2027-07-10T06:00Z"), trades).lines,
    ["Nejc · K short → M long ($28,600)"],
  );
  assert.equal(s.trades[april.date][0].value, undefined);
});
test("a cash slot may be filled and a Friday wipeout cannot create a transfer", () => {
  const w = WINDOWS[0];
  const s = state([person("Jan", ["-A", ...choices.slice(1)])]);
  s.draft.picks[4].pick = null;
  s.players[0].changes[w.date] = ["K", null, null, null, "-L"];
  s.market = sample([BASE, w.prior, w.date], { A: [100, 150, 201] });
  advance(s, w.lock);
  const { trades } = score(s);
  assert.deepEqual(
    reshuffleNews(Date.parse("2027-04-10T06:00Z"), trades).lines,
    ["Jan · Cash → L short ($20,000)"],
  );
});

test("a later corrected quote cannot revive a short whose direction another player claimed", () => {
  const w = WINDOWS[0];
  const s = state([
    person("One", ["-A", ...choices.slice(1)]),
    person("Two", choices.slice(1)),
  ]);
  acceptMarket(
    s,
    sample([BASE, w.prior], { A: [100, 200] }),
    w.lock - 1,
    w.prior,
  );
  const changes = ["-A", null, null, null, null];
  validateChanges(changes, score(s).board, "Two", catalog);
  s.players[1].changes[w.date] = changes;
  for (const peak of [200, 199, 150]) {
    acceptMarket(
      s,
      sample([BASE, w.prior, w.date], { A: [100, peak, 180] }),
      w.lock + 40000000,
      w.date,
    );
    const { board } = score(s);
    assert.deepEqual(
      board
        .filter((p) => p.slots.some((v) => v.pick === "-A"))
        .map((p) => p.name),
      ["Two"],
    );
    assert.equal(board.find((p) => p.name === "One").slots[0].value, 0);
  }
});
test("a closed short needs no subsequent quotes and cannot fund a future swap", () => {
  const w = WINDOWS[0];
  const s = state([person("One", ["-A", ...choices.slice(1)])]);
  const market = sample([BASE, "2027-01-04", w.prior, w.date], {
    A: [100, 210],
  });
  delete market.quotes.A[w.prior];
  delete market.quotes.A[w.date];
  s.players[0].changes[w.date] = ["K"];
  acceptMarket(s, market, w.lock + 40000000, w.date);
  assert.deepEqual(s.market.delayed, []);
  assert.deepEqual(s.trades[w.date], []);
  assert.ok(!required(s, w.lock).includes("K"));
});
test("settlement checks existing holdings, queued opposites, released slots and corrupted transfer records", () => {
  const w = WINDOWS[0];
  const s = state([person("One"), person("Two")]);
  s.market = sample([BASE, w.prior, w.date]);
  s.players[0].changes[w.date] = ["K", "-K", "B", "-D"];
  s.players[1].changes[w.date] = ["L", "A"];
  advance(s, w.lock);
  assert.deepEqual(
    s.trades[w.date].map((t) => t.pick),
    ["L", "K"],
  );
  s.trades[w.date].push({ name: "One", index: 1, pick: "L" });
  assert.throws(() => score(s), /Conflicting positions/);
  s.trades[w.date].pop();
  s.trades[w.date].push({ name: "One", index: 1, pick: "B" });
  assert.throws(() => score(s), /Conflicting transfer/);
});

test("200 seeded seasons with overlapping lists, cash claims and competing requests in all three windows", () => {
  let seed = 2027;
  const rand = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((n * seed) / 4294967296);
  };
  const code = (n) =>
    String.fromCharCode(65 + Math.floor(n / 26), 65 + (n % 26));
  const available = new Set(Array.from({ length: 220 }, (_, i) => code(i)));
  function verify(s) {
    const { board } = score(s);
    const held = new Set();
    assert.equal(board.length, s.players.length);
    for (const p of board) {
      assert.equal(p.slots.length, 5);
      const own = new Set();
      for (const slot of p.slots) {
        assert.ok(Number.isFinite(slot.value) && slot.value >= 0);
        if (!slot.pick) continue;
        const ticker = slot.pick.replace(/^-/, "");
        assert.ok(!own.has(ticker) && !held.has(slot.pick));
        own.add(ticker);
        held.add(slot.pick);
      }
    }
    return board;
  }
  for (let run = 0; run < 200; run++) {
    const players = Array.from({ length: 10 + rand(11) }, (_, i) => {
      const pool = Array.from({ length: 25 }, (_, j) => code(j));
      return person(
        String(i),
        Array.from(
          { length: 10 + rand(6) },
          () => (rand(3) ? "" : "-") + pool.splice(rand(pool.length), 1)[0],
        ),
      );
    });
    const s = { players, draft: draw(players, rand), trades: {} };
    const frozen = structuredClone(s.draft);
    let spare = 25;
    for (const event of s.draft.picks)
      if (!event.pick && rand(2))
        fillEmpty(s, event.name, code(spare++), available, FILL_END - 1);
    const dates = [BASE];
    const quotes = Object.fromEntries(
      [...available, "SPY", "QQQ"].map((t) => [t, { [BASE]: 100 }]),
    );
    s.market = { dates, quotes };
    for (const [i, w] of WINDOWS.entries()) {
      const board = verify(s);
      for (const p of players) {
        const changes = board
          .find((row) => row.name === p.name)
          .slots.map((v, j) =>
            v.value && rand(4)
              ? (rand(2) ? "-" : "") + code(120 + i * 30 + j * 6 + rand(6))
              : null,
          );
        validateChanges(changes, board, p.name, available);
        p.changes[w.date] = changes;
      }
      dates.push(w.prior, w.date);
      for (const prices of Object.values(quotes)) {
        prices[w.prior] = 70 + rand(150);
        prices[w.date] = 70 + rand(150);
      }
      advance(s, w.lock);
      verify(s);
      const saved = structuredClone(s.trades);
      advance(s, w.lock + 50000000);
      assert.deepEqual(s.trades, saved);
      assert.deepEqual(s.draft, frozen);
    }
  }
});

test("five consecutive missed closes turn a long or short into cash once, even after a backfill", () => {
  const s = state([person("Player", ["A", "-B", ...choices.slice(2)])]);
  const dates = [
    BASE,
    "2027-01-04",
    "2027-01-05",
    "2027-01-06",
    "2027-01-07",
    "2027-01-08",
    "2027-01-11",
  ];
  const update = (dates) => {
    const m = sample(dates, { A: [100, 125], B: [100, 110] });
    for (const d of dates.slice(2))
      for (const t of ["A", "B"]) delete m.quotes[t][d];
    acceptMarket(s, m, Date.parse(dates.at(-1)), dates.at(-1));
  };
  for (let i = 0; i < 6; i++) update(dates.slice(0, -1));
  assert.deepEqual(s.market.delayed, ["A", "B"]);
  assert.equal(score(s).board[0].slots[0].pick, "A");
  update(dates);
  assert.deepEqual(s.market.delayed, []);
  for (let i = 0; i < 2; i++) {
    const [a, b] = score(s).board[0].slots;
    assert.equal(a.pick, null);
    assert.equal(a.value, 25000);
    assert.equal(b.value, 18000);
    assert.equal(b.cashExit.pick, "-B");
    acceptMarket(
      s,
      sample(dates, { A: [100, 125], B: [100, 215] }),
      Date.parse(dates.at(-1)),
      dates.at(-1),
    );
  }
  validateChanges(
    ["K", null, null, null, null],
    score(s).board,
    "Player",
    catalog,
  );
});

test("a replacement without an entry close gets exactly its old slot value in cash", () => {
  const w = WINDOWS[0],
    s = state([person("Player")]);
  s.players[0].changes[w.date] = ["K"];
  const dates = [
    BASE,
    w.prior,
    w.date,
    "2027-04-12",
    "2027-04-13",
    "2027-04-14",
    "2027-04-15",
  ];
  const market = sample(dates, { A: [100, 110, 130] });
  delete market.quotes.K[w.date];
  acceptMarket(s, market, Date.parse(dates.at(-1)), dates.at(-1));
  const slot = score(s).board[0].slots[0];
  assert.equal(slot.pick, null);
  assert.equal(slot.cashExit.missingEntry, true);
  assert.equal(slot.value, 26000);
  assert.deepEqual(s.market.delayed, []);
});
test("a broad provider outage leaves values provisional and an isolated last-day gap has a grace period", () => {
  const s = state([person("Player")]);
  const dates = [
    BASE,
    ...WINDOWS.flatMap((w) => [w.prior, w.date]),
    "2027-12-27",
    "2027-12-28",
    "2027-12-29",
    "2027-12-30",
    "2027-12-31",
  ];
  const partial = sample(dates);
  for (const ticker of ["A", "B", "C"]) delete partial.quotes[ticker];
  acceptMarket(s, partial, Date.parse("2028-01-05"), dates.at(-1));
  assert.equal(s.market.delayed.length, 3);
  assert.equal(Object.keys(s.cashExits).length, 0);
  const market = sample(dates);
  delete market.quotes.A["2027-12-31"];
  acceptMarket(s, market, Date.parse("2028-01-05"), dates.at(-1));
  assert.deepEqual(s.market.delayed, ["A"]);
  acceptMarket(s, market, Date.parse("2028-01-06"), dates.at(-1));
  assert.deepEqual(s.market.delayed, []);
  assert.equal(score(s).board[0].slots[0].cashExit.value, 20000);
});
