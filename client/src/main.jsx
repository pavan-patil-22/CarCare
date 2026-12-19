import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import AOS from "aos";
import "aos/dist/aos.css";
import { AppAlerts } from "./components/AppAlerts.jsx";
import App from "./App.jsx";
import "./styles/global.css";
import "./styles/auth.css";

const root = document.getElementById("root");
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (!reducedMotion()) {
    try {
        AOS.init({
            duration: 750,
            easing: "ease-out-cubic",
            once: true,
            offset: 70,
            delay: 0,
            mirror: false,
            anchorPlacement: "top-bottom",
            disable: reducedMotion
        });
        // AOS watches new nodes. Recalculate positions when API results change page height, too.
        const observer = new ResizeObserver(() => AOS.refresh());
        observer.observe(root);
        document.documentElement.classList.add("aos-ready");
        if (import.meta.hot) import.meta.hot.dispose(() => observer.disconnect());
    } catch {
        document.documentElement.classList.remove("aos-ready");
    }
}

createRoot(root).render(
    <StrictMode>
        <App />
        <AppAlerts />
    </StrictMode>
);
