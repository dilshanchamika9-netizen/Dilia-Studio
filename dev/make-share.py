"""Share images for Open Graph / Twitter (1200x630) and the logo used in JSON-LD. Run once after a brand change:
python3 dev/make-share.py   (needs Playwright + Chrome). Output: assets/share/*.png"""
import pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
import base64
FONT = 'data:font/woff2;base64,' + base64.b64encode((ROOT / 'assets/fonts/archivo.woff2').read_bytes()).decode()
MARK = '<svg viewBox="0 0 48 48" width="{s}" height="{s}"><defs><linearGradient id="dg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e5007d"/><stop offset=".55" stop-color="#7a5cff"/><stop offset="1" stop-color="#009fe3"/></linearGradient></defs><path fill-rule="evenodd" d="M8 6h19l13 13v5A18 18 0 0 1 22 42H8zM16 14v20h6a10 10 0 0 0 10-10v-3l-7-7z" fill="url(#dg)"/><path d="M27 6v13h13z" fill="#0b1220"/></svg>'
AREAS = {
    'home': ('', 'Get it done. Your files stay with you.', 'PDF, image, text and QR tools, planners and daily puzzles. Free, in your browser.'),
    'tools': ('Tools', 'Free tools that never upload your files.', 'PDF, image, text, QR and calculators. Everything runs on your device.'),
    'life': ('Life', 'Time, holidays and trips.', 'Public holidays for 246 countries and territories, time zones, planners and date calculators.'),
    'play': ('Play', 'New puzzles every day.', 'Daily path, sudoku, solitaire and 40+ games. No sign-up, no download.'),
    'pulse': ('Pulse', 'Tech and business news, from the source.', 'Every story written from filings and official releases, every source listed.'),
    'check': ('Check', 'Is it working?', 'Test your keyboard, mouse, screen, sound, camera and gamepad.'),
    'guides': ('Guides', 'Short, clear how-to guides.', 'Step-by-step help for PDF, image, QR and text tasks.'),
}
CSS = f'''@font-face{{font-family:A;src:url({FONT})}}*{{margin:0;box-sizing:border-box}}body{{width:1200px;height:630px;font-family:A,sans-serif;background:#f5f6fb;color:#0b1220;
position:relative;overflow:hidden}}.g{{position:absolute;inset:0;background:radial-gradient(520px 380px at 92% 10%,#7a5cff33,transparent 70%),radial-gradient(460px 340px at 4% 96%,#e5007d26,transparent 70%),radial-gradient(420px 300px at 70% 110%,#009fe326,transparent 70%)}}
.in{{position:absolute;left:80px;top:72px;right:80px}}.lk{{display:flex;align-items:center;gap:18px}}.w{{font-weight:800;font-size:58px;font-variation-settings:"wdth" 125;letter-spacing:-.025em}}
.l{{font-weight:650;font-size:28px;color:#4b5563;align-self:flex-end;margin-bottom:10px}}h1{{margin-top:92px;font-weight:900;font-size:72px;line-height:1.02;letter-spacing:-.045em;font-variation-settings:"wdth" 112;max-width:1000px}}
p{{margin-top:26px;font-size:30px;line-height:1.35;color:#4b5563;max-width:960px}}.bar{{position:absolute;left:0;right:0;bottom:0;height:12px;background:linear-gradient(90deg,#e5007d,#7a5cff,#009fe3)}}'''

CSS2 = f'''@font-face{{font-family:A;src:url({FONT})}}*{{margin:0;box-sizing:border-box}}body{{width:1200px;height:630px;font-family:A,sans-serif;background:#f5f6fb;color:#0b1220;position:relative;overflow:hidden}}
.g{{position:absolute;inset:0;background:radial-gradient(560px 420px at 88% 8%,#7a5cff38,transparent 70%),radial-gradient(520px 380px at 6% 98%,#e5007d2e,transparent 70%),radial-gradient(480px 340px at 74% 112%,#009fe32e,transparent 70%)}}
.c{{position:absolute;inset:0 0 12px 0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px}}
.m{{filter:drop-shadow(0 18px 30px #7a5cff40)}}.w{{font-weight:800;font-size:132px;line-height:1;font-variation-settings:"wdth" 125;letter-spacing:-.03em;margin-top:6px}}
.l{{margin-top:18px;font-weight:650;font-size:34px;letter-spacing:.16em;text-transform:uppercase;color:#4b5563}}
.bar{{position:absolute;left:0;right:0;bottom:0;height:12px;background:linear-gradient(90deg,#e5007d,#7a5cff,#009fe3)}}'''
LINES = {'home': 'Your files stay with you', 'tools': 'Tools', 'life': 'Life', 'play': 'Play', 'pulse': 'Pulse', 'check': 'Check', 'guides': 'Guides'}
# features with their own picture: file name = page address. (heading, sub, drawing)
BARS = '<div class="bars"><span>You</span><i style="width:74%;background:#e5007d"></i><span>Ghost</span><i style="width:61%;background:#7a5cff"></i></div>'
FEATURES = {
    'where-is-it-now': ('Where is it now?', 'One mystery city a day. Find it from its clock, its sun and its calendar.', '<div class="bars" style="grid-template-columns:auto auto;justify-content:start;gap:14px 40px"><span>Noon in London</span><span style="color:#d1006f">19:00 there</span><span>Sunrise</span><span style="color:#d1006f">06:36</span></div>'),
    'ghost-race': ('Ghost Race', 'Same puzzle. Your friend races a ghost of your run.', BARS),
}
CSS3 = CSS + '''h1{margin-top:64px;font-size:104px}.bars{display:grid;grid-template-columns:120px 860px;gap:22px 20px;align-items:center;margin-top:56px;font-size:30px;font-weight:700}.bars i{display:block;height:34px;border-radius:99px}'''
import sys
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg = b.new_page(viewport={'width': 1200, 'height': 630})
    out = ROOT / 'assets/share'; out.mkdir(exist_ok=True)
    for k, (h, sub, art) in FEATURES.items():
        pg.set_content(f'<style>{CSS3}</style><div class="g"></div><div class="in"><div class="lk">{MARK.format(s=64)}<span class="w">Dilia</span></div><h1>{h}</h1><p>{sub}</p>{art}</div><div class="bar"></div>')
        pg.wait_for_timeout(400); pg.evaluate('document.fonts.ready'); pg.screenshot(path=str(out / f'{k}.jpg'), type='jpeg', quality=88)
    if '--features' in sys.argv: print('feature pictures written'); raise SystemExit
    for k, (line, h, sub) in AREAS.items():
        pg.set_content(f'<style>{CSS2}</style><div class="g"></div><div class="c"><div class="m">{MARK.format(s=230)}</div><div class="w">Dilia</div><div class="l">{LINES[k]}</div></div><div class="bar"></div>')
        pg.wait_for_timeout(400); pg.evaluate('document.fonts.ready'); pg.screenshot(path=str(out / f'{k}.jpg'), type='jpeg', quality=88)
    pg.set_viewport_size({'width': 512, 'height': 512})
    pg.set_content(f'<style>body{{margin:0;width:512px;height:512px;display:grid;place-items:center;background:#fff}}</style>{MARK.format(s=400)}')
    pg.wait_for_timeout(200); pg.screenshot(path=str(out / 'logo.png'))
    b.close()
print('share images written')
