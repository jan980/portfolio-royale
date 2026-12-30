import { symbol } from "../src/lib/rules.js";

// Only aggregates for selected sides and award results leave the server.
// Never include undrafted symbols, individual lists or ranking positions.
export function highlights({ players, draft }) {
  const { order, picks } = draft;
  const entries = order.map((name) => players.find((p) => p.name === name));
  const demand = {};
  const selected = picks.map((e) => e.pick).filter(Boolean);
  for (const pick of selected)
    demand[pick] = entries.filter((p) => p.list.includes(pick)).length;
  const heartbreak = {};
  for (const { name, pick } of picks) {
    if (!pick) continue;
    const count = entries.filter(
      (p) => p.name !== name && p.list[0] === pick,
    ).length;
    if (count) heartbreak[pick] = count;
  }
  const stats = entries.map(({ name, list }) => {
    const own = picks
      .filter((e) => e.name === name && e.pick)
      .map((e) => e.pick);
    const top = list.slice(0, 5);
    const wins = top.filter((t) => own.includes(t)).length;
    const missed = top.filter(
      (t) => !own.includes(t) && selected.includes(t),
    ).length;
    const shorts = own.filter((t) => t.startsWith("-")).length;
    const rivals = own.filter((t) =>
      selected.includes(t.startsWith("-") ? symbol(t) : "-" + t),
    ).length;
    return {
      name,
      scores: [
        own.length - shorts,
        shorts,
        wins,
        missed,
        own.reduce((n, t) => n + demand[t] - 1, 0),
        own.filter((t) => demand[t] === 1).length,
        rivals,
      ],
    };
  });
  const awards = [
    "long positions",
    "short positions",
    "top-five picks won",
    "top-five picks lost",
    "rival requests",
    "uncontested picks",
    "head-to-heads",
  ].map((unit, i) => {
    const best = Math.max(0, ...stats.map((s) => s.scores[i]));
    const winners = stats
      .filter(
        (s) => s.scores[i] === best && best > 0 && (i !== 0 || best === 5),
      )
      .map((s) => s.name);
    return {
      winners,
      detail: winners.length
        ? best + " " + unit
        : i === 0
          ? "Nobody went five for five long"
          : "No qualifying picks",
    };
  });
  return { demand, awards, heartbreak };
}
