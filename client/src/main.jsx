import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppAlerts } from "./components/AppAlerts.jsx";
import App from "./App.jsx";
import "./index.css";

createRoot(document.getElementById("root")).render(
    <StrictMode>
        <App />
        <AppAlerts />
    </StrictMode>
);
