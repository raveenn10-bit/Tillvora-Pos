import { hydrateRoot } from "react-dom/client";
import "./style.css";
import { Site } from "./site";
const r = document.getElementById("root")!;
hydrateRoot(r, <Site lang={r.dataset.lang as "en" | "si"} path={r.dataset.path!} />);
