import { hydrateRoot } from "react-dom/client";
import "./style.css";
import { Site } from "./site";
// The browser offers installation once, often before the admin screens have loaded
addEventListener("beforeinstallprompt", (e) => { if (location.pathname === "/admin") { e.preventDefault(); (window as any).__install = e; dispatchEvent(new Event("can-install")); } });
const r = document.getElementById("root")!;
hydrateRoot(r, <Site lang={r.dataset.lang as "en" | "si"} path={r.dataset.path!} />);
