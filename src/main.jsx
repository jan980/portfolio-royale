import React from "react";
import ReactDOM from "react-dom/client";
import Archive from "./App.jsx";
import League from "./League.jsx";
const App =
  location.pathname.startsWith("/2026") ||
  (!location.pathname.startsWith("/2027") &&
    Date.now() < Date.parse("2027-01-01T00:00+01:00"))
    ? Archive
    : League;

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
