import { renderToString } from "react-dom/server";
import { ROUTES, Site } from "./site";
export { ROUTES };
export const render = (lang: "en" | "si", path: string) => renderToString(<Site lang={lang} path={path} />);
