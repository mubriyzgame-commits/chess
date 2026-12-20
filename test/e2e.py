"""Real-browser end-to-end test: two players, fool's mate, then game review with Stockfish WASM.
Run with the dev server up:  python3 test/e2e.py
"""
import re, sys, time
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8787"
SHOTS = "/tmp/shots"
import os
os.makedirs(SHOTS, exist_ok=True)

def sq_center(page, sq, flipped=False):
    box = page.locator(".board").first.bounding_box()
    f = "abcdefgh".index(sq[0]); r = int(sq[1])
    x, y = (7 - f, r - 1) if flipped else (f, 8 - r)
    s = box["width"] / 8
    return box["x"] + (x + .5) * s, box["y"] + (y + .5) * s

def click_move(page, a, b, flipped=False):
    x, y = sq_center(page, a, flipped); page.mouse.click(x, y)
    x, y = sq_center(page, b, flipped); page.mouse.click(x, y)

def drag_move(page, a, b, flipped=False):
    x, y = sq_center(page, a, flipped); page.mouse.move(x, y); page.mouse.down()
    x2, y2 = sq_center(page, b, flipped); page.mouse.move((x + x2) / 2, (y + y2) / 2, steps=4); page.mouse.move(x2, y2, steps=4); page.mouse.up()

errors = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    A = br.new_context(viewport={"width": 1280, "height": 820}); B = br.new_context(viewport={"width": 1280, "height": 820})
    pa, pb = A.new_page(), B.new_page()
    for n, pg in (("A", pa), ("B", pb)):
        pg.on("pageerror", lambda e, n=n: errors.append(f"{n} pageerror: {e}"))
        pg.on("console", lambda m, n=n: errors.append(f"{n} console: {m.text}") if m.type == "error" else None)

    # --- lobby -> create game as white
    pa.goto(BASE + "/"); pa.wait_for_selector(".lobby")
    pa.screenshot(path=f"{SHOTS}/1_lobby.png")
    pa.get_by_text("♔ Ağ").first.click()
    pa.get_by_text("Oyun yarat və link al").click()
    pa.wait_for_url(re.compile(r"#/g/\w+")); gid = pa.url.split("/g/")[1]
    pa.wait_for_selector(".invite:not([hidden])")
    print("game id", gid)

    # --- B joins by link
    pb.goto(f"{BASE}/#/g/{gid}"); pb.wait_for_selector(".pbar")
    pa.wait_for_function("document.querySelector('.status').textContent.includes('Sizin')", timeout=8000)
    pb.wait_for_function("document.querySelector('.status').textContent.includes('Rəqibin')", timeout=8000)
    pb_flipped = pb.evaluate("document.querySelector('.board').classList.contains('board') && document.querySelector('.sq[data-sq=a1]').style.left")
    print("B a1 left (black view => 87.5%):", pb_flipped)

    # --- fool's mate via click + drag
    click_move(pa, "f2", "f3")
    pb.wait_for_function("document.querySelector('.status').textContent.includes('Sizin')", timeout=5000)
    drag_move(pb, "e7", "e5", flipped=True)
    pa.wait_for_function("document.querySelector('.status').textContent.includes('Sizin')", timeout=5000)
    click_move(pa, "g2", "g4")
    pb.wait_for_function("document.querySelector('.status').textContent.includes('Sizin')", timeout=5000)
    pb.screenshot(path=f"{SHOTS}/2_beforemate.png")
    click_move(pb, "d8", "h4", flipped=True)
    pa.wait_for_function("document.querySelector('.status').textContent.includes('Məğlub')", timeout=5000)
    pb.wait_for_function("document.querySelector('.status').textContent.includes('qalib')", timeout=5000)
    print("A status:", pa.inner_text(".status"), "| B status:", pb.inner_text(".status"))
    pa.screenshot(path=f"{SHOTS}/3_gameover.png")

    # --- review
    pa.get_by_text("Oyunu analiz et").click()
    pa.wait_for_selector(".summary .accs", timeout=120000)
    pa.wait_for_timeout(500)
    pa.screenshot(path=f"{SHOTS}/4_review.png")
    print("accuracy:", pa.inner_text(".accs").replace("\n", " "))
    print("coach:", pa.inner_text(".coach").replace("\n", " "))
    pa.keyboard.press("ArrowLeft"); pa.keyboard.press("ArrowLeft")
    pa.wait_for_timeout(300)
    print("coach(ply 2):", pa.inner_text(".coach").replace("\n", " "))
    pa.screenshot(path=f"{SHOTS}/5_review_blunder.png")

    # --- vs computer, promotion UI sanity: just play one move and wait for the reply
    pc = A.new_page(); pc.on("pageerror", lambda e: errors.append(f"C pageerror: {e}"))
    pc.goto(BASE + "/#/cpu/w/2"); pc.wait_for_selector(".board")
    click_move(pc, "e2", "e4")
    pc.wait_for_function("document.querySelectorAll('.mv').length >= 2", timeout=20000)
    print("cpu moves:", pc.inner_text(".moves").replace("\n", " "))
    pc.screenshot(path=f"{SHOTS}/6_cpu.png")

    # --- mobile viewport lobby+game
    pm = br.new_context(viewport={"width": 390, "height": 800}, is_mobile=True, has_touch=True).new_page()
    pm.goto(f"{BASE}/#/g/{gid}"); pm.wait_for_selector(".board"); pm.wait_for_timeout(600)
    pm.screenshot(path=f"{SHOTS}/7_mobile.png")
    br.close()

print("ERRORS:", errors if errors else "none")
sys.exit(1 if errors else 0)
