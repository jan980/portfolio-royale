import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { randomBytes, scrypt, timingSafeEqual, createHmac } from "node:crypto";
import { promisify } from "node:util";
import {
  advance,
  check,
  RuleError,
  score,
  fillEmpty,
  validateChanges,
  validateList,
  acceptMarket,
  required,
} from "../server/game.js";
import {
  LOCK,
  REVEAL,
  activeWindow,
  canFill,
  issueDate,
  END,
} from "../src/lib/rules.js";
import { highlights } from "../server/highlights.js";
import { latestEligibleDate } from "../src/lib/history.js";

const derive = promisify(scrypt);
const newKey = () => randomBytes(18).toString("hex");
const statePath = "2027/league.json",
  catalogPath = "2027/symbols.json";
async function read(path) {
  // Compression can turn the storage ETag into W/"…" once the league
  // grows. Only the original representation's strong tag works with ifMatch.
  const file = await get(path, {
    access: "private",
    useCache: false,
    headers: { "Accept-Encoding": "identity" },
  });
  if (!file) return null;
  const { etag } = file.blob;
  if (!etag || etag.startsWith("W/")) {
    await file.stream.cancel();
    throw Error("Missing strong storage version");
  }
  return { etag, data: await new Response(file.stream).json() };
}
async function write(path, data, etag) {
  await put(path, JSON.stringify(data), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
  });
}
const hash = (value) =>
  createHmac("sha256", process.env.LEAGUE_KEY).update(value).digest("hex");
const same = (a, b) =>
  typeof a === "string" &&
  typeof b === "string" &&
  b.length > 0 &&
  timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));
const cookie = (token, seconds) =>
  "__Host-royale=" +
  token +
  "; Max-Age=" +
  seconds +
  "; HttpOnly; Secure; SameSite=Lax; Path=/";
const sign = (id, until) => [id, until, hash(id + "." + until)].join(".");
function session(req, players, now) {
  const token = req.headers.cookie?.match(
    /(?:^|; *)__Host-royale=([^;]+)/,
  )?.[1];
  if (!token) return;
  const [id, until] = token.split(".");
  if (Number(until) > now && same(token, sign(id, until)))
    return players.find((p) => p.id === id);
}

const backoff = (attempt) =>
  new Promise((resolve) =>
    setTimeout(resolve, 20 + Math.random() * Math.min(800, 70 * 2 ** attempt)),
  );

function preflight(s, items) {
  // Before the lock the scheduled job checks every private list in place.
  // Never send names, lists or account details to the job.
  check(
    new Set(s.players.map((p) => p.id)).size === s.players.length &&
      new Set(s.players.map((p) => p.name.toLowerCase())).size ===
        s.players.length,
    "Duplicate registration",
  );
  const catalog = new Set(items.map((t) => t[0]));
  for (const player of s.players) {
    check(
      player.id && Number.isInteger(player.revision) && player.changes,
      "Incomplete registration",
    );
    validateList(player.list, catalog);
  }
}

function view(s, user, now) {
  if (!user) return { now };
  const visible = now >= REVEAL && s.draft;
  const window = activeWindow(now);
  const scores = visible ? score(s) : {};
  const lastIssue = issueDate(now);
  const { quotes = {}, dates = [] } = s.market || {};
  return {
    now,
    name: user.name,
    list: user.list,
    revision: user.revision,
    saved: user.saved,
    roster: s.players.map((p) => ({
      name: p.name,
      ready: p.list.length >= 10,
    })),
    draft: visible || null,
    highlights: visible ? highlights(s) : undefined,
    fills: visible ? s.fills || [] : undefined,
    ...scores,
    asOf: dates.at(-1),
    delayed: visible ? s.market?.delayed : undefined,
    window,
    changes: window ? user.changes[window.date] : undefined,
    issues: visible
      ? Object.fromEntries(
          Object.entries(s.issues).filter(([date]) => date <= lastIssue),
        )
      : undefined,
    benchmarks: visible ? { SPY: quotes.SPY, QQQ: quotes.QQQ } : undefined,
  };
}

export default async function handler(req, res) {
  return handleLeague(req, res, { read, write });
}

export async function handleLeague(
  req,
  res,
  { read, write, clock = Date.now, pause = backoff },
) {
  res.setHeader("Cache-Control", "private, no-store");
  const b = req.body || {};
  try {
    if (
      req.method !== "POST" ||
      !req.headers["content-type"]?.startsWith("application/json")
    )
      return res.status(405).json({ error: "JSON POST required." });
    const job =
      same(req.headers.authorization, "Bearer " + process.env.MARKET_KEY) &&
      !!process.env.MARKET_KEY;
    if (!job && req.headers.origin !== "https://" + req.headers.host)
      return res.status(403).json({ error: "Use the league website." });
    if (b.action === "catalog" && job) {
      check(
        Array.isArray(b.items) && b.items.length > 3000,
        "Incomplete ticker directory",
      );
      const old = await read(catalogPath);
      await write(catalogPath, b.items, old?.etag);
      return res.json({ count: b.items.length });
    }
    if (b.action === "logout") {
      res.setHeader("Set-Cookie", cookie("", 0));
      return res.json({ now: clock() });
    }
    if (!job && !req.headers.cookie && b.action === "read")
      return res.json({ now: clock() });
    const started = clock();
    let catalog, registration;
    for (
      let attempt = 0;
      attempt < 30 && clock() - started < 22000;
      attempt++
    ) {
      if (attempt) await pause(attempt);
      const current = await read(statePath);
      if (!current?.etag || !current.data?.players)
        throw Error("Missing league version");
      const s = current.data;
      const now = clock();
      const before = JSON.stringify(s);
      let user = session(req, s.players, now);
      let setCookie;
      if (!job && !user && !["join", "login"].includes(b.action)) {
        if (b.action === "read") return res.json({ now });
        throw new RuleError("Please sign in again.");
      }
      const editing = ["save", "swap", "fill", "leave"].includes(b.action);
      if (!job && editing)
        check(
          b.expectedPlayer === user.name,
          "Account changed. Reload before editing.",
        );
      advance(s, now);
      if (job) {
        if (b.action === "market") {
          check(s.draft && now >= LOCK, "Draft has not locked.");
          if (s.market?.dates.at(-1) !== END || s.market?.delayed?.length)
            acceptMarket(s, b.market, now, latestEligibleDate(new Date(now)));
          if (b.issue && /^2027-\d\d-\d\d$/.test(b.issue.date))
            s.issues[b.issue.date] ??= b.issue.links;
        } else check(b.action === "job", "Unknown update");
      } else if (b.action === "join" || b.action === "login") {
        const name =
          typeof b.name === "string" ? b.name.trim().normalize("NFC") : "";
        check(
          /^[\p{L}\p{N}][\p{L}\p{N} ._'-]{0,21}$/u.test(name),
          "Use 1–22 letters or numbers for your name.",
        );
        check(
          typeof b.password === "string" &&
            b.password.length >= 8 &&
            b.password.length <= 128,
          "Use 8–128 characters for your password.",
        );
        user = s.players.find(
          (p) => p.name.toLowerCase() === name.toLowerCase(),
        );
        if (b.action === "join") {
          check(now < LOCK, "Registration is closed.");
          check(
            same(b.invite, process.env.GROUP_INVITE),
            "Open the private invite from your group.",
          );
          check(!user, "That name is taken. Sign in or choose another.");
          const salt = newKey();
          registration ??= {
            id: newKey(),
            name,
            salt,
            pass: (await derive(b.password, salt, 64)).toString("hex"),
            list: [],
            revision: 0,
            changes: {},
          };
          user = registration;
          s.players.push(user);
        } else {
          const pass = (
            await derive(b.password, user?.salt || newKey(), 64)
          ).toString("hex");
          check(user && same(pass, user.pass), "Check your name and password.");
        }
        setCookie = cookie(sign(user.id, now + 90 * 86400000), 90 * 86400);
      } else if (b.action === "symbols") {
        const file = await read(catalogPath);
        check(file, "Ticker directory is updating. Try again shortly.");
        return res.json(file.data);
      } else if (["save", "swap", "fill"].includes(b.action)) {
        const mutation = hash(
          JSON.stringify([
            b.action,
            b.revision,
            b.list,
            b.pick,
            b.date,
            b.changes,
          ]),
        );
        // A lost response can be retried without consuming a second slot.
        const replay =
          user.revision === b.revision + 1 && user.lastMutation === mutation;
        if (!replay) {
          check(
            user.revision === b.revision,
            "Your list changed on another device. Reload before editing.",
          );
          catalog ??= new Set((await read(catalogPath))?.data.map((t) => t[0]));
          check(
            catalog?.size,
            "Ticker directory is updating. Try again shortly.",
          );
          if (b.action === "fill") {
            fillEmpty(s, user.name, b.pick, catalog, clock());
          } else if (b.action === "save") {
            check(now < LOCK, "Draft lists are locked.");
            validateList(b.list, catalog);
            user.list = b.list;
          } else {
            const w = activeWindow(clock());
            check(w && w.date === b.date && s.market, "Reshuffles are closed.");
            validateChanges(b.changes, score(s).board, user.name, catalog);
            user.changes[w.date] = b.changes;
          }
          user.lastMutation = mutation;
          user.saved = clock();
          user.revision++;
        }
      } else if (b.action === "leave") {
        check(now < LOCK, "Registration has closed.");
        s.players = s.players.filter((p) => p !== user);
        user = null;
        setCookie = cookie("", 0);
      } else check(b.action === "read", "Unknown request.");
      if (before !== JSON.stringify(s)) {
        // The catalog read, registration hash or a conflicting save can
        // straddle a deadline. Verify the cutoff on every write attempt.
        const commitTime = clock();
        if (!job) {
          if (["join", "leave", "save"].includes(b.action))
            check(
              commitTime < LOCK,
              "Registration and draft lists are locked.",
            );
          if (b.action === "fill")
            check(canFill(s.draft, commitTime), "Empty slots are closed.");
          if (b.action === "swap")
            check(
              activeWindow(commitTime)?.date === b.date,
              "Reshuffles are closed.",
            );
        }
        try {
          await write(statePath, s, current.etag);
        } catch (e) {
          if (e instanceof BlobPreconditionFailedError) continue;
          throw e;
        }
      }
      if (setCookie) res.setHeader("Set-Cookie", setCookie);
      if (job) {
        const directory = await read(catalogPath);
        if (now < LOCK && directory) preflight(s, directory.data);
        return res.json({
          ready: !!s.draft,
          tickers: required(s, now),
          through: s.market?.dates.at(-1),
          delayed: s.market?.delayed?.length || 0,
          catalog: !!directory,
        });
      }
      return res.json(view(s, user, now));
    }
    console.error("League write retries exhausted");
    return res.status(409).json({
      error: "Couldn’t save your change. Please try again.",
    });
  } catch (e) {
    if (e instanceof RuleError)
      return res.status(400).json({ error: e.message });
    console.error("League operation failed", e.name, e.code);
    return res.status(503).json({
      error:
        "League unavailable. Please retry. No confirmation means your change may be unsaved.",
    });
  }
}
