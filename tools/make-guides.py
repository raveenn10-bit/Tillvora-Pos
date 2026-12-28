"""Makes the customer guides as PDF. Run from the repository root. Needs Chrome and: pip install markdown"""
import subprocess,sys,pathlib,markdown,os
src=pathlib.Path('tillvora-pos/docs'); out=pathlib.Path('release/guides'); out.mkdir(parents=True,exist_ok=True)
f=pathlib.Path('tillvora-commerce/node_modules/@fontsource/noto-sans-sinhala/files')
css=''.join(f"@font-face{{font-family:S;font-weight:{w};src:url(file://{f.resolve()}/noto-sans-sinhala-sinhala-{w}-normal.woff2)}}" for w in(400,700))+"@page{size:A4;margin:20mm 18mm}body{font:11.5pt/1.6 'Inter','DejaVu Sans',S;font-family:Arial,S,sans-serif;color:#101c2c}h1{font-size:22pt}h2{font-size:14pt;margin-top:1.4em;break-after:avoid}table{border-collapse:collapse;width:100%}td,th{border-top:1px solid #ccd;padding:5px 8px;text-align:left;vertical-align:top}code{font-size:.9em}img{display:block;width:84%;border:1px solid #cbd5e4;border-radius:6px;margin:10px 0 16px;break-inside:avoid}h2+p{break-before:avoid}"
import re
pic=lambda t:re.sub(r'\]\((\w[\w-]*)\)',lambda m:f"](file://{pathlib.Path('tillvora-commerce/apps/storefront/public/img').resolve()}/app-{m[1]}-1366.webp)",t)
for a,b in {'USER_GUIDE_EN':'TILLVORA-User-Guide-English','USER_GUIDE_SI':'TILLVORA-User-Guide-Sinhala','PRINTER_CONFIGURATION_GUIDE':'TILLVORA-Printer-Guide','BACKUP_RESTORE_MIGRATION_GUIDE':'TILLVORA-Backup-Guide','INSTALLATION_GUIDE':'TILLVORA-Installation-Guide','LICENSE_ACTIVATION_GUIDE':'TILLVORA-License-Activation-Guide','BUY_GUIDE_EN':'TILLVORA-How-To-Buy-English','BUY_GUIDE_SI':'TILLVORA-How-To-Buy-Sinhala','KEYBOARD_SHORTCUTS':'TILLVORA-Keyboard-Shortcuts'}.items():
    h=pathlib.Path(f'/tmp/{a}.html'); h.write_text(f"<!doctype html><html lang={'si' if 'SI' in a else 'en'}><meta charset=utf-8><title>{b}</title><style>{css}</style>"+markdown.markdown(pic(re.sub(r"(?m)^(?!- )(.+)\n(?=- )",r"\1\n\n",(src/f'{a}.md').read_text())),extensions=['tables','nl2br','sane_lists']))
    subprocess.run(['google-chrome','--headless','--no-sandbox','--disable-gpu','--allow-file-access-from-files','--no-pdf-header-footer',f'--print-to-pdf={out}/{b}.pdf',f'file://{h}'],stderr=subprocess.DEVNULL)
import shutil
web=pathlib.Path('tillvora-commerce/apps/storefront/public/media'); web.mkdir(exist_ok=True)
for a,b in {'English':'en','Sinhala':'si'}.items(): shutil.copy(out/f'TILLVORA-User-Guide-{a}.pdf',web/f'guide-{b}.pdf'); shutil.copy(out/f'TILLVORA-How-To-Buy-{a}.pdf',web/f'buy-{b}.pdf')
