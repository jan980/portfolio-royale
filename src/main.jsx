import React from "react";
import ReactDOM from "react-dom/client";
import Archive from "./App.jsx";
import League from "./League.jsx";
import Broadcast from "./Broadcast.jsx";
import demoData from "./demo.json";
function Demo() {
  return <Broadcast s={demoData} catalog={demoData.catalog} demo />;
}
const App =
  location.pathname === "/2027" &&
  new URLSearchParams(location.search).get("demo") === "20"
    ? Demo
    : location.pathname.startsWith("/2026") ||
        (!location.pathname.startsWith("/2027") &&
          Date.now() < Date.parse("2027-01-01T00:00+01:00"))
      ? Archive
      : League;

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
