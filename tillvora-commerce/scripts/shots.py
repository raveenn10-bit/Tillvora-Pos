"""Turns the desktop end-to-end screenshots into website images. Run after the desktop UI tests."""
from pathlib import Path
from PIL import Image
src, out = Path("../tillvora-pos/test-results/screens"), Path("apps/storefront/public/img")
for a, b in {"04-billing": "billing", "15-billing-sinhala": "billing-si", "09-report": "report", "12-labels": "labels", "11-receipt-design": "receipt-design", "14-restore": "backup", "02-business-type": "setup", "03-products": "products"}.items():
    i = Image.open(src / f"{a}.png").convert("RGB")
    i.save(out / f"{b}.webp", quality=84, method=6)
    i.resize((800, 450), Image.LANCZOS).save(out / f"{b}-800.webp", quality=82, method=6)
i = Image.open(src / "04-billing.png").convert("RGB"); og = Image.new("RGB", (1200, 630), "#101c2c"); og.paste(i.resize((1080, 607), Image.LANCZOS), (60, 60)); og.save(out / "og.png")
