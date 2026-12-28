"""Website pictures from the media pack and the program's own screens.
python3 tools/make-web-media.py <media pack folder>   (screens come from: npx playwright test -c tests/capture/config.ts)"""
import sys, glob, os
from PIL import Image
M = sys.argv[1]; OUT = "tillvora-commerce/apps/storefront/public/img/"; os.makedirs(OUT, exist_ok=True)
def put(src, name, widths, q=80, box=None, avif=False):
    im = Image.open(src).convert("RGB")
    if box: im = im.crop(box)
    for w in widths:
        i = im if im.width <= w else im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        i.save(f"{OUT}{name}-{w}.webp", quality=q, method=5)
        if avif: i.save(f"{OUT}{name}-{w}.avif", quality=62, speed=5)
for f in glob.glob("tillvora-pos/test-results/site/*.png"): put(f, "app-" + os.path.basename(f)[:-4], [720, 1366, 2048], 82)
for n in ("setup", "store", "owner"): put(f"tillvora-pos/test-results/site/{n}.png", f"app-{n}-c", [480, 960], 84, box=(350, 126, 1700, 1026))
put(f"{M}/02-hero/hero-01-dark-studio-pos-desktop-2560x1440.png", "hero", [900, 1500, 2200], 82, avif=True)
put(f"{M}/02-hero/hero-01-dark-studio-pos-desktop-2560x1440.png", "hero-m", [500, 900], 82, box=(740, 160, 2460, 1330), avif=True)
put(f"{M}/02-hero/hero-03-srilankan-retail-checkout-desktop-2560x1440.png", "counter", [800, 1600], 76)
for n, s in {"grocery": "01-grocery-store", "food-city": "02-supermarket-food-city", "hardware": "03-hardware-store", "paint": "04-paint-shop", "books": "06-communication-photocopy-centre", "pharmacy": "07-pharmacy", "electronics": "08-electronics-mobile-shop", "wholesale": "09-wholesale-distributor", "fashion": "10-fashion-clothing-store", "spare-parts": "11-vehicle-spare-parts-shop"}.items(): put(f"{M}/03-industries/{s}-1600x1200.png", "shop-" + n, [480, 960, 1600], 72)
put(f"{M}/06-printing-animation/frame-01-printer-waiting.png", "printer", [600, 1200], 82)
for n, s in {"label-printer": "09-barcode-label-printer", "scanner": "03-usb-barcode-scanner", "printer58": "01-thermal-printer-58mm", "drawer": "05-cash-drawer"}.items(): put(f"{M}/04-pos-hardware/{s}-studio.png", "hw-" + n, [400, 800], 80)
for n, s in {"db": "02-local-database-storage", "bill": "01-pos-operating-offline", "print": "10-receipt-printing", "backup": "03-local-backup", "usb": "04-external-usb-backup"}.items(): put(f"{M}/10-offline-security/{s}-1600x1200.png", "off-" + n, [400, 800], 78)
for n, s in {"1": "01-online-software-purchase", "2": "02-windows-installer-download", "3": "03-software-licence-activation", "4": "04-offline-billing-receipt-printing"}.items(): put(f"{M}/12-installation/{s}-1600x1200.png", "step-" + n, [400, 800], 78)
P = f"{M}/11-harsh-apex-portfolio"; D = {"frency": "frency-world-pos", "apple": "apple-vision-pos", "paintzone": "paintzone-pos-erp", "sanjeewa": "sanjeewa-distribution-erp"}
for n, d in D.items(): put(f"{P}/{d}/{d}-original-logo.png", f"work-{n}-logo", [320], 86)
put(f"{P}/{D['sanjeewa']}/sanjeewa-erp-login-desktop-monitor-mockup.png", "work-sanjeewa", [600, 1200], 80)
for n in ("frency", "apple", "paintzone"): put(f"{P}/{D[n]}/{D[n]}-industry-environment-1600x1200.png", f"work-{n}", [600, 1200], 72)
