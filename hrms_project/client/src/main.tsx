import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

window.addEventListener(
  "error",
  (event) => {
    if (!event.error) {
      event.stopImmediatePropagation();
      event.preventDefault();
    }
  },
  true
);

window.addEventListener(
  "unhandledrejection",
  (event) => {
    if (!(event.reason instanceof Error)) {
      event.stopImmediatePropagation();
      event.preventDefault();
    }
  },
  true
);

createRoot(document.getElementById("root")!).render(<App />);
