"""Live integration check. Uses only a simulated public Bengaluru fix.
Start a local ReliefRank server before running. Downloads one small map area.
"""

from playwright.sync_api import sync_playwright
from pathlib import Path
import os

base = "http://127.0.0.1:" + str(int(os.environ.get("CHECKPORT", "8000"))) + "/"
Path("work").mkdir(exist_ok=True)
with sync_playwright() as w:
    b = w.chromium.launch(
        channel="chrome", args=["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
    )
    ctx = b.new_context(
        viewport={"width": 1200, "height": 780},
        geolocation={"latitude": 12.97, "longitude": 77.59, "accuracy": 9},
        permissions=["geolocation"],
    )
    p = ctx.new_page()
    p.set_default_timeout(145000)
    errors = []
    requests = []
    p.on(
        "pageerror",
        lambda e: (
            errors.append(str(e)[:240]),
            print("page error", errors[-1], flush=True),
        ),
    )
    p.on(
        "response",
        lambda r: requests.append(r.status) if r.url.endswith("/nearby-tile") else None,
    )
    p.on(
        "console",
        lambda m: (
            print(m.text[:160], flush=True)
            if m.type == "error" and "resource" not in m.text.lower()
            else None
        ),
    )

    def snap(k):
        p.screenshot(path="work/near-" + k + ".jpg", quality=92)

    def detail(k):
        print(
            k,
            p.locator("#region").inner_text(),
            p.locator("#where").text_content(),
            len(requests),
            flush=True,
        )
        snap(k)

    def earth():
        p.click("#globe")
        p.locator("#e-query").wait_for()
        p.fill("#e-query", "12.97,77.59")
        p.press("#e-query", "Enter")
        p.wait_for_timeout(5500)
        p.wait_for_function(
            "()=>{const m=JSON.parse(document.querySelector('.e-diag')?.dataset.metrics||'{}');return m.alt<2200&&m.models>10&&m.pending===0}"
        )
        print("Earth", p.locator(".e-diag").get_attribute("data-metrics"), flush=True)
        assert "Sentinel-2" in p.locator("#e-source").inner_text()
        snap("globe")
        p.locator(".e-info>button").first.click()
        p.click("#e-plus")
        p.wait_for_timeout(1400)
        p.click("#e-plus")
        p.wait_for_timeout(3800)
        snap("zoom")
        p.click("#e-back")

    p.goto(base)
    p.locator(".marker.origin").first.wait_for()
    p.wait_for_function("()=>navigator.serviceWorker.controller")
    detail("before")
    assert not requests
    p.locator(".locate").click()
    p.wait_for_function(
        "()=>/Saving nearby map .* [1-9]/.test(document.querySelector('#where').textContent)"
    )
    p.wait_for_timeout(450)
    detail("loading")
    ctx.set_offline(True)
    p.wait_for_timeout(800)
    detail("pause")
    ctx.set_offline(False)

    p.wait_for_function(
        "()=>document.querySelector('#region').textContent.startsWith('Nearby')"
    )
    p.wait_for_timeout(2500)
    detail("saved")
    print("requests", requests, flush=True)
    print(
        "storage",
        p.evaluate(
            """async()=>{const a=await import('./nearby.js');const info=a.savedRegions()[0];let row=a.byName(info.name);return [info,row.bytes,Array.from(row.entries.keys())]}"""
        ),
        flush=True,
    )
    p.locator("[data-do=regions]").first.click()
    p.locator("#save-state").wait_for()
    print(p.locator("#save-state").text_content(), flush=True)
    snap("list")
    assert "Saved for offline" in p.locator("#save-state").text_content()
    count = len(requests)
    ctx.set_offline(True)
    p.reload(wait_until="domcontentloaded")
    p.locator(".marker.origin").first.wait_for()
    assert p.locator("#region").inner_text().startswith("Nearby")
    p.locator(".locate").click()
    p.wait_for_function(
        "()=>document.querySelector('#gpsText').textContent.includes('9 m')"
    )
    p.wait_for_timeout(2400)
    detail("offline")
    assert not p.evaluate("navigator.onLine")
    earth()
    p.set_viewport_size({"width": 390, "height": 844})
    p.locator("[data-do=regions]").first.click()
    p.locator("#save-state").wait_for()
    snap("mobile")
    p.locator("[data-do=removeAuto]").click()
    p.locator("[data-do=confirmClear]").click()
    p.wait_for_function(
        "()=>document.querySelector('[data-do=autoMaps]')?.getAttribute('aria-checked')==='false'"
    )
    assert not p.locator("[data-do=area]").filter(has_text="Nearby").count()
    assert p.locator("[data-do=area]").count() >= 3
    assert count == len(requests) and not errors, errors
    print("PASS", flush=True)
    b.close()
