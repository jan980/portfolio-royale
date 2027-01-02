import { useEffect, useMemo, useRef, useState } from "react";
import {
  LOCK,
  REVEAL,
  FILL_END,
  canFill,
  revealEnd,
  END,
  WINDOWS,
  berlin,
  label,
  symbol,
  issueDate,
} from "./lib/rules.js";
import {
  money,
  percent,
  signedMoney,
  displayDate,
  PLAYER_COLORS,
} from "./lib/presentation.js";
import { reshuffleNews } from "./lib/reshuffle-news.js";
import PerformanceChart from "./PerformanceChart.jsx";
import "./league.css";
import Broadcast from "./Broadcast.jsx";
import { rivalries } from "./lib/broadcast.js";
import { enableSound, playCue } from "./lib/cues.js";

const colors = Object.values(PLAYER_COLORS);
const day = 86400000;
const invite = new URLSearchParams(location.hash.slice(1)).get("join");

async function request(action, data = {}, controller = new AbortController()) {
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch("/api/league", {
      signal: controller.signal,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...data }),
    });
    const json = await response
      .json()
      .catch(() => ({ error: "Connection lost. Please try again." }));
    if (!response.ok || json.error)
      throw Error(json.error || "Please try again.");
    return json;
  } finally {
    clearTimeout(timeout);
  }
}
const inBerlin = (time, options) =>
  new Date(time).toLocaleString("en-GB", {
    timeZone: "Europe/Berlin",
    ...options,
  });
const dayLabel = (time, month = "long") =>
  inBerlin(time, { month }) + " " + inBerlin(time, { day: "numeric" });
const clockLabel = (time) =>
  inBerlin(time, { hour: "2-digit", minute: "2-digit" });

function Rules() {
  return (
    <details className="rules">
      <summary>House rules & key dates</summary>
      <p>
        <b>{dayLabel(LOCK)} · Berlin time.</b> Save 10–15 different tickers by{" "}
        {clockLabel(LOCK)}. Everyone with a valid list enters the random
        five-round snake draft. Each turn takes your highest available choice.
        The order reverses every round. The shared reveal starts at{" "}
        {clockLabel(REVEAL)} with a reverse lottery, eight seconds per pick and
        post-draft awards. Attendance is optional.
      </p>
      <p>
        <b>$100,000 each.</b> Five $20,000 slots. One long and one short per
        ticker across the league, held by different people. US-listed stocks and
        ETFs only. If your list runs out, fill empty slots after the reveal
        until {dayLabel(FILL_END)} at {clockLabel(FILL_END)} Berlin. First
        confirmed claim wins. Anything unfilled stays cash until April.
      </p>
      <p>
        <b>Scoring.</b> December 31, 2026 close through December 31, 2027 close.
        A long earns the price change, a short earns its opposite from entry. A
        short that hits zero at a daily close stays at zero. No fees, dividends,
        interest or daily rebalancing. Splits are adjusted. Highest value wins.
        Exact ties share the win. The S&P 500 comparison tracks $100,000 in SPY.
        It has no rank and does not reserve a pick.
      </p>
      <p>
        <b>Missing prices, delistings and acquisitions.</b> A slot keeps its
        last verified value while we retry. After five consecutive trading
        sessions without a usable price it becomes cash until a reshuffle.
        Without an entry price, the full stake stays in cash. We use the last
        quoted close, with no merger payout or replacement shares. A widespread
        outage pauses conversions. Unresolved year-end quotes settle on January
        6 using the same rule.
      </p>
      <p>
        <b>
          {new Intl.ListFormat("en-GB").format(
            WINDOWS.map((w) => displayDate(w.date, { month: "long" })),
          )}
          .
        </b>{" "}
        Requests open one week before each date and lock at 13:00 Berlin time.
        Replace zero to five positions at that day’s close. Each replacement
        gets exactly its old slot’s value. Only unoccupied directions are
        available. Released positions return next window.
      </p>
      <p>
        Requests run in slot order, starting with the lowest portfolio at the
        previous close, then reversing each pass. Ties start in reverse draft
        order. Miss a claim or skip a window and you keep the position.
      </p>
      <p>
        <b>Saturday · 08:00 Berlin.</b> The weekly edition includes a reminder
        before each reshuffle and a transfer report the following Saturday.
        Scores use completed US sessions. If a quote is missing, scores stay
        provisional at the last available value until the price returns.
      </p>
    </details>
  );
}
function SignIn({ send, busy, now, error, clearError }) {
  const [recover, setRecover] = useState(false);
  const [join, setJoin] = useState(!!location.hash && !!invite && now < LOCK);
  return (
    <section className="entry">
      <div>
        <small>Season two · 2027</small>
        <h1>
          Five picks. <br />
          One crown.
        </h1>
        <p>$100,000 in play. Go long or short on US stocks and ETFs.</p>
        <div className="dates">
          <b>{dayLabel(LOCK, "short")}</b>
          <span>
            {clockLabel(LOCK)} lock · {clockLabel(REVEAL)} draft · Berlin
          </span>
          <b>Apr / Jul / Oct</b>
          <span>Quarterly reshuffles</span>
          <b>Saturday</b>
          <span>08:00 Financial Times</span>
        </div>
        <small>All times in Berlin</small>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fields = Object.fromEntries(new FormData(e.target));
          send(recover ? "recover" : join ? "join" : "login", {
            ...fields,
            invite: !recover && join ? invite : undefined,
          });
        }}
      >
        <h2>
          {recover
            ? "Reset password"
            : join
              ? "Join the draft"
              : "Player sign-in"}
        </h2>
        {recover ? (
          <>
            <p>
              Message the league admin privately with your player name. Paste
              the one-time code here within 30 minutes.
            </p>
            <label>
              Reset code
              <input
                name="code"
                autoComplete="one-time-code"
                autoCapitalize="none"
                spellCheck={false}
                required
              />
            </label>
          </>
        ) : (
          <label>
            Player name
            <input
              name="name"
              required
              maxLength={22}
              placeholder={join ? "Choose a name" : "Your name"}
              autoComplete="username"
            />
          </label>
        )}
        <label>
          {recover ? "New password" : "Password"}
          <input
            key={recover ? "new" : "normal"}
            name="password"
            type="password"
            minLength={8}
            maxLength={128}
            required
            placeholder="At least 8 characters"
            autoComplete={join || recover ? "new-password" : "current-password"}
          />
        </label>
        {error && <div role="alert">{error}</div>}
        <button className="ink" disabled={busy}>
          {recover
            ? busy
              ? "Resetting…"
              : "Set password & sign in →"
            : busy
              ? join
                ? "Creating account…"
                : "Signing in…"
              : join
                ? "Create my account →"
                : "Sign in →"}
        </button>
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => {
            clearError();
            if (recover) setJoin(false);
            setRecover(!recover);
          }}
        >
          {recover ? "Back to sign-in" : "Forgot password?"}
        </button>
        {!recover &&
          (invite && now < LOCK ? (
            <button
              className="link"
              type="button"
              disabled={busy}
              onClick={() => {
                clearError();
                setJoin(!join);
              }}
            >
              {join ? "Already joined? Sign in" : "Join with this invite"}
            </button>
          ) : (
            <p>
              {now < LOCK
                ? "New player? Open the private link from the group chat."
                : "Registration has closed."}
            </p>
          ))}
        {!recover && join && (
          <p>
            Save your password. You’ll need it to sign in on another device.
          </p>
        )}
      </form>
    </section>
  );
}
function Pick({ pick }) {
  return pick ? (
    <span className="pick">
      <b>{symbol(pick)}</b>{" "}
      <span className={pick.startsWith("-") ? "short" : "long"}>
        {pick.startsWith("-") ? "Short" : "Long"}
      </span>
    </span>
  ) : (
    <b>Cash</b>
  );
}
function Search({ catalog, selected, occupied = [], add, busy }) {
  const [query, setQuery] = useState("");
  const field = useRef(null);
  const q = query.trim().toUpperCase().replaceAll(".", "-");
  const results = q
    ? catalog
        .filter(([t, n]) => t.startsWith(q) || n.toUpperCase().includes(q))
        .sort(
          ([a], [b]) =>
            Number(b === q) - Number(a === q) ||
            Number(b.startsWith(q)) - Number(a.startsWith(q)),
        )
        .slice(0, 6)
    : [];
  return (
    <div className="search">
      <input
        ref={field}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label="Find a stock or ETF"
        placeholder={
          catalog.length ? "Find a ticker or company…" : "Loading tickers…"
        }
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        disabled={!catalog.length}
      />
      {q && !results.length && <p>No listed stock or ETF found.</p>}
      {results.map(([t, name, type]) => (
        <div className="line" key={t}>
          <div className="company">
            <b>{t}</b> · {type}
            <div>{name}</div>
          </div>
          {["", "-"].map((prefix) => (
            <button
              className={prefix ? "short" : "long"}
              key={prefix}
              aria-label={
                label(prefix + t) +
                (occupied.includes(prefix + t) ? " taken" : "")
              }
              disabled={
                busy || selected.includes(t) || occupied.includes(prefix + t)
              }
              onClick={async () => {
                if (await add(prefix + t)) {
                  setQuery("");
                  field.current?.focus({ preventScroll: true });
                }
              }}
            >
              {prefix ? "Short" : "Long"}
              {occupied.includes(prefix + t) ? " · taken" : ""}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
function Admin({ s, send, busy, now }) {
  const [player, select] = useState("");
  const [issued, setIssued] = useState(null);
  const [copied, mark] = useState(false);
  const visible = issued && now < issued.until && player === issued.player;
  return (
    <details
      className="rules admin"
      onToggle={(e) => {
        if (!e.currentTarget.open) setIssued(null);
      }}
    >
      <summary>Admin · Password resets</summary>
      <p>
        Confirm who’s asking in a private chat. A new code replaces the old one.
        Using it signs the player out on other devices and keeps their picks.
      </p>
      <label>
        Player
        <select
          disabled={busy}
          value={player}
          onChange={(e) => {
            select(e.target.value);
            setIssued(null);
          }}
        >
          <option value="">Select a player</option>
          {s.roster
            .filter((p) => p.name !== s.name)
            .map((p) => (
              <option key={p.name}>{p.name}</option>
            ))}
        </select>
      </label>
      <button
        className="ink"
        disabled={busy || !player}
        onClick={async () => {
          setIssued(null);
          mark(false);
          const code = await send("issueReset", { player });
          if (code) setIssued({ code, player, until: now + 30 * 60000 });
        }}
      >
        Generate reset code
      </button>
      {visible && (
        <div>
          <p>
            Send only to <b>{player}</b>. Valid once for 30 minutes. Go to Sign
            in → Forgot password?
          </p>
          <input
            aria-label="One-time reset code"
            readOnly
            value={issued.code}
            onFocus={(e) => e.target.select()}
          />
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(issued.code);
                mark(true);
              } catch {
                mark("manual");
              }
            }}
          >
            {copied === "manual"
              ? "Select and copy the code above"
              : copied
                ? "Copied"
                : "Copy code"}
          </button>
        </div>
      )}
    </details>
  );
}
function ListEditor({ s, send, busy, catalog, now }) {
  const remaining = Math.max(0, Math.ceil((LOCK - now) / 1000));
  const digits = (n) => String(n).padStart(2, "0");
  const countdown =
    (remaining >= 86400 ? Math.floor(remaining / 86400) + "d " : "") +
    [
      Math.floor(remaining / 3600) % 24,
      Math.floor(remaining / 60) % 60,
      remaining % 60,
    ]
      .map(digits)
      .join(":");
  busy = busy || !remaining;
  const save = (list) => send("save", { list, revision: s.revision });
  const move = (i, d) => {
    const a = s.list.slice();
    [a[i], a[i + d]] = [a[i + d], a[i]];
    save(a);
  };
  const n = s.list.length;
  const listed = useMemo(() => new Set(catalog.map((t) => t[0])), [catalog]);
  const unlisted = catalog.length
    ? s.list.map(symbol).filter((t) => !listed.has(t))
    : [];
  return (
    <>
      <small>
        {dayLabel(LOCK)} · {clockLabel(LOCK)} Berlin deadline
      </small>
      <h1>Your draft list</h1>
      <div className={"qualification " + (n >= 10 ? "eligible" : "")}>
        <div>
          <b>
            {n >= 10
              ? "✓ Qualified for the draft"
              : remaining
                ? "Not qualified yet"
                : "Below the 10-pick minimum"}
          </b>
          <div>
            {n >= 10
              ? n + " picks saved · No need to attend"
              : n + " saved · " + (10 - n) + " more to qualify"}
          </div>
        </div>
        <div>
          <small>{remaining ? "Time left" : "Deadline"}</small>
          <strong role="timer">{remaining ? countdown : "Locked"}</strong>
        </div>
      </div>
      {unlisted.length > 0 && (
        <p role="status">
          No longer listed · {unlisted.join(", ")}. Replace these if you can.
          They count toward qualification but will be skipped in the draw.
        </p>
      )}
      <p>
        Choose Long or Short, then rank your picks with the arrows. Your list is
        private. Each turn takes your highest available pick.
      </p>
      <div className="split">
        <section>
          <div className="between">
            <h2>{n}/15 picks</h2>
            <span role="status" className={n >= 10 ? "positive" : ""}>
              {!remaining
                ? "Lists locked"
                : busy
                  ? "Saving…"
                  : n >= 10
                    ? "✓ Saved · Ready for draft"
                    : (n ? "Saved · " : "") + (10 - n) + " more to qualify"}
            </span>
          </div>
          <div className="ticks">
            {Array.from({ length: 15 }, (_, i) => (
              <i key={i} className={i < n ? "filled" : ""} />
            ))}
          </div>
          {n < 15 && (
            <Search
              {...{ catalog, busy }}
              selected={s.list.map(symbol)}
              add={(p) => save([...s.list, p])}
            />
          )}
          {s.list.map((p, i) => (
            <div className="line" key={symbol(p)}>
              <span className="num">{i + 1}</span>
              <Pick pick={p} />
              <button
                className="plain"
                aria-label={"Flip direction of " + symbol(p)}
                disabled={busy}
                onClick={() =>
                  save(
                    s.list.map((t) =>
                      t !== p ? t : p.startsWith("-") ? symbol(p) : "-" + p,
                    ),
                  )
                }
              >
                Flip
              </button>
              <button
                disabled={busy || i === 0}
                aria-label={"Move " + symbol(p) + " up"}
                onClick={() => move(i, -1)}
              >
                ↑
              </button>
              <button
                disabled={busy || i === n - 1}
                aria-label={"Move " + symbol(p) + " down"}
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
              <button
                disabled={busy}
                aria-label={"Remove " + symbol(p)}
                onClick={() => save(s.list.filter((t) => t !== p))}
              >
                ×
              </button>
            </div>
          ))}
          <p>
            {n >= 10
              ? "You’re in. Extra choices are optional. Edit until the deadline."
              : "Every pick saves automatically. You need 10 to enter."}
          </p>
        </section>
        <Roster s={s} />
      </div>
    </>
  );
}
function Roster({ s }) {
  return (
    <aside>
      <div className="between">
        <h2>Draft room</h2>
        <small>{s.roster.filter((p) => p.ready).length} ready</small>
      </div>
      {s.roster.map((p) => (
        <div key={p.name} className="line">
          <b>
            {p.name}
            {s.name === p.name ? " (you)" : ""}
          </b>
          <span className={p.ready ? "positive" : ""}>
            {p.ready ? "Ready" : s.now >= LOCK ? "Sitting out" : "Choosing"}
          </span>
        </div>
      ))}
      <p>
        {dayLabel(REVEAL, "short")} · {clockLabel(REVEAL)} Berlin
        <br />
        Watch the draw together or replay it later.
      </p>
    </aside>
  );
}
function OpenSlots({ s, now, catalog, busy, send }) {
  const own = s.board.find((p) => p.name === s.name);
  if (!own || !canFill(s.draft, now)) return null;
  const empty = own.slots.filter((slot) => !slot.pick).length;
  if (!empty) return null;
  const occupied = s.board
    .flatMap((p) => p.slots.map((slot) => slot.pick))
    .filter(Boolean);
  return (
    <aside>
      <small>
        Until {dayLabel(FILL_END)} · {clockLabel(FILL_END)} Berlin
      </small>
      <h2>
        {empty} open {empty === 1 ? "slot" : "slots"} · {money(20000 * empty)}
      </h2>
      <p>
        Your list ran out. Choose any available direction. First confirmed claim
        wins. Unfilled slots stay in cash until April.
      </p>
      <Search
        {...{ catalog, busy, occupied }}
        selected={own.slots
          .filter((slot) => slot.pick)
          .map((slot) => symbol(slot.pick))}
        add={(pick) =>
          confirm(
            "Lock in " +
              label(pick) +
              " for $20,000? You can change it in April.",
          )
            ? send("fill", { pick, revision: s.revision })
            : false
        }
      />
      <p role="status">
        {busy ? "Saving…" : "Each confirmed pick fills one $20,000 slot."}
      </p>
    </aside>
  );
}
function Swaps({ s, now, catalog, busy, send }) {
  const [active, choose] = useState(null);
  const changes = s.changes || Array(5).fill(null),
    own = s.board.find((p) => p.name === s.name);
  if (!own || !s.window || !s.asOf || now >= s.window.lock) return null;
  const save = async (i, pick) => {
    const updated = changes.map((t, j) => (i === j ? pick : t));
    const ok = await send("swap", {
      changes: updated,
      date: s.window.date,
      revision: s.revision,
    });
    if (ok) choose(null);
    return ok;
  };
  const occupied = s.board.flatMap((p) => p.slots.map((v) => v.pick));
  return (
    <aside>
      <small>Open until {berlin(s.window.lock)} Berlin</small>
      <h2>Quarterly reshuffle</h2>
      <p>
        Replace any of your five positions. The full value at the{" "}
        {displayDate(s.window.date)} close moves into the new pick. Requests run
        from top to bottom. If someone wins your claim, you keep the original.
      </p>
      {own.slots.map((v, i) => (
        <div key={i}>
          <div className="line">
            <Pick pick={v.pick} />
            <b>{money(v.value)}</b>
            {changes[i] ? (
              <>
                <span>→</span>
                <Pick pick={changes[i]} />
                <button disabled={busy} onClick={() => save(i, null)}>
                  Undo
                </button>
              </>
            ) : (
              <button
                disabled={busy || !v.value}
                onClick={() => choose(i === active ? null : i)}
              >
                {i === active ? "Cancel" : "Replace"}
              </button>
            )}
          </div>
          {active === i && (
            <Search
              {...{ catalog, busy, occupied }}
              selected={[
                ...own.slots.filter((_, j) => j !== i).map((x) => x.pick),
                ...changes,
              ]
                .filter(Boolean)
                .map(symbol)}
              add={(p) => save(i, p)}
            />
          )}
        </div>
      ))}
      <p role="status">
        {busy
          ? "Saving…"
          : changes.some(Boolean)
            ? "✓ Requests saved · Decided at the deadline"
            : "Keeping all positions"}
      </p>
    </aside>
  );
}
function ReshuffleNotice({ news, onOpen }) {
  if (!news) return null;
  return (
    <section className="transfer-news">
      <h4>{news.title}</h4>
      <p>{news.summary}</p>
      {news.reminder && onOpen && (
        <button onClick={onOpen}>Review my positions →</button>
      )}
      {news.lines && (
        <details open={news.lines.length <= 5}>
          <summary>Who swapped what</summary>
          {news.lines.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </details>
      )}
    </section>
  );
}
function matchupText(pair) {
  const side = (p) =>
    p.name + (p.change === null ? "" : " " + percent(p.change));
  return (
    pair.ticker +
    " · " +
    side(pair.long) +
    " long vs " +
    side(pair.short) +
    " short"
  );
}
function Edition({ s, now, onOpen }) {
  const [copied, status] = useState("");
  const date = [issueDate(now), "2028-01-01"].sort()[0];
  if (date < "2027-01-09")
    return <p>First Saturday edition · January 9 at 08:00 Berlin</p>;
  const from = new Date(Date.parse(date) - 7 * day).toISOString().slice(0, 10);
  const last = s.points.filter((p) => p.date < date).at(-1);
  const start = s.points.filter((p) => p.date < from).at(-1);
  const news = reshuffleNews(now, s.trades);
  const notice = <ReshuffleNotice news={news} onOpen={onOpen} />;
  if (!start || !last || last.date === start.date)
    return (
      <>
        {notice}
        <p>Waiting for this week’s closes.</p>
      </>
    );
  const names = s.draft.order;
  const rank = (point, name) =>
    1 +
    names.filter((n) => point.values[n].value > point.values[name].value)
      .length;
  const ranks = names
    .map((name) => ({
      name,
      change:
        Math.round((last.values[name].value - start.values[name].value) * 100) /
        100,
      climb: rank(start, name) - rank(last, name),
    }))
    .sort((a, b) => b.change - a.change);
  const winners = ranks
    .filter((p) => p.change === ranks[0].change)
    .map((p) => p.name)
    .join(" & ");
  const losers = ranks
    .filter((p) => p.change === ranks.at(-1).change)
    .map((p) => p.name)
    .join(" & ");
  const topClimb = Math.max(...ranks.map((r) => r.climb));
  const movers = ranks
    .filter((p) => p.climb === topClimb)
    .map((p) => p.name)
    .join(" & ");
  const heading =
    ranks[0].change === ranks.at(-1).change
      ? "A dead heat. Somebody wake the market."
      : winners +
        " take" +
        (winners.includes(" & ") ? "" : "s") +
        " the week. " +
        losers +
        " would like a recount.";
  const ahead = names.filter(
    (name) => last.values[name].value > last.benchmark?.value,
  ).length;
  const duel = rivalries(s.board)[0];
  const notes = [
    duel && "Rivalry watch · Since entry · " + matchupText(duel),
    topClimb > 0 &&
      "Biggest climb · " +
        movers +
        " up " +
        topClimb +
        (topClimb === 1 ? " place" : " places"),
    last.benchmark &&
      ahead + " of " + names.length + " ahead of the S&P 500 since New Year.",
    Object.entries(s.benchmarks)
      .filter(([, q]) => q?.[last.date] && q[start.date])
      .map(
        ([t, q]) => t + " " + percent((q[last.date] / q[start.date] - 1) * 100),
      )
      .join("  ·  "),
  ].filter(Boolean);
  const text = [
    "🗞️ Saturday Morning Financial Times · " + displayDate(date),
    "Weekly P/L through " +
      displayDate(last.date) +
      (s.delayed?.length ? " · Provisional" : ""),
    ...(news
      ? [[news.title, news.summary, ...(news.lines || [])].join("\n")]
      : []),
    heading,
    ...notes,
    ranks.map((r) => r.name + "  " + signedMoney(r.change)).join("\n"),
    ...(s.issues?.[date] || []).slice(0, 1).map((n) => n.title + "\n" + n.href),
    "https://portfolio-royale.vercel.app/2027",
  ].join("\n\n");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      status("Copied");
    } catch {
      status("Select to copy");
    }
  }
  return (
    <section className="edition">
      {!!s.delayed?.length && (
        <p>Provisional · Missing prices for {s.delayed.join(", ")}</p>
      )}
      <small>
        {displayDate(date)} · Through {displayDate(last.date)} · Weekly P/L
      </small>
      <h2>Saturday Morning Financial Times</h2>
      {notice}
      <h3>{heading}</h3>
      {notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
      <button className="ink" onClick={copy} aria-live="polite">
        {copied === "Copied" ? "Copied ✓" : "Copy weekly recap"}
      </button>
      {copied === "Select to copy" && (
        <textarea
          readOnly
          aria-label="Weekly recap"
          value={text}
          onFocus={(e) => e.target.select()}
          rows={8}
        />
      )}
      {ranks.map((r) => (
        <div className="line" key={r.name}>
          <b>{r.name}</b>
          <span className={r.change < 0 ? "negative" : "positive"}>
            {signedMoney(r.change)}
          </span>
        </div>
      ))}
      {s.issues?.[date]?.map((n) => (
        <p key={n.href}>
          <a target="_blank" rel="noopener noreferrer" href={n.href}>
            {n.title} · MarketWatch ↗
          </a>
        </p>
      ))}
    </section>
  );
}
function Season({ s, now, catalog, send, busy, clock, initialSound }) {
  const [tab, setTab] = useState("Standings");
  const [chosen, select] = useState(s.name);
  const [replayCatalog, setReplayCatalog] = useState([]);
  useEffect(() => {
    if (tab === "Replay" && !catalog.length && !replayCatalog.length)
      request("symbols")
        .then(setReplayCatalog)
        .catch(() => {});
  }, [tab, catalog.length, replayCatalog.length]);
  if (!s.board.length) return <h2>No eligible entries were submitted.</h2>;
  const live = now < revealEnd(s.draft);
  if (live || tab === "Replay")
    return (
      <Broadcast
        {...{ s, live, clock, initialSound }}
        catalog={catalog.length ? catalog : replayCatalog}
        close={() => setTab("Standings")}
      />
    );
  const pairs = rivalries(s.board);
  const player = s.board.find((p) => p.name === chosen) || s.board[0];
  const palette = Object.fromEntries(
    s.draft.order.map((name, i) => [name, colors[i % colors.length]]),
  );
  const benchmark = s.points.at(-1)?.benchmark;
  const rows = s.board.slice();
  if (benchmark) {
    const index = rows.findIndex((p) => p.value < benchmark.value);
    rows.splice(index === -1 ? rows.length : index, 0, {
      ...benchmark,
      comparison: true,
    });
  }
  const next = WINDOWS.find((w) => w.open > now);
  return (
    <>
      <div className="tools">
        {["Standings", "Replay", "Saturday edition"].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === "Saturday edition" ? (
        <Edition
          key={issueDate(now)}
          s={s}
          now={now}
          onOpen={
            s.window && s.asOf && s.board.some((p) => p.name === s.name)
              ? () => setTab("Standings")
              : undefined
          }
        />
      ) : (
        <>
          <OpenSlots {...{ s, now, catalog, send, busy }} />
          {s.fills?.some((f) => f.name === s.name) && now < FILL_END && (
            <p role="status">
              Confirmed after the draft ·{" "}
              {s.fills
                .filter((f) => f.name === s.name)
                .map((f) => label(f.pick))
                .join(", ")}
            </p>
          )}
          <Swaps key={s.window?.date} {...{ s, now, catalog, send, busy }} />
          <small>
            {s.asOf === END && !s.delayed?.length
              ? "Final · December 31, 2027"
              : s.asOf
                ? "Closing prices · " + displayDate(s.asOf, { year: "numeric" })
                : "Awaiting verified December 31 prices"}
          </small>
          <h1>
            {s.asOf === END && !s.delayed?.length
              ? "Final standings"
              : "Leaderboard"}
          </h1>
          {s.asOf && now - Date.parse(s.asOf) > 5 * day && s.asOf !== END && (
            <p role="status">
              Prices are delayed. Showing the last verified close.
            </p>
          )}
          {!!s.delayed?.length && (
            <p role="status">
              Provisional standings. Missing prices for {s.delayed.join(", ")}.
              Those slots keep their last verified value pending a refresh.
            </p>
          )}
          {!s.window && next && (
            <p>Next reshuffle opens {berlin(next.open)} Berlin.</p>
          )}
          {rows.map((p) =>
            p.comparison ? (
              <div className="index-row" key="@index">
                <span>–</span>
                <b>
                  S&amp;P 500 <small>SPY</small>
                </b>
                <b>{money(p.value)}</b>
                <span>{percent(p.returnPct)}</span>
              </div>
            ) : (
              <button
                className="standing"
                key={p.name}
                aria-pressed={p === player}
                onClick={() => select(p.name)}
              >
                <span>{s.board.findIndex((q) => q.value === p.value) + 1}</span>
                <b>
                  <i
                    className="player-dot"
                    style={{ background: palette[p.name] }}
                  />{" "}
                  {p.name}
                </b>
                <b>{money(p.value)}</b>
                <span className={p.value < 100000 ? "negative" : "positive"}>
                  {percent(p.value / 1000 - 100)}
                </span>
              </button>
            ),
          )}
          {s.points.length > 1 && (
            <PerformanceChart
              series={s.points}
              selectedPlayer={player.name}
              colors={palette}
            />
          )}
          <h2>{player.name}’s portfolio</h2>
          {player.slots.map((v, i) => (
            <div className="line" key={i}>
              <Pick pick={v.pick} />
              <span>
                {v.closed
                  ? "Wiped out"
                  : v.cashExit
                    ? label(v.cashExit.pick) +
                      " → cash · " +
                      displayDate(v.cashExit.date)
                    : v.pick
                      ? displayDate(v.date) + " entry"
                      : "Unfilled"}
              </span>
              <b>{money(v.value)}</b>
              <span className={v.value < v.amount ? "negative" : "positive"}>
                {signedMoney(v.value - v.amount)}
              </span>
            </div>
          ))}
          {!!pairs.length && (
            <details>
              <summary>Long vs short · {pairs.length} active rivalries</summary>
              <p>Price returns since each position opened.</p>
              {pairs.map((pair) => (
                <div key={pair.ticker} className="line">
                  {matchupText(pair)}
                </div>
              ))}
            </details>
          )}
          {!!s.fills?.length && (
            <details>
              <summary>After the draft · {s.fills.length} extra picks</summary>
              {s.fills.map((f) => (
                <div key={f.name + "-" + f.round} className="line">
                  <b>{f.name}</b>
                  <Pick pick={f.pick} />
                </div>
              ))}
            </details>
          )}
          {Object.entries(s.trades).map(([d, events]) => (
            <details key={d}>
              <summary>
                {displayDate(d)} · {events.length} reshuffles
              </summary>
              {events.map((e) => (
                <div className="line" key={e.name + e.index}>
                  {e.name} · Slot {e.index + 1} <Pick pick={e.pick} />
                </div>
              ))}
            </details>
          ))}
          <details>
            <summary>My original draft list</summary>
            {s.list.map((p, i) => {
              const won = s.draft.picks.find((e) => e.pick === p);
              return (
                <div key={p} className="line">
                  <span>{i + 1}</span>
                  <Pick pick={p} />
                  <span>
                    {won
                      ? "Round " + won.round + " · " + won.name
                      : "Undrafted"}
                  </span>
                </div>
              );
            })}
          </details>
        </>
      )}
    </>
  );
}

export default function League() {
  const [initialSound, setSound] = useState(false);
  const [s, set] = useState(null),
    [busy, setBusy] = useState(false),
    [actionError, warn] = useState(""),
    [readError, setReadError] = useState(""),
    [catalogError, setCatalogError] = useState(""),
    [now, tick] = useState(Date.now),
    [catalog, load] = useState([]);
  const error = actionError || readError || catalogError;
  const clock = useRef(0),
    working = useRef(null);
  async function send(action, data = {}, quiet = false) {
    if (working.current) {
      if (quiet || !working.current.quiet) return false;
      // A periodic refresh must never swallow a tap or overwrite a save.
      working.current.controller.abort();
    }
    const current = { quiet, controller: new AbortController() };
    working.current = current;
    if (!quiet) {
      setBusy(true);
      warn("");
    }
    try {
      const next = await request(
        action,
        { ...data, expectedPlayer: s?.name },
        current.controller,
      );
      if (working.current !== current) return false;
      if (next.name && location.hash)
        history.replaceState(null, "", location.pathname);
      clock.current = next.now - Date.now();
      tick(next.now);
      const { resetCode, ...view } = next;
      set(view);
      setReadError("");
      if (next.name !== s?.name) warn("");
      return action === "issueReset" ? resetCode : true;
    } catch (e) {
      if (working.current !== current) return false;
      const report = quiet ? setReadError : warn;
      const disconnected = e.name === "AbortError" || e instanceof TypeError;
      report(
        disconnected
          ? action === "join"
            ? "Couldn’t confirm registration. Try signing in with the same name and password."
            : action === "issueReset"
              ? "Couldn’t confirm the code. Generate a new one."
              : action === "recover"
                ? "Couldn’t confirm the reset. Try signing in with your new password."
                : quiet || action === "login"
                  ? "Connection lost. Please try again."
                  : "Couldn’t confirm the change. Reload to check what was saved."
          : e.message,
      );
      return false;
    } finally {
      if (working.current === current) {
        working.current = null;
        setBusy(false);
      }
    }
  }
  useEffect(() => {
    send("read", {}, true);
    const t = setInterval(() => tick(Date.now() + clock.current), 1000);
    return () => clearInterval(t);
  }, []);
  const needsCatalog =
    !!s?.name &&
    (s.now < LOCK ||
      !!s.window ||
      (s.draft && now < revealEnd(s.draft)) ||
      (canFill(s.draft, now) &&
        s.board?.some(
          (p) => p.name === s.name && p.slots.some((slot) => !slot.pick),
        )));
  useEffect(() => {
    setCatalogError("");
    if (!needsCatalog || catalog.length) return;
    let stopped = false,
      timer;
    const fetchCatalog = () =>
      request("symbols")
        .then((items) => {
          if (!stopped) {
            load(items);
            setCatalogError("");
          }
        })
        .catch(() => {
          if (stopped) return;
          setCatalogError("Couldn’t load tickers. Retrying…");
          timer = setTimeout(fetchCatalog, 5000);
        });
    fetchCatalog();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [needsCatalog, catalog.length]);
  useEffect(() => {
    if (!s?.name && (s || !readError)) return;
    const boundary = [
      LOCK,
      REVEAL,
      FILL_END,
      ...WINDOWS.flatMap((w) => [w.open, w.lock]),
    ].find((t) => t > (s?.now ?? Date.now()));
    let stopped = false;
    const refresh = async () => {
      clearTimeout(timer);
      if (!(await send("read", {}, true)) && !stopped)
        timer = setTimeout(refresh, 5000);
    };
    let timer = setTimeout(
      refresh,
      Math.min(
        readError ? 5000 : s?.draft && s.now < FILL_END ? 15000 : 180000,
        Math.max(
          500,
          (boundary || Infinity) - (Date.now() + clock.current) + 100,
        ),
      ),
    );
    const visible = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [s, busy, readError]);
  return (
    <div className="league shell">
      <header>
        <a className="wordmark" href="/2027">
          <span className="brand-mark" />
          Portfolio Royale <span>2027</span>
        </a>
        <nav>
          <a href="/2026">2026 archive</a>
          {s?.name && (
            <button
              className="plain"
              disabled={busy}
              onClick={() => send("logout")}
            >
              Sign out
            </button>
          )}
        </nav>
      </header>
      {error && (!s || s.name) && (
        <div role="alert">
          {error} <button onClick={() => location.reload()}>Reload</button>
        </div>
      )}
      <main>
        {!s ? (
          <p>Opening the league…</p>
        ) : !s.name ? (
          <SignIn {...{ send, busy, now, error }} clearError={() => warn("")} />
        ) : s.now < LOCK ? (
          <ListEditor {...{ s, send, busy, catalog, now }} />
        ) : !s.draft ? (
          <>
            <small>
              {dayLabel(REVEAL)} · {clockLabel(REVEAL)} Berlin
            </small>
            <h1>
              {now >= REVEAL - 300000 && now < REVEAL
                ? "Reveal in " +
                  Math.floor((REVEAL - now) / 60000) +
                  ":" +
                  String(Math.floor((REVEAL - now) / 1000) % 60).padStart(
                    2,
                    "0",
                  )
                : "The lists are locked."}
            </h1>
            <p>
              {s.list.length >= 10
                ? "You’re in."
                : "You’re watching as a spectator."}{" "}
              The reveal starts automatically at {clockLabel(REVEAL)}. You can
              replay it anytime.
            </p>
            <button
              className="ink"
              onClick={() =>
                initialSound
                  ? setSound(false)
                  : enableSound().then((ok) => {
                      setSound(ok);
                      if (ok) playCue("click");
                    })
              }
            >
              {initialSound ? "Draft sound on · Mute" : "Enable draft sound"}
            </button>
            <Roster s={s} />
          </>
        ) : (
          <Season
            key={s.name}
            {...{ s, now, catalog, send, busy, clock, initialSound }}
          />
        )}
      </main>
      {s?.admin && <Admin key={s.name} {...{ s, send, busy, now }} />}
      <Rules />
      <footer>
        Portfolio Royale · 2027 {s?.name && " · " + s.name} · USD · Paper
        portfolios
        {s?.name && !s.admin && s.now < LOCK && (
          <button
            className="plain"
            onClick={() => {
              if (confirm("Delete your player account and draft list?"))
                send("leave");
            }}
            disabled={busy}
          >
            Leave league
          </button>
        )}
      </footer>
    </div>
  );
}
