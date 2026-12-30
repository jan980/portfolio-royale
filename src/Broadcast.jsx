import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { frame, timeline, insights } from "./lib/broadcast.js";
import { REVEAL, label, symbol } from "./lib/rules.js";
import { marks } from "./lib/marks.js";
import { cueFor, enableSound, playCue } from "./lib/cues.js";
import "./broadcast.css";

const pad = (n) => String(n).padStart(2, "0");
const time = (ms) =>
  Math.floor(ms / 60000) + ":" + pad(Math.floor(ms / 1000) % 60);
function Crown() {
  return (
    <svg
      viewBox="0 0 64 48"
      fill="currentColor"
      className="royal-crown"
      aria-hidden="true"
    >
      <path d="M1 6 19 18 32 0 45 18 63 6 54 36H10ZM13 40H51L49 46H15Z" />
      <path fill="#091529" d="M16 21 24 26 32 14 40 26 48 21 45 31H19Z" />
    </svg>
  );
}

function Logo({ ticker }) {
  const key = ticker === "GOOG" ? "GOOGL" : ticker;
  return (
    <span className="br-mark">
      {marks.has(key) ? (
        <img src={"/marks/" + key + ".svg"} alt="" />
      ) : (
        ticker.slice(0, 2)
      )}
    </span>
  );
}

function Hero({ draft, f, info, companies, prize }) {
  const { order, picks } = draft;
  const c = info.cards[f.index],
    event = picks[f.index];
  const stats = info.rounds[f.round - 1];
  const total = info.cards.filter((x) => x.ticker).length;
  const games = info.cards.filter((x) => x.rival).length;
  const banner = (tag, title, sub) => (
    <div
      className={
        "br-banner" +
        (f.kind === "lot" && order[f.seat].length > 12 ? " wide" : "")
      }
    >
      <div className="br-tag">{tag}</div>
      <strong>{title}</strong>
      <div className="br-sub">{sub}</div>
    </div>
  );
  if (f.kind === "intro")
    return banner(
      "Portfolio Royale  /  2027",
      <>
        <Crown /> Draft night
      </>,
      order.length + " players   ·   5 rounds   ·   $100,000 each",
    );
  if (f.kind === "lot")
    return banner(
      "Draft lottery  /  " + order.length + " players",
      <>
        <em>#{pad(f.seat + 1)}</em> {order[f.seat]}
      </>,
      f.seat ? "Picking order  ·  Round one" : "First overall pick",
    );
  if (f.kind === "countdown")
    return banner(
      "First overall  /  " + order[0],
      <>
        Round one <em>{pad(f.seconds)}</em>
      </>,
      "Highest available pick wins",
    );
  if (f.kind === "round")
    return banner(
      "Round " + f.round + " complete  /  Order reversed",
      <>
        {stats.long} long <em>·</em> {stats.short} short <em>·</em>{" "}
        {stats.rivals} H2H
      </>,
      (stats.most ? "Most wanted  ·  " + stats.most + "     /     " : "") +
        "Round " +
        (f.round + 1) +
        " starts with " +
        picks[f.count].name,
    );
  if (f.kind === "award") {
    const winners = prize?.winners || [];
    return banner(
      "Draft awards  /  0" +
        (f.award + 1) +
        "    ·    " +
        (prize?.detail || ""),
      <>
        <Crown /> {f.title}
      </>,
      winners.join(" · ").length > 40 || winners.length > 4
        ? winners.length + " winners highlighted in gold"
        : winners.join("   ·   ") || "No winner this year",
    );
  }
  if (f.kind === "final")
    return banner(
      "All five rounds complete",
      <>
        Draft <em>complete</em>
      </>,
      total +
        " picks  ·  " +
        games +
        " rivalries  ·  " +
        (picks.length - total) +
        " open slots",
    );
  const revealed = f.shown > f.index;
  return (
    <div className="br-stage">
      <div className="br-owner">
        <div className="br-tag">
          Pick {pad(f.index + 1)} <span>/ {picks.length}</span>
        </div>
        <strong
          title={event.name}
          className={event.name.length > 9 ? "br-longname" : ""}
        >
          {event.name}
        </strong>
        <div className="br-sub">
          {!revealed
            ? "Round " + event.round
            : !event.pick
              ? "Cash reserve"
              : f.phase === "board"
                ? "Position locked"
                : "Selects"}
        </div>
      </div>
      <div className="br-main" key={revealed ? "chosen" : f.phase}>
        {revealed ? (
          c.ticker ? (
            <>
              <div className="br-ticker">
                <Logo ticker={c.ticker} />
                <strong className={c.ticker.length >= 6 ? "wide" : ""}>
                  {c.ticker}
                </strong>
                <b className={c.side === "Long" ? "bull" : "bear"}>
                  {c.side === "Long" ? "▲" : "▼"} {c.side}
                </b>
              </div>
              <div className="br-company">
                {companies.get(c.ticker) || label(event.pick)}
              </div>
            </>
          ) : (
            <strong>Open slot</strong>
          )
        ) : (
          <strong className={f.phase === "in" ? "br-gold" : ""}>
            {f.phase === "in" ? "The pick is in" : "On the clock"}
          </strong>
        )}
      </div>
      <div className="br-desk">
        {revealed ? (
          <>
            <div className="br-tag">{c.headline}</div>
            {c.rival ? (
              <div className="br-duel">
                <span className={c.side === "Long" ? "bull" : "bear"}>
                  {event.name}
                </span>{" "}
                vs{" "}
                <span className={c.side === "Long" ? "bear" : "bull"}>
                  {c.rival}
                </span>
              </div>
            ) : null}
            <div className="br-sub">
              {c.rival ? "One of you will regret this." : c.line}
            </div>
          </>
        ) : (
          <>
            <div className="br-tag">Draft desk</div>
            <div className="br-sub">
              {f.index === 0
                ? "The first pick of the season."
                : event.name === picks[f.index - 1]?.name
                  ? "Back to back at the turn."
                  : f.phase === "in"
                    ? "Selection confirmed."
                    : f.index % order.length === 0
                      ? "The order flips."
                      : "Next available choice on the list."}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Board({ draft, f, prize }) {
  const { order } = draft;
  const rows = useMemo(
    () =>
      order.map((name) =>
        draft.picks.flatMap((e, i) => (e.name === name ? [{ ...e, i }] : [])),
      ),
    [draft],
  );
  const half = Math.ceil(order.length / 2);
  const current = draft.picks[f.index];
  const next = f.kind === "pick" ? draft.picks[f.index + 1]?.name : null;
  const names =
    f.kind === "intro"
      ? order.slice().sort((a, b) => a.localeCompare(b))
      : order;
  return (
    <div
      className="br-boards"
      style={{ "--half": half, "--count": order.length }}
    >
      {[0, half].map((offset) =>
        offset < names.length ? (
          <div key={offset} className="br-sheet">
            <div className="br-row br-cols">
              <span>{f.kind === "intro" ? "Players" : "Draft order"}</span>
              {[1, 2, 3, 4, 5].map((r) => (
                <span
                  className={r === current?.round ? "br-active" : ""}
                  key={r}
                >
                  R{r} {r % 2 ? "↓" : "↑"}
                </span>
              ))}
            </div>
            {names.slice(offset, offset + half).map((name, k) => {
              const seat = offset + k;
              const hidden = f.kind === "lot" && seat < f.seat;
              const focus =
                name === current?.name ||
                f.seat === seat ||
                prize?.winners.includes(name);
              return (
                <div
                  key={seat}
                  className={
                    "br-row br-team" +
                    (focus ? " focus" : name === next ? " next" : "")
                  }
                >
                  <span className="br-teamname">
                    <i>{f.kind === "intro" ? "·" : pad(seat + 1)}</i>
                    <b title={hidden ? "" : name}>{hidden ? "—" : name}</b>
                  </span>
                  {rows[seat].map(({ pick, i, round }) => {
                    const placed = i < f.placed;
                    return (
                      <span
                        key={round}
                        className={
                          "br-cell" +
                          (placed
                            ? pick
                              ? pick.startsWith("-")
                                ? " bear"
                                : " bull"
                              : " cash"
                            : "") +
                          (i === f.index
                            ? placed
                              ? " landed"
                              : " target"
                            : "")
                        }
                        title={placed ? label(pick) : ""}
                      >
                        {placed ? (
                          pick ? (
                            <b
                              className={
                                symbol(pick).length >= 5 ? "tight" : ""
                              }
                            >
                              <i>{pick.startsWith("-") ? "▼" : "▲"}</i>
                              {symbol(pick)}
                            </b>
                          ) : (
                            "OPEN"
                          )
                        ) : i === f.index ? (
                          "◆"
                        ) : (
                          "·"
                        )}
                      </span>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ) : null,
      )}
    </div>
  );
}

export default function Broadcast({
  s,
  catalog = [],
  live = false,
  close,
  demo = false,
  clock,
  initialSound = false,
}) {
  const { draft, highlights } = s;
  const show = useMemo(() => timeline(draft), [draft]);
  const info = useMemo(
    () => insights(draft, highlights?.demand, highlights?.heartbreak),
    [draft, highlights],
  );
  const companies = useMemo(
    () => new Map(catalog.map(([t, n]) => [t, n])),
    [catalog],
  );
  const [sound, setSound] = useState(initialSound);
  const [full, setFull] = useState(!!document.fullscreenElement);
  const [started, start] = useState(!demo);
  const [running, run] = useState(!demo);
  const [speed, rate] = useState(live ? 1 : 4);
  const [elapsed, display] = useState(() =>
    live ? Math.max(0, Date.now() + clock.current - REVEAL) : 0,
  );
  const pos = useRef(elapsed),
    last = useRef(0);
  const f = frame(show, elapsed);
  const over = elapsed >= show.duration;
  const prize = f.kind === "award" ? highlights?.awards[f.award] : null;
  const chapters = show.scenes.filter(
    (c) =>
      c.kind === "intro" ||
      (c.kind === "pick" && c.index % draft.order.length === 0) ||
      c.award === 0 ||
      c.kind === "final",
  );
  const picks = show.scenes.filter((c) => c.kind === "pick");
  function seek(value) {
    pos.current = Math.min(show.duration, Math.max(0, value));
    last.current = performance.now();
    display(pos.current);
  }
  function skip(delta) {
    const target =
      delta > 0
        ? picks.find((p) => p.start > pos.current)
        : picks.findLast((p) => p.start < pos.current - 350);
    seek(target?.start ?? (delta > 0 ? chapters.at(-1).start : 0));
  }
  useEffect(() => {
    if (!running || over) return;
    last.current = performance.now();
    const tick = () => {
      const now = performance.now();
      const value = live
        ? Date.now() + clock.current - REVEAL
        : pos.current + (now - last.current) * speed;
      last.current = now;
      pos.current = Math.max(0, Math.min(show.duration, value));
      display(pos.current);
    };
    const id = setInterval(tick, live ? 90 : 50);
    return () => clearInterval(id);
  }, [running, live, speed, over, show.duration, clock]);
  const cue = cueFor(f, info.cards[f.index]?.rival);
  const signal =
    f.start + "-" + f.phase + (f.phase === "countdown" ? f.seconds : "");
  useEffect(() => {
    if (started && sound && (running || live) && !over) playCue(cue);
  }, [signal, sound, started]);
  useEffect(() => {
    const change = () => setFull(!!document.fullscreenElement);
    const root = document.getElementById("root");
    root.inert = true;
    document.addEventListener("fullscreenchange", change);
    return () => {
      root.inert = false;
      document.removeEventListener("fullscreenchange", change);
    };
  }, []);
  function toggleSound() {
    if (sound) setSound(false);
    else enableSound().then(setSound);
  }
  function begin(audio) {
    if (audio) enableSound().then(setSound);
    start(true);
    run(true);
  }
  const waiting = draft.picks
    .slice(f.kind === "pick" ? f.index + 1 : f.count)
    .slice(0, 3);
  const queue = f.kind === "pick" || f.kind === "round";
  return createPortal(
    <div
      className={"broadcast " + (started ? "playing" : "ready")}
      data-phase={f.phase}
    >
      <div className="br-head" inert={!started ? "" : undefined}>
        <div className="br-brand">
          <Crown />
          <span>
            Portfolio <em>Royale</em>
          </span>
          <i>2027</i>
        </div>
        <div className="br-status">
          <b className={live ? "live" : ""}>
            ● {demo ? "Simulation" : live ? "Live" : "Replay"}
          </b>
          <span>
            {f.round
              ? "Round " + pad(f.round) + " / 05"
              : draft.order.length + " players"}
          </span>
        </div>
        <div className="br-tools">
          {started && (
            <button aria-pressed={sound} onClick={toggleSound}>
              {sound ? "Sound on" : "Sound off"}
            </button>
          )}
          {document.fullscreenEnabled && (
            <button
              onClick={() => {
                (full
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen()
                ).catch(() => {});
              }}
            >
              {full ? "Exit full" : "Fullscreen"}
            </button>
          )}
          {!live &&
            (demo ? (
              <a href="/2027">League</a>
            ) : (
              <button onClick={close}>Standings</button>
            ))}
        </div>
      </div>
      <div className="br-hero" key={String(started)}>
        <div className="br-fan" />
        <div className="br-fan right" />
        <div className="br-content" key={f.start} aria-live="polite">
          <Hero {...{ draft, f, info, companies, prize }} />
        </div>
        <div className="br-rail">
          <i style={{ transform: "scaleX(" + (1 - f.ms / f.length) + ")" }} />
        </div>
      </div>
      <Board {...{ draft, f, prize }} />
      <div className="br-foot">
        <div className="br-queue">
          <strong>
            {!queue ? "Draft night" : waiting.length ? "Up next" : "Final pick"}
          </strong>
          {queue ? (
            waiting.map((p, i) => (
              <span key={i}>
                {i ? "›  " : ""}
                {p.name}
              </span>
            ))
          ) : (
            <span>
              {f.kind === "lot"
                ? "Drawing from last to first"
                : f.kind === "award"
                  ? "Awards ceremony"
                  : f.kind === "final"
                    ? "Standings & extra picks"
                    : "Five rounds  ·  Snake draft"}
            </span>
          )}
        </div>
        <div className="br-key">
          <span className="bull">▲ Long</span>
          <span className="bear">▼ Short</span>
        </div>
        <div className="br-counter">
          {pad(f.placed)} / {draft.picks.length}
          <b>00:{pad(f.seconds)}</b>
        </div>
      </div>
      {!live && started && (
        <div className="br-controls">
          <button
            onClick={() => {
              if (over) seek(0);
              run(over || !running);
            }}
          >
            {over ? "Restart" : running ? "Pause" : "Play"}
          </button>
          <button onClick={() => skip(-1)} aria-label="Previous pick">
            ‹
          </button>
          <button onClick={() => skip(1)} aria-label="Next pick">
            ›
          </button>
          <select
            aria-label="Jump to chapter"
            value={chapters.findLast((c) => c.start <= elapsed).start}
            onChange={(e) => seek(+e.target.value)}
          >
            {chapters.map((c) => (
              <option key={c.start} value={c.start}>
                {c.kind === "intro"
                  ? "Opening"
                  : c.kind === "award"
                    ? "Awards"
                    : c.kind === "final"
                      ? "Finish"
                      : "Round " + c.round}
              </option>
            ))}
          </select>
          <input
            aria-label="Replay position"
            type="range"
            min="0"
            max={show.duration}
            step="100"
            value={Math.floor(elapsed / 100) * 100}
            onChange={(e) => seek(+e.target.value)}
          />
          <span>
            {time(elapsed)} / {time(show.duration)}
          </span>
          <select
            aria-label="Playback speed"
            value={speed}
            onChange={(e) => rate(+e.target.value)}
          >
            {[1, 2, 4, 8].map((x) => (
              <option key={x} value={x}>
                {x}×
              </option>
            ))}
          </select>
        </div>
      )}
      {!started && (
        <div className="br-gate">
          <div>
            <Crown />
            <div className="br-tag">2027 / Draft rehearsal</div>
            <strong>Draft night</strong>
            <p>20 fictional players · 100 turns · 5 rounds</p>
            <div>
              <button onClick={() => begin(true)}>▶ Play with sound</button>
              <button onClick={() => begin(false)}>Watch muted</button>
            </div>
            <small>Starts at 4× speed · Switch to 1× for live timing</small>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
