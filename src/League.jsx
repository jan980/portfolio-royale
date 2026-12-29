import { useEffect, useRef, useState } from "react";
import {
  LOCK,
  REVEAL,
  PACE,
  BASE,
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
import PerformanceChart from "./PerformanceChart.jsx";
import "./league.css";

const colors = Object.values(PLAYER_COLORS);
const day = 86400000;
const invite = new URLSearchParams(location.hash.slice(1)).get("join");

async function request(action, data = {}) {
  const response = await fetch("/api/league", {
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
}
function Rules() {
  return (
    <details className="rules">
      <summary>House rules & key dates</summary>
      <p>
        <b>January 2 · Berlin time.</b> Save 10–15 different tickers by 13:00.
        Everyone with a valid list enters the random five-round snake draft.
        Each turn takes your highest available choice. The order reverses every
        round. The shared reveal starts at 17:00. Attendance is optional.
      </p>
      <p>
        <b>$100,000 each.</b> Five $20,000 slots. One long and one short per
        ticker across the league, held by different people. US-listed stocks and
        ETFs only. An exhausted list leaves cash until the next window.
      </p>
      <p>
        <b>Scoring.</b> December 31, 2026 close through December 31, 2027 close.
        A long earns the price change, a short earns its opposite from entry. A
        short that hits zero at a daily close stays at zero. No fees, dividends,
        interest or daily rebalancing. Splits are adjusted. Highest value wins.
        Exact ties share the win.
      </p>
      <p>
        <b>April 1, July 1 and October 1.</b> Requests open one week before each
        date and lock at 13:00 Berlin time. Replace zero to five positions at
        that day’s close. Each replacement gets exactly its old slot’s value.
        Only unoccupied directions are available. Released positions return next
        window.
      </p>
      <p>
        Requests run in slot order, starting with the lowest portfolio at the
        previous close, then reversing each pass. Ties start in reverse draft
        order. Miss a claim or skip a window and you keep the position.
      </p>
      <p>
        <b>Saturday · 08:00 Berlin.</b> The weekly edition appears here. Scores
        use completed US sessions. If a quote is missing, scores stay
        provisional at the last available value until the price returns.
      </p>
    </details>
  );
}
function SignIn({ send, busy, now }) {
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
          <b>Jan 2</b>
          <span>13:00 lists lock · 17:00 reveal</span>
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
          send(join ? "join" : "login", {
            ...fields,
            invite: join ? invite : undefined,
          });
        }}
      >
        <h2>{join ? "Join the draft" : "Player sign-in"}</h2>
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
        <label>
          Password
          <input
            name="password"
            type="password"
            minLength={8}
            maxLength={128}
            required
            placeholder="At least 8 characters"
            autoComplete={join ? "new-password" : "current-password"}
          />
        </label>
        <button className="ink" disabled={busy}>
          {join ? "Create my account →" : "Sign in →"}
        </button>
        {invite && now < LOCK ? (
          <button className="link" type="button" onClick={() => setJoin(!join)}>
            {join ? "Already joined? Sign in" : "Join with this invite"}
          </button>
        ) : (
          <p>
            {now < LOCK
              ? "New player? Open the private link from the group chat."
              : "Registration has closed."}
          </p>
        )}
        {join && (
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
              disabled={
                busy || selected.includes(t) || occupied.includes(prefix + t)
              }
              onClick={async () => {
                if (await add(prefix + t)) setQuery("");
              }}
            >
              {prefix ? "Short" : "Long"}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
function ListEditor({ s, send, busy, catalog }) {
  const save = (list) => send("save", { list, revision: s.revision });
  const move = (i, d) => {
    const a = s.list.slice();
    [a[i], a[i + d]] = [a[i + d], a[i]];
    save(a);
  };
  const n = s.list.length;
  return (
    <>
      <small>January 2 · 13:00 Berlin deadline</small>
      <h1>Your draft list</h1>
      <p>
        Rank 10–15 picks. Each turn takes your highest available choice. Only
        you can see your list.
      </p>
      <div className="split">
        <section>
          <div className="between">
            <h2>{n}/15 picks</h2>
            <span role="status" className={n >= 10 ? "positive" : ""}>
              {busy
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
            Changes save as you go. Fewer than 10 picks at the deadline means
            sitting out the season.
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
        Jan 2 · 17:00 Berlin
        <br />
        Watch the draw together or replay it later.
      </p>
    </aside>
  );
}
function Replay({ s, now, live, close }) {
  const { order, picks } = s.draft;
  const [step, setStep] = useState(1),
    [playing, play] = useState(false);
  const count = live
    ? Math.min(picks.length, Math.floor((now - REVEAL) / PACE) + 1)
    : step;
  const current = picks[count - 1];
  useEffect(() => {
    if (!live && playing && step < picks.length) {
      const t = setTimeout(() => setStep(step + 1), 1800);
      return () => clearTimeout(t);
    }
  }, [playing, step, live, picks.length]);
  if (!current) return null;
  return (
    <section>
      <small>
        {live ? "Live reveal" : "Draft replay"} · Round {current.round} of 5 ·
        Pick {count} of {picks.length}
      </small>
      <h1 aria-live="polite">
        {current.name} takes <Pick pick={current.pick} />
      </h1>
      <p>
        {picks[count] ? "Up next · " + picks[count].name : "Draft complete"}
      </p>
      <div className="ticks">
        {picks.map((_, i) => (
          <i className={i < count ? "filled" : ""} key={i} />
        ))}
      </div>
      {!live && (
        <div className="tools">
          <button
            onClick={() => {
              if (step === picks.length) setStep(1);
              play(!playing || step === picks.length);
            }}
          >
            {step === picks.length ? "Restart" : playing ? "Pause" : "Play"}
          </button>
          <button
            disabled={step === 1}
            onClick={() => {
              play(false);
              setStep(step - 1);
            }}
          >
            Back
          </button>
          <button
            disabled={step === picks.length}
            onClick={() => {
              play(false);
              setStep(step + 1);
            }}
          >
            Next
          </button>
          <button className="ink" onClick={close}>
            Standings
          </button>
        </div>
      )}
      <div className="gridboard">
        <div>
          <span>Round</span>
          {[1, 2, 3, 4, 5].map((r) => (
            <span key={r}>
              {r}
              {r % 2 ? " ↓" : " ↑"}
            </span>
          ))}
        </div>
        {order.map((name) => (
          <div key={name}>
            <b>{name}</b>
            {picks
              .filter((p) => p.name === name)
              .map((p) => (
                <div key={p.round} className={p === current ? "latest" : ""}>
                  {picks.indexOf(p) < count ? <Pick pick={p.pick} /> : "·"}
                </div>
              ))}
          </div>
        ))}
      </div>
    </section>
  );
}
function Swaps({ s, catalog, busy, send }) {
  const [active, choose] = useState(null);
  const changes = s.changes || Array(5).fill(null),
    own = s.board.find((p) => p.name === s.name);
  if (!own || !s.window || !s.asOf || s.now >= s.window.lock) return null;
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
            ? "✓ Requests saved"
            : "Keeping all positions"}
      </p>
    </aside>
  );
}
function Edition({ s, now }) {
  const date = [issueDate(now), "2028-01-01"].sort()[0];
  if (date < "2027-01-09")
    return <p>First Saturday edition · January 9 at 08:00 Berlin</p>;
  const from = new Date(Date.parse(date) - 7 * day).toISOString().slice(0, 10);
  const last = s.points.filter((p) => p.date < date).at(-1),
    start = s.points.filter((p) => p.date < from).at(-1);
  if (!start || !last || last.date === start.date)
    return <p>Waiting for this week’s closes.</p>;
  const ranks = s.draft.order
    .map((name) => ({
      name,
      change:
        Math.round((last.values[name].value - start.values[name].value) * 100) /
        100,
    }))
    .sort((a, b) => b.change - a.change);
  const winner = ranks[0],
    loser = ranks.at(-1);
  return (
    <section className="edition">
      {!!s.delayed?.length && (
        <p>Provisional · Missing prices for {s.delayed.join(", ")}</p>
      )}
      <small>
        {displayDate(date)} · Through {displayDate(last.date)} · Weekly P/L
      </small>
      <h2>Saturday Morning Financial Times</h2>
      <h3>
        {winner.change === loser.change
          ? "A dead heat. Somebody wake the market."
          : winner.name +
            " wins the week. " +
            loser.name +
            " would like a recount."}
      </h3>
      {ranks.map((r) => (
        <div className="line" key={r.name}>
          <b>{r.name}</b>
          <span className={r.change < 0 ? "negative" : "positive"}>
            {signedMoney(r.change)}
          </span>
        </div>
      ))}
      <p>
        {Object.entries(s.benchmarks)
          .map(
            ([t, q]) =>
              t + " " + percent((q[last.date] / q[start.date] - 1) * 100),
          )
          .join("  ·  ")}
      </p>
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
function Season({ s, now, catalog, send, busy }) {
  const [tab, setTab] = useState("Standings");
  const [chosen, select] = useState(s.name);
  if (!s.board.length) return <h2>No eligible entries were submitted.</h2>;
  const live = now < REVEAL + s.draft.picks.length * PACE;
  if (live || tab === "Replay")
    return (
      <Replay s={s} live={live} now={now} close={() => setTab("Standings")} />
    );
  const player = s.board.find((p) => p.name === chosen) || s.board[0];
  const palette = Object.fromEntries(
    s.draft.order.map((name, i) => [name, colors[i % colors.length]]),
  );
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
        <Edition {...{ s, now }} />
      ) : (
        <>
          <Swaps {...{ s, catalog, send, busy }} />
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
          {s.board.map((p, i) => (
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
          ))}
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
                {v.closed ? "Wiped out" : displayDate(v.date) + " entry"}
              </span>
              <b>{money(v.value)}</b>
              <span className={v.value < v.amount ? "negative" : "positive"}>
                {signedMoney(v.value - v.amount)}
              </span>
            </div>
          ))}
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
  const [s, set] = useState(null),
    [busy, setBusy] = useState(false),
    [error, warn] = useState(""),
    [now, tick] = useState(Date.now),
    [catalog, load] = useState([]);
  const clock = useRef(0),
    working = useRef(false);
  async function send(action, data = {}, quiet = false) {
    if (working.current) {
      if (!quiet) warn("Updating the league. Please try that edit again.");
      return false;
    }
    working.current = true;
    if (!quiet) setBusy(true);
    try {
      const next = await request(action, data);
      if (next.name && location.hash)
        history.replaceState(null, "", location.pathname);
      clock.current = next.now - Date.now();
      tick(next.now);
      set(next);
      warn("");
      return true;
    } catch (e) {
      warn(e.message);
      return false;
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    send("read", {}, true);
    const t = setInterval(() => tick(Date.now() + clock.current), 1000);
    return () => clearInterval(t);
  }, []);
  const needsCatalog = !!s?.name && (s.now < LOCK || !!s.window);
  useEffect(() => {
    if (needsCatalog && !catalog.length)
      request("symbols")
        .then(load)
        .catch((e) => warn(e.message));
  }, [needsCatalog, catalog.length]);
  useEffect(() => {
    if (!s?.name) return;
    const boundary = [
      LOCK,
      REVEAL,
      ...WINDOWS.flatMap((w) => [w.open, w.lock]),
    ].find((t) => t > s.now);
    const refresh = () => send("read", {}, true);
    const timer = setTimeout(
      refresh,
      Math.min(
        error ? 8000 : 180000,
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
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [s, busy, error]);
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
      {error && (
        <div role="alert">
          {error} <button onClick={() => location.reload()}>Reload</button>
        </div>
      )}
      <main>
        {!s ? (
          <p>Opening the league…</p>
        ) : !s.name ? (
          <SignIn {...{ send, busy, now }} />
        ) : s.now < LOCK ? (
          <ListEditor {...{ s, send, busy, catalog }} />
        ) : !s.draft ? (
          <>
            <small>January 2 · 17:00 Berlin</small>
            <h1>The lists are locked.</h1>
            <p>
              {s.list.length >= 10
                ? "You’re in."
                : "You’re watching as a spectator."}{" "}
              The reveal starts automatically at 17:00. You can replay it
              anytime.
            </p>
            <Roster s={s} />
          </>
        ) : (
          <Season {...{ s, now, catalog, send, busy }} />
        )}
      </main>
      <Rules />
      <footer>
        Portfolio Royale · 2027 {s?.name && " · " + s.name} · USD · Paper
        portfolios
        {s?.name && s.now < LOCK && (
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
