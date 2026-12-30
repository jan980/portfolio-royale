import { WINDOWS, activeWindow, issueDate, label } from "./rules.js";
import { displayDate, money } from "./presentation.js";

export function reshuffleNews(now, trades) {
  const date = issueDate(now);
  const open = activeWindow(now);
  if (open?.reminder === date) {
    return {
      title: "Reshuffle open",
      summary:
        "Change up to five positions by Friday, " +
        displayDate(open.date) +
        " at 13:00 Berlin time. Skip it to keep your portfolio.",
      reminder: true,
    };
  }
  const closed = WINDOWS.find((w) => w.report === date);
  if (!closed) return null;
  const title = "Transfer report · " + displayDate(closed.date);
  const swaps = trades?.[closed.date];
  if (!swaps) return { title, summary: "Waiting for Friday’s closing prices." };
  if (!swaps.length)
    return { title, summary: "Everyone held their positions." };

  const groups = new Map();
  for (const { name, from, pick, value } of swaps) {
    if (!groups.has(name)) groups.set(name, []);
    groups
      .get(name)
      .push(label(from) + " → " + label(pick) + " (" + money(value) + ")");
  }
  return {
    title,
    summary:
      swaps.length +
      " " +
      (swaps.length === 1 ? "swap" : "swaps") +
      " across " +
      groups.size +
      " " +
      (groups.size === 1 ? "portfolio" : "portfolios") +
      ".",
    lines: [...groups].map(([name, moves]) => name + " · " + moves.join(" / ")),
  };
}
