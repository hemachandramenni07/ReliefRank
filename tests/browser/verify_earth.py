"""Offline Cesium verification using local Chrome and synthetic locations.
Set RR_TEST_URL to an already running loopback build, otherwise mount at /pilot/.
"""

import json
import os
import sys
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import urlsplit
from contextlib import contextmanager
from playwright.sync_api import sync_playwright
import uvicorn
from fastapi import FastAPI

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import config


@contextmanager
def deployment():
    if os.getenv("RR_TEST_URL"):
        url = os.environ["RR_TEST_URL"].rstrip("/") + "/"
        assert urlsplit(url).hostname in ("localhost", "127.0.0.1")
        yield url
        return
    with tempfile.TemporaryDirectory() as tmp:
        config.DATA_DIR = Path(tmp)
        config.DB_PATH = config.DATA_DIR / "check.db"
        config.AGENCIES = "[]"
        os.environ["RR_PUBLIC_MAP_KEYS"] = "0"
        from server.api import app

        host = FastAPI()
        host.mount("/pilot", app)
        server = uvicorn.Server(
            uvicorn.Config(host, host="127.0.0.1", port=0, access_log=False)
        )
        thread = threading.Thread(target=server.run, daemon=True)
        thread.start()
        try:
            for i in range(200):
                if server.started:
                    break
                time.sleep(0.05)
            yield f"http://127.0.0.1:{server.servers[0].sockets[0].getsockname()[1]}/pilot/"
        finally:
            server.should_exit = True
            thread.join(timeout=10)


def main():
    out = Path("work/production" if os.getenv("RR_TEST_URL") else "work/earth-review")
    out.mkdir(parents=True, exist_ok=True)
    with deployment() as base, sync_playwright() as w:
        b = w.chromium.launch(
            channel="chrome",
            args=[
                "--enable-unsafe-swiftshader",
                "--ignore-gpu-blocklist",
                "--enable-precise-memory-info",
            ],
        )
        ctx = b.new_context(viewport={"width": 1120, "height": 740})
        outside = []
        errors = []
        metrics = {}
        origin = base.split("/", 3)[2]

        def restrict(route):
            u = urlsplit(route.request.url)
            if u.scheme in ("http", "https") and u.netloc != origin:
                outside.append(u.hostname)
                return route.abort()
            return route.continue_()

        ctx.route("**/*", restrict)
        p = ctx.new_page()
        p.set_default_timeout(60000)
        p.on("pageerror", lambda e: errors.append(str(e)[:180]))
        p.on(
            "response",
            lambda r: (
                errors.append("HTTP " + str(r.status) + " " + urlsplit(r.url).path)
                if r.status >= 400 and "/api/" not in r.url
                else None
            ),
        )
        p.add_init_script("""window.tracker={id:0,active:0,denied:true};
        navigator.geolocation.watchPosition=(cb,err)=>{
          const id=++tracker.id;tracker.active=id;tracker.cb=cb
          if(tracker.denied)setTimeout(()=>err({code:1}),60)
          return id
        }
        navigator.geolocation.clearWatch=id=>{if(tracker.active===id)tracker.active=0}
        window.fix=(a,o)=>{if(tracker.active)tracker.cb({timestamp:Date.now(),coords:{latitude:a,longitude:o,accuracy:8}})}""")

        def click(k):
            p.click("#e-" + k)

        def wait(expr):
            p.wait_for_function(
                "()=>{const v=document.querySelector('.e-diag')?.dataset.metrics;if(!v)return false;const m=JSON.parse(v);return ("
                + expr
                + ")}"
            )

        def report(name, screen=True):
            v = json.loads(p.get_attribute(".e-diag", "data-metrics"))
            metrics[name] = v
            print(name, v, flush=True)
            if screen:
                p.screenshot(path=str(out / (name + ".jpg")), quality=92)
            assert v["shown"] > 0 and v["errors"] == 0 and v["active"] <= 11

        def mount():
            p.click("#globe")
            wait("m.shown>0 && m.world>0 && m.pending===0")
            assert (
                p.locator(
                    "#earth-view canvas.cesium-widget, #earth-view .cesium-widget canvas"
                ).count()
                >= 1
            )
            assert p.locator("#earth-view .cesium-widget-credits").is_visible()

        def fly(text):
            p.fill("#e-query", text)
            p.press("#e-query", "Enter")
            p.wait_for_timeout(4300)
            wait("m.shown>0 && m.pending===0")

        def switch(k):
            p.eval_on_selector(
                "#e-mode", '(e,k)=>{e.value=k;e.dispatchEvent(new Event("change"))}', k
            )
            wait("m.mode==='" + k + "'&&m.shown>0&&m.pending===0")

        def close():
            click("back")
            p.locator("#earth[hidden]").wait_for(state="attached")
            assert not p.locator("#earth canvas").count()
            assert p.evaluate("tracker.active") == 0

        try:
            p.goto(base)
            p.locator(".marker.origin").first.wait_for()
            p.wait_for_function("()=>navigator.serviceWorker.controller")
            mount()
            report("globe")
            for quality in (0, 2, 3, 1):
                p.eval_on_selector(
                    "#e-quality",
                    "(e,i)=>{e.value=i;e.dispatchEvent(new Event('change'))}",
                    quality,
                )
                wait(f"m.quality==={quality}&&m.shown>0")
            click("orbit")
            fps = p.evaluate("""async()=>{
                const current=()=>JSON.parse(document.querySelector('.e-diag').dataset.metrics).frame
                const start=performance.now(),frames=current()
                await new Promise(r=>setTimeout(r,5000))
                return (current()-frames)*1000/(performance.now()-start)
            }""")
            print("5 s orbit rendered FPS", round(fps, 2), flush=True)
            metrics["orbit_fps"] = round(fps, 2)
            click("orbit")
            click("plus")
            click("minus")
            click("north")
            p.wait_for_timeout(1500)
            click("gps")
            p.locator('#e-status:has-text("GPS unavailable")').wait_for()
            p.fill("#e-query", "91,181")
            assert p.locator("#e-results button").count() == 0
            p.press("#e-query", "Escape")
            switch("offline")
            p.wait_for_timeout(1400)
            report("natural")
            close()
            ctx.set_offline(True)
            p.reload(wait_until="domcontentloaded")
            mount()
            fly("Amrita Vishwa Vidyapeetham")
            wait("m.models>5 && m.trees>10")
            assert "Sentinel-2" in p.inner_text("#e-source")
            assert p.locator("#e-campus").is_visible()
            report("campus")
            p.evaluate("tracker.denied=false")
            click("gps")
            p.evaluate("fix(10.90364,76.89966)")
            wait("m.follow")
            p.wait_for_timeout(1400)
            # Vary speed and reverse movement before continuing the test flight.
            p.evaluate("""async()=>{for(const i of [0,.00001,.0001,.0009,.002,.001,.003,.008,.02,.06,.11,.17,.23,.29,.35,.4,.45,.52,.59,.65,.7,.75,.81,.87,.92,.96,1]){
                fix(10.90364+6.48136*i,76.89966+1.58704*i)
                await new Promise(r=>setTimeout(r,360))
            }}""")
            p.wait_for_timeout(5000)
            wait("m.follow&&m.shown>0&&m.pending===0")
            click("pin")
            assert "17.38" in p.inner_text(".e-info"), p.inner_text(
                ".e-info"
            ).splitlines()[0]
            report("hyderabad")
            click("explore")
            wait("!m.follow")
            assert p.evaluate("tracker.active") == 0
            fly("New York")
            wait("m.models>30")
            p.wait_for_timeout(4500)
            report("new-york")
            fly("Mount Everest")
            report("everest")
            for v in ("terrain", "satellite", "night", "depth", "road", "hybrid"):
                switch(v)
                p.wait_for_timeout(800)
                report(v)
            fly("0, 179.98")
            p.keyboard.press("ArrowRight")
            fly("0, -179.98")
            report("dateline")
            assert "Overview" in p.inner_text("#e-status")
            click("home")
            p.wait_for_timeout(3100)
            ctx.set_offline(False)
            p.locator("#network.online").wait_for()
            wait("m.shown>0")
            close()
            cdp = ctx.new_cdp_session(p)
            heap = []
            for i in range(5):
                if i == 4:
                    p.set_viewport_size({"width": 390, "height": 844})
                mount()
                if i == 4:
                    report("mobile")
                close()
                p.wait_for_timeout(900)
                cdp.send("HeapProfiler.collectGarbage")
                heap.append(cdp.send("Runtime.getHeapUsage")["usedSize"])
            print("Post-dispose JS heap bytes", heap, flush=True)
            assert heap[-1] < heap[0] + 10000000
            assert not outside, outside
            assert not errors, errors
            (out / "metrics.json").write_text(
                json.dumps(dict(measurements=metrics, heap=heap), indent=2),
                encoding="utf8",
            )
            print(
                "Earth offline, flights, tracking, layers, mobile and remount checks passed"
            )
        finally:
            print("external", outside, "errors", errors[:4], flush=True)
            b.close()


if __name__ == "__main__":
    main()
