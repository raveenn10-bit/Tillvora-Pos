/**
 * Counts visits without knowing who. No cookie, no stored number, no address kept: each event only adds one to today's total.
 * People whose browser asks not to be tracked are not counted at all.
 */
type What = "visit" | "pricing" | "demo" | "whatsapp" | "checkout";
const from = (): string | null => {
  const q = new URLSearchParams(location.search).get("utm_source")?.toLowerCase() ?? ""; let h = ""; try { h = new URL(document.referrer).host; } catch { /* typed or opened from an app */ }
  if (h === location.host) return null; // moving around inside the website is not a new visit
  const x = `${h} ${q}`; for (const [k, r] of [["chatgpt", /chatgpt|openai/], ["perplexity", /perplexity/], ["gemini", /gemini|bard\.google/], ["copilot", /copilot/], ["claude", /claude\.ai/], ["google", /(^|\.)google\./], ["bing", /bing\./], ["duckduckgo", /duckduckgo/], ["facebook", /facebook|fb\.com|fb\.me/], ["instagram", /instagram/], ["tiktok", /tiktok/], ["youtube", /youtu/], ["whatsapp", /whatsapp|wa\.me/]] as [string, RegExp][]) if (r.test(x)) return k;
  return h ? "other" : "direct";
};
const say = (what: What, lang: string, source = "") => { try { void fetch("/api/seen", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ what, lang, source }), keepalive: true }).catch(() => {}); } catch { /* counting never gets in the way */ } };
let first = true;
export function track(path: string, lang: string) {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  // Search engines draw the page too. They are not visitors, and robots.txt keeps them off /api/
  if (/bot|crawl|spider|lighthouse|headless|Google-InspectionTool/i.test(n.userAgent) || n.webdriver || n.globalPrivacyControl || n.doNotTrack === "1") return;
  if (first) { first = false; const s = from(); if (s) say("visit", lang, s); if (path === "/pricing") say("pricing", lang); if (path === "/checkout") say("checkout", lang); }
  const click = (e: MouseEvent) => { const a = (e.target as Element).closest?.("a"); if (!a) return; if (/^\/(si\/)?demo$/.test(a.pathname) && a.host === location.host) say("demo", lang); else if (a.host === "wa.me") say("whatsapp", lang); };
  addEventListener("click", click); return () => removeEventListener("click", click);
}
