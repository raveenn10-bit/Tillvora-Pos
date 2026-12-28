import { renderToString } from "react-dom/server";
import { ROUTES, Site } from "./site";
export { ROUTES };
export const render = (lang: "en" | "si", path: string) => renderToString(<Site lang={lang} path={path} />);
import times from "./guide-times.json";
import { structured } from "./seo";
export const ld = (lang: "en" | "si", path: string, title: string, desc: string) => structured(lang, path, title, desc, times);
