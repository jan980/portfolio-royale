import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { BlobPreconditionFailedError } from "@vercel/blob";
import { handleLeague } from "../api/league.js";
import {
  BASE,
  LOCK,
  REVEAL,
  FILL_END,
  WINDOWS,
  revealEnd,
} from "../src/lib/rules.js";
import { score } from "../server/game.js";

process.env.LEAGUE_KEY = "local test session";
process.env.MARKET_KEY = "local test job";
const list = "A B C D E F G H I J".split(" ");
const tickers = [...list, "X", "Y", "Z", "QQQ", "SPY"];
const names = Array.from({ length: 20 }, (_, i) => "Team " + i);
const slots = (...picks) =>
  Array.from({ length: 5 }, (_, i) => picks[i] ?? null);
function league() {
  const db = {
    now: LOCK - 1000,
    version: 1,
    conflicts: 0,
    backups: new Map(),
    state: {
      players: names.map((name) => ({
        name,
        id: name.replace(" ", ""),
        changes: {},
        list,
        revision: 0,
      })),
      issues: {},
      trades: {},
    },
  };
  const store = {
    clock: () => db.now,
    async snapshot(key, data) {
      if (db.failBackup) throw Error("offline");
      if (!db.backups.has(key)) db.backups.set(key, JSON.parse(data));
    },
    pause: async () => {},
    async read(path) {
      if (path.endsWith("symbols.json")) {
        db.onCatalog?.();
        return { data: db.directory || tickers.map((t) => [t]) };
      }
      return { etag: String(db.version), data: structuredClone(db.state) };
    },
    async write(path, s, etag) {
      assert.equal(path, "2027/league.json");
      if (etag !== String(db.version)) {
        db.conflicts++;
        throw new BlobPreconditionFailedError();
      }
      db.version++;
      db.state = structuredClone(s);
    },
  };
  db.call = async (name, action, fields = {}) => {
    const unsigned = name.replace(" ", "") + "." + (db.now + 3600000);
    const cookie =
      "__Host-royale=" +
      unsigned +
      "." +
      createHmac("sha256", process.env.LEAGUE_KEY)
        .update(unsigned)
        .digest("hex");
    const req = {
      method: "POST",
      headers: {
        host: "test.local",
        origin: "https://test.local",
        "content-type": "application/json",
        cookie,
        ...(name === "job"
          ? { authorization: "Bearer " + process.env.MARKET_KEY }
          : {}),
      },
      body: { action, expectedPlayer: name, revision: 0, ...fields },
    };
    const res = {
      code: 200,
      setHeader(k, v) {
        if (k === "Set-Cookie") db.cookie = v;
      },
      status(code) {
        this.code = code;
        return this;
      },
      json(body) {
        return { code: this.code, body };
      },
    };
    return handleLeague(req, res, store);
  };
  db.all = (action, fields) =>
    Promise.all(
      names.map((n, i) =>
        db.call(n, action, {
          ...fields,
          revision: db.state.players[i].revision,
        }),
      ),
    );
  return db;
}
test("the old Saturday deadlines leave lists editable and Sunday results stay hidden until 15:00 Berlin", async () => {
  const db = league();
  for (const iso of ["2027-01-02T12:00Z", "2027-01-02T16:00Z"]) {
    db.now = Date.parse(iso);
    assert.equal((await db.call("job", "job")).body.ready, false);
    assert.equal(db.state.draft, undefined);
  }
  db.now = LOCK - 1;
  assert.equal(
    (await db.call(names[0], "save", { list: [...list, "Z"] })).code,
    200,
  );
  db.now = LOCK;
  assert.notEqual(
    (await db.call(names[1], "save", { list: [...list, "Z"] })).code,
    200,
  );
  db.now = REVEAL - 1;
  assert.equal((await db.call(names[0], "read")).body.draft, null);
  assert.ok(db.state.draft);
  db.now = REVEAL;
  assert.deepEqual(
    (await db.call(names[0], "read")).body.draft,
    db.state.draft,
  );
});
test("20 simultaneous edits survive contention and parallel draws agree without leaking private rankings", async () => {
  const db = league();
  const saved = await db.all("save", { list: [...list, "Z"] });
  assert.ok(saved.every((r) => r.code === 200));
  assert.equal(db.version, 21);
  assert.ok(db.conflicts >= 19);
  assert.ok(
    db.state.players.every((p) => p.revision === 1 && p.list.length === 11),
  );
  const job = await db.call("job", "job");
  assert.equal(job.body.ready, false);
  assert.deepEqual(job.body.tickers, ["SPY", "QQQ"]);
  db.now = LOCK;
  const hidden = await db.all("read");
  assert.ok(
    hidden.every(
      (r) =>
        r.code === 200 &&
        r.body.draft === null &&
        !r.body.board &&
        !r.body.highlights &&
        r.body.roster.every((p) => !p.list),
    ),
  );
  assert.equal(db.version, 22);
  db.now = REVEAL;
  const shown = await db.all("read");
  for (const r of shown) assert.deepEqual(r.body.draft, db.state.draft);
  assert.equal(db.state.draft.picks.length, 100);
  assert.equal(db.state.draft.picks.filter((e) => e.pick).length, 11);
  assert.equal(db.version, 22);
});
test("20 contenders for one empty slot direction, opposite side, lost confirmations and stale tabs", async () => {
  const db = league();
  db.now = REVEAL;
  await db.call(names[0], "read");
  const frozen = structuredClone(db.state.draft);
  const end = revealEnd(frozen);
  db.now = end - 1;
  assert.equal((await db.call(names[0], "fill", { pick: "X" })).code, 400);
  db.now = end;
  const responses = await db.all("fill", { pick: "X" });
  const winner = names[responses.findIndex((r) => r.code === 200)];
  const other = names.find((n) => n !== winner);
  assert.equal(responses.filter((r) => r.code === 200).length, 1);
  assert.equal(
    responses.filter((r) => r.body.error?.includes("already took")).length,
    19,
  );
  assert.equal((await db.call(winner, "fill", { pick: "X" })).code, 200);
  assert.equal((await db.call(winner, "fill", { pick: "Y" })).code, 400);
  assert.equal(
    (await db.call(winner, "fill", { revision: 1, pick: "-X" })).code,
    400,
  );
  assert.equal(
    (await db.call(other, "fill", { pick: "-X", expectedPlayer: winner })).code,
    400,
  );
  assert.equal((await db.call(other, "fill", { pick: "-X" })).code, 200);
  assert.equal(db.state.fills.length, 2);
  assert.deepEqual(db.state.draft, frozen);
  db.now = FILL_END;
  assert.equal(
    (await db.call(other, "fill", { revision: 1, pick: "Z" })).code,
    400,
  );
});
test("slow catalog reads cannot sneak edits through draft, top-up or quarterly cutoffs", async () => {
  const db = league();
  db.onCatalog = () => {
    db.now += 1000;
  };
  assert.equal((await db.call(names[0], "save", { list: [] })).code, 400);
  assert.equal(db.version, 1);
  db.now = FILL_END - 1000;
  await db.call(names[0], "read");
  assert.equal((await db.call(names[0], "fill", { pick: "X" })).code, 400);
  assert.equal(db.state.fills, undefined);
  const w = WINDOWS[0];
  db.state.market = { dates: [BASE], quotes: {} };
  db.now = w.lock - 1000;
  assert.equal(
    (await db.call(names[0], "swap", { date: w.date, changes: slots("X") }))
      .code,
    400,
  );
  assert.deepEqual(db.state.players[0].changes, {});
});
test("concurrent sealed swaps, undo, occupied choices and one permanent settlement per quarter", async () => {
  const db = league();
  db.now = FILL_END;
  await db.call(names[0], "read");
  db.state.market = { dates: [BASE], quotes: {} };

  for (const [i, w] of WINDOWS.entries()) {
    db.now = w.open;
    const pick = ["X", "Y", "Z"][i];
    const payload = {
      date: w.date,
      revision: db.state.players[0].revision,
      changes: slots(pick),
    };
    assert.equal(
      (await db.call(names[0], "swap", { ...payload, changes: slots("A") }))
        .code,
      400,
    );
    const results = await db.all("swap", payload);
    assert.ok(results.every((r) => r.code === 200));
    assert.ok(results.every((r) => r.body.roster.every((p) => !p.changes)));
    const revision = db.state.players[0].revision;
    const undo = await db.call(names[0], "swap", {
      date: w.date,
      revision,
      changes: slots(),
    });
    assert.equal(undo.code, 200);
    assert.deepEqual(undo.body.changes, slots());
    assert.equal(
      (await db.call(names[0], "swap", { ...payload, revision: revision + 1 }))
        .code,
      200,
    );
    db.state.market.dates.push(w.prior);
    db.now = w.lock;
    const reads = await db.all("read");
    assert.ok(reads.every((r) => r.code === 200 && !r.body.trades[w.date]));
    assert.equal(db.state.trades[w.date].length, 1);
    const frozen = structuredClone(db.state.trades);
    db.state.market.dates.push(w.date);
    const { board } = score(db.state);
    assert.equal(
      board.filter((p) => p.slots.some((s) => s.pick === pick)).length,
      1,
    );
    assert.equal(
      (
        await db.call(names[1], "swap", {
          ...payload,
          revision: db.state.players[1].revision,
          changes: slots(),
        })
      ).code,
      400,
    );
    await db.call(names[1], "read");
    assert.deepEqual(db.state.trades, frozen);
  }
});
test("the pre-draft job detects invalid saved lists and duplicate players without exposing anyone's picks", async () => {
  const db = league();
  db.state.players[1].list = ["X", "-X"];
  const bad = await db.call("job", "job");
  assert.equal(bad.code, 400);
  assert.deepEqual(Object.keys(bad.body), ["error"]);
  db.state.players[1].list = [];
  db.state.players[1].id = db.state.players[0].id;
  assert.equal((await db.call("job", "job")).code, 400);
  assert.equal(db.version, 1);
});
test("competing registrations for a single name produce one account and login still works", async () => {
  process.env.GROUP_INVITE = "local invite";
  const db = league();
  const credentials = {
    name: "Guest",
    invite: process.env.GROUP_INVITE,
    password: "sample test account",
  };
  const attempts = await Promise.all([
    db.call("guest", "join", credentials),
    db.call("guest", "join", { ...credentials, name: "GUEST" }),
  ]);
  assert.deepEqual(attempts.map((a) => a.code).sort(), [200, 400]);
  const login = await db.call("guest", "login", credentials);
  assert.equal(login.code, 200);
  assert.equal(login.body.name.toLowerCase(), "guest");
  assert.equal(db.version, 2);
  db.now = LOCK;
  assert.equal(
    (await db.call("new", "join", { ...credentials, name: "New" })).code,
    400,
  );
});

test("owner-only resets are private, expire, replace old codes, and revoke prior sessions without losing lists", async () => {
  const db = league();
  db.now = LOCK - 3600000;
  db.state.adminId = db.state.players[0].id;
  const [owner, player] = names;
  const issue = () => db.call(owner, "issueReset", { player });
  const redeem = (code) =>
    db.call("guest", "recover", { code, password: "a fresh password" });
  assert.equal(
    (await db.call(player, "issueReset", { player: owner })).code,
    400,
  );
  assert.equal((await db.call(owner, "leave")).code, 400);
  assert.equal(
    (await db.call(owner, "issueReset", { player: owner })).code,
    400,
  );
  const old = (await issue()).body.resetCode;
  assert.ok(old && !JSON.stringify(db.state).includes(old));
  const newer = (await issue()).body.resetCode;
  assert.equal((await redeem(old)).code, 400);
  db.now += 30 * 60000;
  assert.equal((await redeem(newer)).code, 400);
  const code = (await issue()).body.resetCode;
  assert.equal((await db.call(owner, "read")).body.resetCode, undefined);
  assert.equal((await db.call(player, "read")).body.admin, false);
  const results = await Promise.all([redeem(code), redeem(code)]);
  assert.deepEqual(results.map((r) => r.code).sort(), [200, 400]);
  const ok = results.find((r) => r.code === 200);
  assert.equal(ok.body.name, player);
  assert.deepEqual(ok.body.list, list);
  assert.equal((await db.call(player, "read")).body.name, undefined);
  assert.equal(
    (
      await db.call("guest", "login", {
        name: player,
        password: "a fresh password",
      })
    ).code,
    200,
  );
  assert.equal((await redeem(code)).code, 400);
});

test("old sessions get season-long cookies, with daily snapshots and a fresh pre-draw snapshot", async () => {
  const db = league();
  await db.call(names[0], "read");
  assert.ok(Number(db.cookie.match(/Max-Age=(\d+)/)[1]) > 365 * 86400);
  assert.match(db.cookie, /HttpOnly; Secure; SameSite=Lax/);
  await db.call("job", "job");
  await db.call(names[0], "save", { list: [...list, "X"] });
  await db.call("job", "job");
  assert.equal(db.backups.size, 1);
  assert.equal(db.backups.get("daily/2027-01-03").players[0].list.length, 10);
  db.now = LOCK;
  await db.all("read");
  assert.equal(db.backups.size, 2);
  const snapshot = [...db.backups.values()][1];
  assert.equal(snapshot.players[0].list.length, 11);
  assert.equal(snapshot.draft, undefined);
  db.now += 86400000;
  await db.call("job", "job");
  assert.deepEqual(db.backups.get("daily/2027-01-04").draft, db.state.draft);
  for (const w of WINDOWS) {
    db.state.market = { dates: [BASE, w.prior], quotes: {} };
    db.now = w.lock;
    await db.call(names[0], "read");
    const backup = [...db.backups].find(([k]) =>
      k.startsWith("before-" + w.date + "/"),
    )[1];
    assert.equal(backup.trades[w.date], undefined);
    assert.deepEqual(db.state.trades[w.date], []);
  }
});

test("a failed backup leaves the live draft uncommitted and retryable", async (t) => {
  const db = league();
  db.failBackup = true;
  db.now = LOCK;
  t.mock.method(console, "error", () => {});
  assert.equal((await db.call(names[0], "read")).code, 503);
  assert.equal(db.state.draft, undefined);
  db.failBackup = false;
  assert.equal((await db.call(names[0], "read")).code, 200);
  assert.equal(db.state.draft.picks.length, 100);
});

test("retired tickers disappear from search and allocation, while saved rankings remain editable", async () => {
  const db = league();
  db.directory = tickers.map((t) => [
    t,
    "Company",
    "Stock",
    t === "A" ? "retired" : null,
  ]);
  assert.ok(
    !(await db.call(names[0], "symbols")).body.some((t) => t[0] === "A"),
  );
  assert.equal(
    (await db.call(names[0], "save", { list: ["-A", ...list.slice(1)] })).code,
    400,
  );
  assert.equal(
    (await db.call(names[0], "save", { list: [...list, "X"] })).code,
    200,
  );
  db.now = LOCK;
  await db.call(names[0], "read");
  assert.equal(db.state.draft.order.length, 20);
  assert.ok(!db.state.draft.picks.some((p) => p.pick === "A"));
});
