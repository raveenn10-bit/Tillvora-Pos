"""The guide video, from the steps filmed by tillvora-pos/tests/capture/guide.spec.ts. Run from the repository root.
python3 tools/make-guide-video.py [buy] [stills]   "buy" is the film from tillvora-commerce/tests/capture/buy.spec.ts
   Needs Chrome, ffmpeg and: pip install opencv-python-headless numpy"""
import base64, json, math, pathlib, subprocess, sys, wave
import cv2, numpy as np
BUY = "buy" in sys.argv
R = pathlib.Path("tillvora-commerce/test-film" if BUY else "tillvora-pos/test-results/guide"); T = pathlib.Path("/tmp/buy-video" if BUY else "/tmp/guide-video"); T.mkdir(exist_ok=True); OUT = pathlib.Path(f"release/guides/TILLVORA-{'How-To-Buy' if BUY else 'Guide'}-Video-Sinhala.mp4")
B = json.loads((R / "beats.json").read_text()); W, H, AH, FPS = 1920, 1080, 930, 30
CH = ["", "පළමු වතාවේ සැකසීම", "භාණ්ඩ එකතු කිරීම", "බිල් කිරීම", "ණයට දීම", "බඩු ලැබුණාම", "වාර්තා බැලීම", "උපස්ථ ගැනීම", "සක්‍රිය කිරීම"]
if BUY: CH = ["", "පැකේජය තෝරන්න", "විස්තර දෙන්න", "ගෙවන්න", "බාගන්න", "බලපත්‍රය එන email එක", "ස්ථාපනය කරන්න", "සක්‍රිය කරන්න"]
f = pathlib.Path("tillvora-commerce/node_modules"); b64 = lambda p: base64.b64encode(pathlib.Path(p).read_bytes()).decode(); img = pathlib.Path("tillvora-commerce/apps/storefront/public")
CSS = "".join(f"@font-face{{font-family:S;font-weight:{w};src:url(data:font/woff2;base64,{b64(f / f'@fontsource/noto-sans-sinhala/files/noto-sans-sinhala-sinhala-{w}-normal.woff2')})}}" for w in (400, 700)) + f"@font-face{{font-family:M;font-weight:200 800;src:url(data:font/woff2;base64,{b64(f / '@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2')})}}*{{box-sizing:border-box;margin:0}}body{{font-family:M,S;color:#fff}}"
def shoot(jobs):
    """HTML pieces to pictures, all in one browser."""
    j = T / "jobs.json"; j.write_text(json.dumps(jobs))
    js = T / "shoot.mjs"; js.write_text("import{createRequire}from'node:module';import{readFileSync}from'node:fs';const{chromium}=createRequire(process.argv[2])('@playwright/test');const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'}),p=await b.newPage();for(const[f,w,h,c,x]of JSON.parse(readFileSync(process.argv[3]))){await p.setViewportSize({width:w,height:h});await p.setContent(c);await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:f,omitBackground:x})}await b.close()")
    subprocess.run(["node", js, str(pathlib.Path("tillvora-commerce").resolve()) + "/", j], check=True)
page = lambda s, body: f"<!doctype html><html lang=si><meta charset=utf-8><style>{CSS}{s}</style>{body}"
bar = lambda c, t: page("body{width:1920px;height:150px;background:#0b1220;display:flex;align-items:center;gap:36px;padding:0 48px}i{font-style:normal;flex:none;font-weight:700;font-size:28px;background:#3155ff;border-radius:10px;padding:10px 20px;line-height:1.4}p{font-size:44px;font-weight:700;line-height:1.4}.l{font-size:38px}", f"<i>{c}. {CH[c]}</i><p class={'l' if len(t) > 58 else ''}>{t}</p>")
logo = f"<img src='data:image/png;base64,{b64(img / 'logo.png')}' width=120 style='border-radius:26px'>"
card = lambda body: page("body{width:1920px;height:1080px;background:radial-gradient(1200px 800px at 78% 40%,#1b2f6b,#0b1220 70%);padding:0 150px;display:flex;flex-direction:column;justify-content:center;gap:30px}h1{font-size:92px;line-height:1.35}h2{font-size:46px;font-weight:400;color:#c3cee0;line-height:1.5}b.n{font-size:170px;line-height:1;color:#6f88ff}ol{font-size:46px;line-height:1.55;padding-left:1.2em;width:900px}li{margin:14px 0}.pic{position:absolute;right:140px;top:250px;width:640px;border-radius:26px}", body)
pic = f"<img class=pic src='data:image/webp;base64,{b64(img / 'img/step-2-800.webp')}'>"
CARDS = {"intro": (4.2, card(f"{logo}<h1>TILLVORA POS<br>භාවිත කරන හැටි</h1><h2>මුල් සැකසුමේ සිට දිනපතා බිල්පත දක්වා, පියවර 8කින්</h2>")),
 "install": (8.5, card(f"{pic}<h1 style='font-size:68px'>මුලින්ම ස්ථාපනය කරන්න</h1><ol><li>වෙබ් අඩවියේ ගිණුමෙන් <b>TILLVORA-POS-Setup.exe</b> බාගන්න</li><li>එය දෙවරක් ඔබා Yes ඔබන්න</li><li>Start මෙනුවෙන් <b>TillvoraPOS</b> විවෘත කරන්න</li></ol>")),
 "end": (6.5, card(f"{logo}<h1 style='font-size:76px'>දැන් ඔබට බිල් කරන්න පුළුවන්</h1><h2>උදව් ඕන නම් WhatsApp 077 066 3154<br>pos.harshapex.com.lk/guide</h2>")),
 **{f"c{i}": (1.9, card(f"<b class=n>{i}</b><h1>{CH[i]}</h1>")) for i in range(1, len(CH))}}
if BUY:
    CARDS["intro"] = (4.6, card(f"{logo}<h1 style='font-size:78px'>TILLVORA POS<br>මිලදී ගෙන සක්‍රිය කරන හැටි</h1><h2>පියවර 7කින්. මෙහි ඇති නම, ඇණවුම සහ මිල උදාහරණ පමණයි.</h2>")); del CARDS["install"]
    CARDS["pay"] = (13, card("<h1 style='font-size:64px'>Payments.lk ගෙවීම් පිටුව විවෘත වෙනවා</h1><ol style='width:1500px'><li>මුදල හරිද බලන්න</li><li>කාඩ් විස්තර දාන්නේ එතන විතරයි. අපිට කාඩ් අංකය පේන්නේ නැහැ</li><li>බැංකුව OTP එකක් ඇසුවොත් එය දාන්න</li><li>ඉවර වුණාම අපේ පිටුවට ඉබේම එනවා. එතකන් පිටුව වහන්න එපා</li></ol><h2 style='color:#ffd479'>කාඩ් අංකය හෝ OTP එක phone එකෙන් කිසිවෙකුට දෙන්න එපා.</h2>"))
    CARDS["setup"] = (8, card(f"{pic}<h1 style='font-size:62px'>පරිගණකයේ ස්ථාපනය කරන්න</h1><ol><li><b>TILLVORA-POS-Setup.exe</b> දෙවරක් ඔබන්න</li><li><b>Yes</b> ඔබා පියවර අනුගමනය කරන්න</li><li>කඩයේ නම දමා සකසන්න</li></ol>"))
    CARDS["smart"] = (10, page("body{width:1920px;height:1080px;background:#e9eef7;color:#0b1220;padding:44px 60px;text-align:center}h1{font-size:62px;line-height:1.4}p{font-size:40px;line-height:1.5;margin-top:4px}img{width:1330px;margin-top:14px}", f"<h1>මේ නිල් පණිවිඩය ආවොත් බය වෙන්න එපා</h1><p>ඔබේ ගිණුමෙන් බාගත් ගොනුව නම් <b>1. More info</b>, <b>2. Run anyway</b> ඔබන්න</p><img src='data:image/webp;base64,{b64(img / 'img/app-buy-smart-2048.webp')}'>"))
    CARDS["end"] = (6.5, card(f"{logo}<h1 style='font-size:76px'>දැන් බිල් කරන්න පටන් ගන්න</h1><h2>උදව් ඕන නම් WhatsApp 077 066 3154<br>pos.harshapex.com.lk/how-to-buy</h2>"))
caps = {}; last = ""; lc = 0
for b in B:
    if b.get("card"): continue
    if b["cap"] or b["ch"] != lc: last = b["cap"] or CH[b["ch"]]; lc = b["ch"]
    b["shown"] = (b["ch"], last); caps[b["shown"]] = None
jobs = []
for i, k in enumerate(caps): caps[k] = str(T / f"bar{i}.png"); jobs.append([caps[k], W, 150, bar(*k), False])
for k, (_, h) in CARDS.items(): jobs.append([str(T / f"{k}.png"), W, H, h, False])
jobs.append([str(T / "cur.png"), 60, 72, "<style>body{margin:0}</style><svg width=60 height=72 viewBox='0 0 30 36'><path d='M4 3v23l6-5.5 4 9.500 4.500-2-4-9H23z' fill='#fff' stroke='#0b1220' stroke-width='2.2' stroke-linejoin='round'/></svg>".replace("9.500", "9.5").replace("4.500", "4.5"), True])
shoot(jobs); caps = {k: cv2.imread(v) for k, v in caps.items()}; cards = {k: cv2.imread(str(T / f"{k}.png")) for k in CARDS}; cur = cv2.imread(str(T / "cur.png"), cv2.IMREAD_UNCHANGED)
ease = lambda t: 0 if t <= 0 else 1 if t >= 1 else t * t * (3 - 2 * t)
cache = {}
def src(n):
    if n not in cache:
        if len(cache) > 14: cache.pop(next(iter(cache)))
        cache[n] = cv2.imread(str(R / n))
    return cache[n]
def view(im, cam):
    z, cx, cy = cam; s = 0.75 * z; vw, vh = W / s / 2, AH / s / 2; x = min(max(cx * 2, vw), 2560 - vw); y = min(max(cy * 2, vh), 1240 - vh)
    M = np.float32([[s, 0, W / 2 - s * x], [0, s, AH / 2 - s * y]]); return cv2.warpAffine(im, M, (W, AH), flags=cv2.INTER_LINEAR), M
def put(fr, a, x, y):
    x, y = int(x), int(y); h, w = a.shape[:2]; x0, y0 = max(x, 0), max(y, 0); x1, y1 = min(x + w, W), min(y + h, AH)
    if x1 <= x0 or y1 <= y0: return
    s = a[y0 - y:y1 - y, x0 - x:x1 - x].astype(np.uint16); al = s[..., 3:]; d = fr[y0:y1, x0:x1]; d[:] = ((s[..., :3] * al + d * (255 - al)) // 255).astype(np.uint8)
# The plan: every beat with its times
plan, clicks, t, prev, ch, pos = [], [], 0.0, (1, 640, 310), 0, (900, 330)
def add(kind, d, **k):
    global t
    plan.append(dict(kind=kind, t=t, d=d, **k)); t += d
add("card", CARDS["intro"][0], n="intro"); BUY or add("card", CARDS["install"][0], n="install")
for i, b in enumerate(B):
    if b["ch"] != ch: ch = b["ch"]; add("card", CARDS[f"c{ch}"][0], n=f"c{ch}"); prev = (1, 640, 310)
    if b.get("card"): add("card", CARDS[b["card"]][0], n=b["card"]); continue
    move = 0.6 if b["x"] >= 0 else 0.2; act = move + (0.28 if b["click"] else 0); typed = max(0, len(b["to"]) - 1) * 0.13
    need = 1.3 + len(b["cap"]) * 0.062 if b["cap"] else 1.3
    if i + 1 < len(B) and not B[i + 1].get("card") and not B[i + 1]["cap"] and B[i + 1]["ch"] == ch: need *= .75
    cam = (b["zoom"], b["cx"], b["cy"]) if b["zoom"] > 1 else (1, 640, 310); p = (b["x"], b["y"]) if b["x"] >= 0 else pos
    d = max(need, act + typed + 0.9) + b["hold"]
    if b["click"]: clicks.append(t + move + .05)
    add("beat", round(d * FPS) / FPS, b=b, cam0=prev, cam=cam, p0=pos, p=p, act=act, move=move); prev, pos = cam, p
add("card", CARDS["end"][0], n="end"); total = t; print(f"{len(plan)} parts, {total:.1f} s")
def frame(q, u):
    if q["kind"] == "card":
        fr = cards[q["n"]]; a = min(1, u / .3, (q["d"] - u) / .25) if q["n"] not in ("intro", "end") else min(1, u / .5 if q["n"] == "end" else 1, 1)
        return fr if a >= 1 else cv2.convertScaleAbs(fr, alpha=max(a, 0))
    b, k = q["b"], ease(u / .7); z = math.exp(math.log(q["cam0"][0]) * (1 - k) + math.log(q["cam"][0]) * k); cam = (z, *[q["cam0"][i] * (1 - k) + q["cam"][i] * k for i in (1, 2)])
    v = u - q["act"]; im = src(b["from"])
    if v >= 0 and b["to"]:
        n = min(int(v / .13), len(b["to"]) - 1); im = src(b["to"][n])
        if len(b["to"]) == 1 and v < .13: im = cv2.addWeighted(src(b["from"]), 1 - v / .13, im, v / .13, 0)
    app, M = view(im, cam); m = ease(u / q["move"]); x, y = [(q["p0"][i] * (1 - m) + q["p"][i] * m) * 2 for i in (0, 1)]; sx, sy = M[0, 0] * x + M[0, 2], M[1, 1] * y + M[1, 2]
    c = u - q["move"]
    if b["click"] and 0 <= c < .4:
        o = app.copy(); cv2.circle(o, (int(sx), int(sy)), int(14 + 70 * ease(c / .4)), (255, 85, 49), 6, cv2.LINE_AA); a = 1 - c / .4; app = cv2.addWeighted(o, a, app, 1 - a, 0)
    put(app, cur, sx - 8, sy - 6); fr = np.empty((H, W, 3), np.uint8); fr[:AH] = app; fr[AH:] = caps[b["shown"]]; fr[AH:AH + 6] = (58, 38, 26); fr[AH:AH + 6, :int(W * (q["t"] + u) / total)] = (129, 185, 22); return fr
if "stills" in sys.argv:
    pick = [q for q in plan if q["kind"] == "beat"][::5]; ims = [*[cards[k] for k in ("intro", "install", "pay", "setup", "c3", "end") if k in cards]] + [frame(q, q["d"] - .05) for q in pick]
    ims = [cv2.resize(i, (640, 360), interpolation=cv2.INTER_AREA) for i in ims]; ims += [np.zeros_like(ims[0])] * (-len(ims) % 3); cv2.imwrite(str(T / "stills.png"), np.vstack([np.hstack(ims[i:i + 3]) for i in range(0, len(ims), 3)])); sys.exit()
# Soft music made here, and a small click when the pointer presses
SR = 44100; n = int(total * SR) + SR; mix = np.zeros(n)
def note(at, midi, d, g):
    i = int(at * SR)
    if i >= n: return
    x = np.arange(int(d * SR)) / SR; fq = 440 * 2 ** ((midi - 69) / 12); s = (np.sin(2 * np.pi * fq * x) + .25 * np.sin(4 * np.pi * fq * x) * np.exp(-3 * x)) * np.exp(-2.2 * x) * np.minimum(1, x / .012) * np.minimum(1, (d - x) / .05); e = min(n, i + len(s)); mix[i:e] += g * s[:e - i]
beat, chords, k = 60 / 80, [(48, 55, 64, 67, 71), (45, 52, 60, 64, 67), (41, 48, 57, 60, 64), (43, 50, 59, 62, 69)], 0
while k * beat * 4 < total:
    c = chords[k % 4]; at = k * beat * 4; note(at, c[0], 3.4, .5); note(at + .01, c[1], 3, .22)
    for j, m in enumerate((2, 3, 4, 3, 2, 4, 3, 2)): note(at + j * beat / 2, c[m] + (12 if (k // 4) % 2 and j % 4 == 2 else 0), 1.5, .2)
    k += 1
mix /= np.abs(mix).max(); mix *= .13 * np.clip(np.arange(n) / SR / 2, 0, 1) * np.clip((total - np.arange(n) / SR) / 3, 0, 1)
for at in clicks:
    i = int(at * SR); x = np.arange(int(.03 * SR)) / SR; mix[i:i + len(x)] += .16 * np.sin(2 * np.pi * 1700 * x) * np.exp(-190 * x)
with wave.open(str(T / "a.wav"), "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(mix[:int(total * SR)], -1, 1) * 32767).astype("<i2").tobytes())
tmp = T / "v.mp4"; ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", T / "a.wav", "-vf", "format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-shortest", tmp], stdin=subprocess.PIPE)
i = 0
for q in plan:
    while i / FPS < q["t"] + q["d"] - 1e-6: ff.stdin.write(frame(q, i / FPS - q["t"]).tobytes()); i += 1
ff.stdin.close(); assert ff.wait() == 0; OUT.write_bytes(tmp.read_bytes()); print(OUT, OUT.stat().st_size, i / FPS)
json.dump([round(q["t"], 1) for q in plan if q["kind"] == "card" and q["n"][0] == "c" and q["n"][1:].isdigit()] + [round(total, 1)], open(T / "chapters.json", "w"))
json.dump([[q["b"]["ch"], q["t"]] for q in plan if q["kind"] == "beat"], open(T / "times.json", "w"))
