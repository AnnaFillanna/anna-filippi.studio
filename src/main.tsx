import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/oooh-baby/latin-400.css";
import "./styles/globals.scss";
import App from "./App";
import { migrateLegacyLink } from "./routes";
migrateLegacyLink();
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
