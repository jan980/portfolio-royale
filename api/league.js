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
  WINDOWS,
  symbol,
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
// Same path for concurrent attempts on one revision. Never overwrite a backup.
async function snapshot(key, original) {
  const path = "2027/backups/" + key + ".json";
  const valid = async () => {
    const file = await read(path);
    if (!file) return false;
    if (
      !Array.isArray(file.data?.players) ||
      (!key.startsWith("daily/") && JSON.stringify(file.data) !== original)
    )
      throw Error("Invalid league backup");
    return true;
  };
  if (await valid()) return;
  try {
    await write(path, JSON.parse(original));
  } catch (e) {
    if (!(await valid())) throw e;
  }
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
function playerCookie(user, now) {
  const until = Math.max(
    Date.parse("2028-01-15T00:00:00Z"),
    now + 30 * 86400000,
  );
  return cookie(sign(user.id, until), Math.ceil((until - now) / 1000));
}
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
    admin: !!s.adminId && user.id === s.adminId,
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
  return handleLeague(req, res, { read, write, snapshot });
}

export async function handleLeague(
  req,
  res,
  { read, write, snapshot, clock = Date.now, pause = backoff },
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
      const active = new Set(b.items.map((t) => t[0]));
      const previous = old?.data || [];
      const removed = previous.filter((t) => !active.has(t[0]));
      check(
        active.size === b.items.length &&
          b.items.every((t) => t.length === 3 && typeof t[1] === "string") &&
          ["SPY", "QQQ", "AMZN", "BRK-B"].every((t) => active.has(t)) &&
          removed.filter((t) => !t[3]).length <= previous.length * 0.05,
        "Unexpected ticker directory change",
      );
      // Keep an audit trail so existing rankings remain editable and verifiable.
      const items = b.items.concat(
        removed.map(([t, n, type]) => [t, n, type, "retired"]),
      );
      if (JSON.stringify(previous) !== JSON.stringify(items))
        await write(catalogPath, items, old?.etag);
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
      let setCookie, resetCode;
      const isAdmin = user && s.adminId && user.id === s.adminId;
      if (!job && !user && !["join", "login", "recover"].includes(b.action)) {
        if (b.action === "read") return res.json({ now });
        throw new RuleError("Please sign in again.");
      }
      const editing = ["save", "swap", "fill", "leave", "issueReset"].includes(
        b.action,
      );
      if (!job && editing)
        check(
          b.expectedPlayer === user.name,
          "Account changed. Reload before editing.",
        );
      if (job && b.action === "job") {
        const date = new Intl.DateTimeFormat("sv-SE", {
          timeZone: "Europe/Berlin",
        }).format(now);
        await snapshot("daily/" + date, before);
      }
      const drawing = !s.draft && now >= LOCK;
      const pending = WINDOWS.filter((w) => now >= w.lock && !s.trades[w.date]);
      if (drawing || pending.length) {
        const directory = await read(catalogPath);
        if (!directory?.data?.length) throw Error("Missing ticker directory");
        s.retired = directory.data.filter((t) => t[3]).map((t) => t[0]);
      }
      advance(s, now);
      if (job) {
        if (b.action === "market") {
          check(s.draft && now >= LOCK, "Draft has not locked.");
          if (s.market?.dates.at(-1) !== END || s.market?.delayed?.length)
            acceptMarket(s, b.market, now, latestEligibleDate(new Date(now)));
          if (b.issue && /^2027-\d\d-\d\d$/.test(b.issue.date))
            s.issues[b.issue.date] ??= b.issue.links;
        } else check(b.action === "job", "Unknown update");
      } else if (b.action === "issueReset") {
        check(isAdmin, "Only the league admin can reset a password.");
        const target = s.players.find((p) => p.name === b.player);
        check(target && target !== user, "Choose another player.");
        resetCode = newKey();
        target.recovery = {
          digest: hash(resetCode),
          expires: now + 30 * 60000,
        };
      } else if (b.action === "recover") {
        const code =
          typeof b.code === "string" ? b.code.trim().toLowerCase() : "";
        check(/^[0-9a-f]{36}$/.test(code), "Paste the complete reset code.");
        user = s.players.find(
          (p) =>
            p.recovery?.expires > now && same(p.recovery.digest, hash(code)),
        );
        check(user, "Code expired or already used. Ask for a new one.");
        check(
          typeof b.password === "string" &&
            b.password.length >= 8 &&
            b.password.length <= 128,
          "Use 8–128 characters for your password.",
        );
        const salt = newKey();
        const pass = (await derive(b.password, salt, 64)).toString("hex");
        check(
          clock() < user.recovery.expires,
          "Code expired. Ask for a new one.",
        );
        // Rotate the session identifier so every previously signed cookie stops working.
        const owner = user.id === s.adminId;
        Object.assign(user, { id: newKey(), salt, pass });
        if (owner) s.adminId = user.id;
        delete user.recovery;
        setCookie = playerCookie(user, now);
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
        setCookie = playerCookie(user, now);
      } else if (b.action === "symbols") {
        const file = await read(catalogPath);
        check(file, "Ticker directory is updating. Try again shortly.");
        return res.json(file.data.filter((t) => !t[3]));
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
          catalog ??= new Set(
            (await read(catalogPath))?.data
              .filter((t) => !t[3])
              .map((t) => t[0]),
          );
          check(
            catalog?.size,
            "Ticker directory is updating. Try again shortly.",
          );
          if (b.action === "fill") {
            fillEmpty(s, user.name, b.pick, catalog, clock());
          } else if (b.action === "save") {
            check(now < LOCK, "Draft lists are locked.");
            // Preserve a previously saved retired pick only in its original direction.
            const allowed = new Set(catalog);
            for (const pick of user.list)
              if (Array.isArray(b.list) && b.list.includes(pick))
                allowed.add(symbol(pick));
            validateList(b.list, allowed);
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
        check(!isAdmin, "The league admin cannot leave.");
        check(now < LOCK, "Registration has closed.");
        s.players = s.players.filter((p) => p !== user);
        user = null;
        setCookie = cookie("", 0);
      } else check(b.action === "read", "Unknown request.");
      if (before !== JSON.stringify(s)) {
        if (drawing)
          await snapshot("before-draft/" + hash(current.etag), before);
        for (const w of pending)
          if (s.trades[w.date])
            await snapshot(
              "before-" + w.date + "/" + hash(current.etag),
              before,
            );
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
      if (!job && b.action === "read" && user) {
        const updated = playerCookie(user, now);
        if (!req.headers.cookie.split(/; */).includes(updated.split(";")[0]))
          setCookie = updated;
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
      return res.json({
        ...view(s, user, now),
        ...(resetCode ? { resetCode } : {}),
      });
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
