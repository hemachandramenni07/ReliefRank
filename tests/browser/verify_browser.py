"""Optional local smoke test. Use a clean browser profile and a temporary database."""
import sys
import tempfile
import threading
import time
from pathlib import Path

import uvicorn
from playwright.sync_api import sync_playwright

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import config


def main():
    with tempfile.TemporaryDirectory() as tmp:
        config.DATA_DIR = Path(tmp)
        config.DB_PATH = config.DATA_DIR / "smoke.db"
        config.AGENCIES = "[]"
        config.BACKEND = "ollama"
        from server.api import app, desk_key
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=0, access_log=False))
        thread = threading.Thread(target=server.run, daemon=True)
        thread.start()
        for _ in range(200):
            if server.started:
                break
            time.sleep(.05)
        if not server.started:
            sys.exit("Local test server could not start")
        port = server.servers[0].sockets[0].getsockname()[1]
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(channel="chrome", args=["--enable-unsafe-swiftshader"])
                ctx = browser.new_context(viewport={"width":390, "height":844},
                                          is_mobile=True, has_touch=True,
                                          geolocation={"latitude":9.9525, "longitude":76.271, "accuracy":10},
                                          permissions=["geolocation"])
                page = ctx.new_page()
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                external = []
                page.on("request",lambda r: external.append(r.url.split('?')[0]) if r.url.startswith(('https://','http://')) and not r.url.startswith(f'http://127.0.0.1:{port}/') else None)
                page.set_default_timeout(20000)

                def click(action):
                    page.locator(f'[data-do="{action}"]:visible').last.click()

                page.goto(f"http://127.0.0.1:{port}")
                page.locator(".marker.origin").wait_for()
                page.evaluate("navigator.serviceWorker.ready.then(()=>true)")
                click("gps")
                page.locator('#gpsText:has-text("10 m")').wait_for()
                click("rotate")
                page.locator('#bearing:has-text("30")').wait_for()
                click("north")
                click("all")
                click("arcs")
                page.locator(".marker.compact:visible").first.wait_for()
                ctx.set_offline(True)
                page.reload(wait_until="domcontentloaded")
                page.locator(".marker.origin").wait_for()
                click("search")
                page.fill("#query","9.9525, 76.271")
                click("result")
                click("savePin")
                page.fill("#save input","Test point")
                page.click("#save button")
                click("pins")
                click("viewPin")
                click("anchor")
                page.locator("#where:has-text('9.95250')").wait_for(state="attached")
                click("sos")
                assert page.is_checked("input[name=attachPin]")
                page.fill("input[name=landmark]", "SYNTHETIC TEST, Kochi ferry")
                page.fill("#report textarea", "Stuck with baby")
                page.locator("[data-do=tag]").first.wait_for()
                click("tag")
                page.click("#report button.sos")
                page.locator("#body:has-text('Unconfirmed')").wait_for()
                click("qr")
                qr = Path(tmp) / "qr.png"
                page.locator("img.qr").screenshot(path=qr)
                click("close")
                click("requests")
                click("scan")
                page.set_input_files("#photo", qr)
                page.locator("#result .text").wait_for()
                assert "Kochi ferry" in page.inner_text("#result")
                click("close")
                page.reload(wait_until="domcontentloaded")
                page.locator(".marker.origin").wait_for()
                assert page.inner_text("#pending") == "1"
                ctx.set_offline(False)
                page.locator("#pending").wait_for(state="hidden")
                click("requests")
                page.locator("[data-do=record]").wait_for()
                assert "Desk received" in page.inner_text("#body")
                click("close")
                click("desk")
                page.fill("#unlock input", desk_key)
                page.click("#unlock button")
                click("detail")
                page.select_option("#change select", "assigned")
                page.click("#change button")
                page.locator("#queue .box").wait_for()
                click("lock")
                for name in ["Munnar","Coimbatore"]:
                    click("regions")
                    page.click(f'button[data-arg="{name}"]')
                    page.locator(f'#region:has-text("{name}")').wait_for()
                assert not errors, errors
                assert not external, external
                browser.close()
                print("Offline browser smoke test passed")
        finally:
            server.should_exit = True
            thread.join(timeout=8)


if __name__ == "__main__":
    main()
