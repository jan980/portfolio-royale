import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canFill, REVEAL, revealEnd, AWARDS } from "../src/lib/rules.js";
import { frame, timeline, insights, rivalries } from "../src/lib/broadcast.js";
import { cueFor, samples } from "../src/lib/cues.js";
import { draw } from "../server/game.js";
import { highlights } from "../server/highlights.js";

const demo = JSON.parse(
  readFileSync(new URL("../src/demo.json", import.meta.url)),
);
test("every broadcast hands off to the server claim window at the same instant", () => {
  for (let n = 1; n <= 20; n++) {
    const draft = draw(
      Array.from({ length: n }, (_, i) => ({
        name: "Team " + i,
        list: "A B C D E F G H I J".split(" "),
      })),
    );
    const show = timeline(draft);
    assert.equal(show.duration, revealEnd(draft) - REVEAL);
    assert.equal(canFill(draft, REVEAL + show.duration - 1), false);
    assert.equal(canFill(draft, REVEAL + show.duration), true);
    assert.deepEqual(
      show.scenes.filter((s) => s.kind === "lot").map((s) => s.seat),
      Array.from({ length: n }, (_, i) => n - 1 - i),
    );
    assert.equal(show.scenes.filter((s) => s.kind === "round").length, 4);
    assert.equal(
      show.scenes.filter((s) => s.kind === "award").length,
      AWARDS.length,
    );
    assert.equal(frame(show, show.duration).placed, n * 5);
  }
});
test("all 100 turns have a sealed clock, announcement, reveal and placement in snake order", () => {
  const { draft } = demo;
  const show = timeline(draft);
  assert.equal(show.duration, 880000);
  const turns = show.scenes.filter((s) => s.kind === "pick");
  assert.equal(turns.length, 100);
  for (const { start, index } of turns) {
    for (const [delta, phase] of [
      [0, "clock"],
      [1999, "clock"],
      [2000, "in"],
      [2999, "in"],
      [3000, "reveal"],
      [5999, "reveal"],
      [6000, "board"],
      [7999, "board"],
    ]) {
      const f = frame(show, start + delta);
      assert.equal(f.index, index);
      assert.equal(f.phase, phase);
      assert.equal(f.shown, index + Number(delta >= 3000));
      assert.equal(f.placed, index + Number(delta >= 6000));
    }
    assert.equal(
      draft.picks[index].name,
      draft.order[index % 40 < 20 ? index % 20 : 19 - (index % 20)],
    );
  }
  assert.equal(draft.picks.filter((e) => !e.pick).length, 2);
  assert.equal(
    new Set(draft.picks.map((e) => e.pick).filter(Boolean)).size,
    98,
  );
  assert.deepEqual(Object.keys(demo).sort(), [
    "catalog",
    "draft",
    "highlights",
  ]);
});
test("commentary excludes spectators, private lists, rank positions and undrafted backups", () => {
  const players = [
    { name: "One", list: "A B C D E F G H I J SECRET".split(" ") },
    { name: "Two", list: "A -B K L M N O P Q R".split(" ") },
    { name: "Spectator", list: ["A"] },
  ];
  const draft = draw(players, (n) => n - 1);
  const h = highlights({ draft, players });
  assert.equal(h.demand.A, 2);
  assert.equal(h.heartbreak.A, 1);
  assert.equal(h.demand.B, 1);
  assert.equal(h.demand["-B"], 1);
  assert.doesNotMatch(JSON.stringify(h), /SECRET|Spectator|rank|list/);
  assert.deepEqual(h.awards[6].winners, ["One", "Two"]);
  assert.deepEqual(h.awards[0].winners, ["One"]);
  const { cards, rounds } = insights(
    demo.draft,
    demo.highlights.demand,
    demo.highlights.heartbreak,
  );
  assert.equal(cards.filter((c) => c.rival).length, 15);
  assert.equal(
    rounds.reduce((n, r) => n + r.long + r.short, 0),
    98,
  );
  assert.equal(cards[8].rival, "Leo");
  assert.equal(cards[6].rival, undefined);
  assert.equal(cards[95].headline, "List exhausted");
});
test("rivalry stats follow current positions, prices, cash and opposite directions", () => {
  const player = (name, pick, value) => ({
    name,
    slots: [{ pick, entry: 100, price: 125, value, amount: 20000 }],
  });
  const board = [
    player("A", "-TSLA", 15000),
    player("B", "TSLA", 25000),
    player("C", null, 0),
  ];
  const [result] = rivalries(board);
  assert.deepEqual(result, {
    ticker: "TSLA",
    long: { name: "B", change: 25 },
    short: { name: "A", change: -25 },
    spread: 50,
  });
  board[0].slots[0].pick = "META";
  assert.deepEqual(rivalries(board), []);
});
test("all sound cues are deterministic, audible and below clipping level", () => {
  const kinds = [
    "clock",
    "in",
    "reveal",
    "board",
    "lot",
    "award",
    "round",
    "final",
  ];
  const cues = new Set([
    ...kinds.map((phase) => cueFor({ phase })),
    cueFor({ phase: "reveal" }, true),
  ]);
  assert.equal(cues.size, 7);
  for (const cue of cues) {
    const data = samples(cue);
    assert.ok(data.some((v) => Math.abs(v) > 0.04));
    assert.ok(data.every((v) => Number.isFinite(v) && Math.abs(v) < 1));
    assert.deepEqual(data, samples(cue));
  }
});
