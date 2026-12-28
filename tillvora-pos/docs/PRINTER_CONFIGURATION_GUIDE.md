# Printer Configuration Guide — TILLVORA POS

## Supported Printing Path
TILLVORA POS prints through **native Windows Print Spooler drivers** so any Windows-compatible 58 mm thermal receipt printer, 80 mm thermal receipt printer, 1/2/3-column thermal barcode label printer, or A4/A5 laser/inkjet printer works without proprietary vendor lock-in.

> **Hardware Compatibility Note:** TILLVORA POS does **not** claim untested universal raw ESC/POS, TSPL, or ZPL byte-stream compatibility. Always install the official Windows printer driver supplied by your printer manufacturer (e.g., Xprinter, Epson, Rongta, TSC, Godex) and verify alignment using the **Test Print** button in **Invoice Designer** or **Barcode Labels**.

## 3-Column Thermal Barcode Label Calibration
1. Install your thermal label printer's Windows driver and set the media stock size (e.g., `105 mm × 23 mm` for three `33 mm × 21 mm` labels across with `2 mm` gaps).
2. Open **Barcode Labels** in TILLVORA POS, choose **3-Col**, enter exact width/height/gap in millimetres, and run a 3-label calibration test print before printing bulk rolls.
