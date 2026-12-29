// Lets the admin be installed on a phone. It keeps no orders, customers or keys: without internet it only says so.
const OFF = '<!doctype html><html lang="si"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>TILLVORA Admin</title><body style="margin:0;min-height:100vh;display:grid;place-content:center;gap:16px;padding:24px;text-align:center;background:#0B1220;color:#fff;font:18px/1.6 system-ui"><h1 style="font-size:24px;margin:0">අන්තර්ජාල සම්බන්ධතාවක් නැත</h1><p style="margin:0">සම්බන්ධ වූ පසු නැවත උත්සාහ කරන්න.<br>No internet connection.</p><a href="/admin" style="justify-self:center;background:#3155FF;color:#fff;padding:14px 28px;border-radius:10px;text-decoration:none;font-weight:700">නැවත උත්සාහ කරන්න</a></body></html>';
addEventListener("install", () => self.skipWaiting());
addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
addEventListener("fetch", (e) => { if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => new Response(OFF, { status: 503, headers: { "Content-Type": "text/html;charset=utf-8" } }))); });
// A notification carries no text. The kind is asked for only while this phone is still signed in
const NAMES = { orders: "අලුත් ගෙවූ ඇණවුමක් · New paid order", tickets: "අලුත් ප්‍රශ්නයක් · New question", licenses: "Computer මාරු ඉල්ලීමක් · Computer change request" };
addEventListener("push", (e) => e.waitUntil((async () => {
  let text = "අලුත් දෙයක් ආවා · Something new in your admin";
  try { const r = await fetch(`/api/admin/news?since=${Math.floor(Date.now() / 1000) - 900}`); if (r.ok) { const x = (await r.json()).items[0]; if (x) text = NAMES[x.kind]; } } catch { /* the fixed line will do */ }
  await self.registration.showNotification("TILLVORA Admin", { body: text, icon: "/admin-192.png", tag: "news", renotify: true });
})()));
addEventListener("notificationclick", (e) => { e.notification.close(); e.waitUntil(clients.matchAll({ type: "window" }).then((l) => { const w = l.find((c) => new URL(c.url).pathname.startsWith("/admin")); return w ? w.focus() : clients.openWindow("/admin"); })); });
