"""Cuts every logo file from brand/tillvora-original.png. Needs: pip install pillow numpy opencv-python-headless
The registered sign is left out: it may be shown only after the trade mark is registered."""
import cv2, numpy as np
from PIL import Image, ImageDraw
src = np.array(Image.open("brand/tillvora-original.png").convert("RGB"))
m = np.zeros(src.shape[:2], np.uint8); cv2.circle(m, (1080, 741), 18, 255, -1)
clean = Image.fromarray(cv2.inpaint(src, m, 5, cv2.INPAINT_TELEA))
def rounded(im, n):
    im = im.resize((n, n), Image.LANCZOS).convert("RGBA"); k = Image.new("L", (n * 4,) * 2)
    ImageDraw.Draw(k).rounded_rectangle((0, 0, n * 4 - 1, n * 4 - 1), n * .8, 255); im.putalpha(k.resize((n, n), Image.LANCZOS)); return im
sq = np.array(clean.crop((310, 206, 940, 836)))  # the mark on its own background; the wordmark below is replaced by that background
row = cv2.GaussianBlur(sq[522:525].mean(0, keepdims=True).astype(np.float32), (101, 1), 0); sq[525:] = np.clip(row, 0, 255)
sq[505:560] = np.where(np.arange(505, 560)[:, None, None] < 520, sq[505:560], cv2.GaussianBlur(sq, (1, 21), 0)[505:560])
big = rounded(Image.fromarray(sq), 1024)
def small(n):  # the cart is unreadable below 48 px, so only the T
    c = clean.crop((350, 314, 894, 722)); d = ImageDraw.Draw(c); d.polygon([(330, 125), (544, 125), (544, 408), (228, 408), (262, 360), (285, 300)], fill=(17, 9, 44))
    keep = np.array(clean.crop((350, 314, 894, 722))); arr = np.array(c); yy, xx = np.mgrid[0:408, 0:544]
    t = (yy < 120) | (xx < 336 - (yy - 118) * .305); arr[t] = keep[t]
    s = 580; o = Image.new("RGB", (s, s), (12, 9, 38)); o.paste(Image.fromarray(arr), (18, 86)); o = o.resize((n, n), Image.LANCZOS).convert("RGBA")
    k = Image.new("L", (n * 8,) * 2); ImageDraw.Draw(k).rounded_rectangle((0, 0, n * 8 - 1, n * 8 - 1), n * 1.6, 255); o.putalpha(k.resize((n, n), Image.LANCZOS)); return o
r = lambda n: small(n) if n < 48 else big.resize((n, n), Image.LANCZOS)
I = "tillvora-pos/src-tauri/icons/"; P = "tillvora-commerce/apps/storefront/public/"
r(32).save(I + "32x32.png"); r(128).save(I + "128x128.png"); r(256).save(I + "128x128@2x.png"); r(512).save(I + "icon.png")
sizes = [16, 24, 32, 48, 64, 128, 256]; ims = [r(n) for n in sizes]; ims[-1].save(I + "icon.ico", sizes=[(n, n) for n in sizes], append_images=ims[:-1])
# The phone app of the admin: a plain square, and one with room for round masks
q = cv2.copyMakeBorder(sq, 130, 130, 130, 130, cv2.BORDER_REPLICATE); e = cv2.GaussianBlur(q, (0, 0), 40); m2 = np.zeros(q.shape[:2], np.float32); m2[150:-150, 150:-150] = 1; m2 = cv2.GaussianBlur(m2, (0, 0), 9)[..., None]
r(192).save(P + "admin-192.png"); r(512).save(P + "admin-512.png"); Image.fromarray((q * m2 + e * (1 - m2)).astype(np.uint8)).resize((512, 512), Image.LANCZOS).save(P + "admin-mask-512.png")
r(256).save("tillvora-pos/public/branding/tillvora-icon.png"); r(192).save(P + "logo.png"); r(32).save(P + "favicon.png"); r(180).save(P + "apple-touch-icon.png")
clean.crop((0, 300, 1254, 958)).resize((1200, 630), Image.LANCZOS).save(P + "img/og.png")
clean.crop((150, 300, 1104, 950)).resize((954, 650)).save("brand/tillvora-lockup.png")
