"""E2E #2: same-browser second tab, promotion picker, resign, rematch, quick match, draw offer."""
import re, sys
from playwright.sync_api import sync_playwright
BASE = "http://localhost:8787"

def sq(page, s, flipped):
    box = page.locator(".board").first.bounding_box()
    f = "abcdefgh".index(s[0]); r = int(s[1]); x, y = (7 - f, r - 1) if flipped else (f, 8 - r); w = box["width"] / 8
    return box["x"] + (x + .5) * w, box["y"] + (y + .5) * w
def mv(page, a, b, flipped=False):
    page.mouse.click(*sq(page, a, flipped)); page.mouse.click(*sq(page, b, flipped))
def my_turn(page):
    page.wait_for_function("document.querySelector('.status').textContent.includes('Sizin növbə')", timeout=6000)

errors = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx = br.new_context(viewport={"width": 1200, "height": 800})
    p1 = ctx.new_page(); p1.on("pageerror", lambda e: errors.append(str(e)))
    p1.goto(BASE + "/"); p1.get_by_text("♔ Ağ").first.click(); p1.get_by_text("Oyun yarat və link al").click()
    p1.wait_for_url(re.compile(r"#/g/\w+")); gid = p1.url.split("/g/")[1]
    p1.wait_for_selector(".invite:not([hidden])")
    # second tab in the SAME browser must become the opponent (black), not steal white
    p2 = ctx.new_page(); p2.on("pageerror", lambda e: errors.append(str(e)))
    p2.goto(f"{BASE}/#/g/{gid}"); p2.wait_for_selector(".pbar")
    p2.wait_for_function("document.querySelector('.status').textContent.includes('Rəqibin')", timeout=6000)
    print("tab2 is black:", p2.inner_text(".bottom, .board-col .pbar:last-child").replace("\n", " "))
    my_turn(p1)

    seq = [("h2","h4"),("g7","g5"),("h4","g5"),("h7","h6"),("g5","h6"),("g8","f6"),("h6","h7"),("f6","g8")]
    for i, (a, b) in enumerate(seq):
        pg, fl = (p1, False) if i % 2 == 0 else (p2, True)
        my_turn(pg); mv(pg, a, b, fl)
    my_turn(p1); mv(p1, "h7", "g8")
    p1.wait_for_selector(".promo")
    p1.screenshot(path="/tmp/shots/8_promo.png")
    p1.locator(".promo-btn").first.click()          # queen is first
    p2.wait_for_function("[...document.querySelectorAll('.mv')].some(e=>e.textContent.includes('hxg8=Q'))", timeout=6000)
    print("promotion ok:", p2.inner_text(".moves").replace("\n", " ")[-30:])

    # draw offer -> decline -> resign (two clicks) -> rematch
    my_turn(p2)
    p2.get_by_text("½ Bərabərlik təklif et").click()
    p1.wait_for_selector("text=Rəqib bərabərlik təklif edir"); p1.get_by_text("Rədd et").click()
    p2.wait_for_function("!document.body.textContent.includes('təklifi göndərildi')", timeout=4000)
    p2.get_by_text("Təslim ol").click(); p2.get_by_text("Əminsiniz? Təsdiq et").click()
    p1.wait_for_function("document.querySelector('.status').textContent.includes('qalib')", timeout=5000)
    p1.get_by_text("Revanş", exact=True).click()
    p2.get_by_text("Revanşı qəbul et").click()
    p1.wait_for_function(f"!location.hash.endsWith('{gid}')", timeout=6000)
    p2.wait_for_function(f"!location.hash.endsWith('{gid}')", timeout=6000)
    p1.wait_for_selector(".pbar"); p2.wait_for_selector(".pbar"); p1.wait_for_timeout(700)
    print("rematch: p1 is black ->", p1.evaluate("document.querySelector('.sq[data-sq=a1]').style.left"), "(87.5% = black view)")

    # quick match with two separate contexts
    c1, c2 = br.new_context(), br.new_context()
    q1, q2 = c1.new_page(), c2.new_page()
    for q in (q1, q2): q.goto(BASE + "/"); q.get_by_text("3 dəq", exact=True).click()
    q1.get_by_text("Rəqib tap").click(); q1.wait_for_selector("text=Rəqib axtarılır")
    q2.get_by_text("Rəqib tap").click()
    q1.wait_for_url(re.compile(r"#/g/\w+"), timeout=6000); q2.wait_for_url(re.compile(r"#/g/\w+"), timeout=6000)
    q1.wait_for_selector(".clock"); print("quick match -> same game:", q1.url.split("/g/")[1] == q2.url.split("/g/")[1], "| clock", q1.inner_text(".clock").strip())
    br.close()
print("ERRORS:", errors or "none"); sys.exit(1 if errors else 0)
