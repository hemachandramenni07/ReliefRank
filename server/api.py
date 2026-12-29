"""Public SOS intake and protected single-process responder desk."""
import hmac
import os
import secrets
import time
import sqlite3
from contextlib import closing
import uuid
from pathlib import Path

import requests
from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from typing import Literal

import config
from reliefrank import pipeline, store
from reliefrank.callscript import build_call_script
from reliefrank.models import STATUSES
from server.earth import register
from server.nearby import register_nearby
from server.relay import Signal, Position, forward, partners

app = FastAPI(title="ReliefRank", docs_url=None, redoc_url=None, openapi_url=None)
store.init_db()
desk_key = config.DESK_KEY or secrets.token_urlsafe(18)
traffic_key = os.getenv("TOMTOM_API_KEY")
reports = {}


def acknowledgements(case):
    with closing(sqlite3.connect(config.DB_PATH)) as con:
        rows = con.execute("SELECT partner, accepted FROM acknowledgements WHERE case_id=?", (case.case_id,))
        return [{"partner": name, "accepted": stamp} for name, stamp in rows]


@app.middleware("http")
async def headers(request, call_next):
    if request.method not in ("GET", "HEAD") and request.headers.get("sec-fetch-site") == "cross-site":
        return Response(status_code=403)
    result = await call_next(request)
    result.headers["Cache-Control"] = "no-store" if "/api/" in request.url.path else "no-cache"
    result.headers["X-Content-Type-Options"] = "nosniff"
    result.headers["Content-Security-Policy"] = ("default-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data: blob:; connect-src 'self' blob: data:; worker-src 'self' blob:; "
        "frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
    policy = result.headers["Content-Security-Policy"]
    policy = policy.replace("default-src 'self';", "default-src 'self'; script-src 'self' blob: 'unsafe-eval';")
    if os.getenv('RR_PUBLIC_MAP_KEYS') == '1':
        domains = "https://*.cesium.com https://*.cesiumassets.com https://*.virtualearth.net https://tile.googleapis.com"
        policy = policy.replace("img-src 'self'", "img-src 'self' "+domains).replace("connect-src 'self'", "connect-src 'self' "+domains)
    result.headers["Content-Security-Policy"] = policy
    return result


def auth(authorization: str = Header("")):
    if not hmac.compare_digest(authorization.encode(), ("Bearer " + desk_key).encode()):
        raise HTTPException(401, "Enter the responder key from the server console.")


desk = APIRouter(prefix="/api", dependencies=[Depends(auth)])


class PastedMessages(BaseModel):
    text: str = Field(min_length=1, max_length=20000)


class StatusChange(BaseModel):
    status: str


class Road(Position):
    kind: Literal["Closed", "Heavy traffic", "Flooding", "Slow traffic", "Receiving patients", "Service interrupted", "Service available"]
    name: str = Field(min_length=1, max_length=80)


def get(case_id):
    case = store.get_case(case_id)
    if case is None:
        raise HTTPException(404, "Case not found")
    return case


def receipt(case):
    response = {"received": True, "status": case.status, "received_at": case.received_at}
    if entries := acknowledgements(case):
        response["partners"] = entries
    return response


@app.post("/api/sos")
def submit(signal: Signal):
    with pipeline.write_lock:
        case = signal.case()
        prior = store.get_case(case.case_id)
        if prior:
            if prior.raw_texts != case.raw_texts:
                raise HTTPException(409, "ID already used for a different request")
            return receipt(prior)
        return receipt(store.save_case(case))


@app.get("/api/receipt")
def status(x_receipt: uuid.UUID = Header()):
    return receipt(get("s_" + x_receipt.hex))


@app.get("/api/health")
def health():
    now = time.time()
    with pipeline.write_lock:
        for key in list(reports):
            if reports[key]["expires"] <= now:
                del reports[key]
        return {"traffic": bool(traffic_key), "roads": list(reports.values()), "time": now}


@desk.post("/roads")
def publish(body: Road):
    with pipeline.write_lock:
        key = uuid.uuid4().hex
        reports[key] = {**body.model_dump(), "id": key, "expires": time.time() + 900}
        return reports[key]


@desk.delete("/roads/{key}")
def revoke(key: str):
    with pipeline.write_lock:
        reports.pop(key, None)
    return {"removed": True}


@app.get("/api/traffic/{x}/{y}.png")
def traffic(x: int, y: int):
    if not traffic_key or not (0 <= x < 4096 and 0 <= y < 4096):
        raise HTTPException(503, "Traffic feed unavailable")
    try:
        result = requests.get(f"https://api.tomtom.com/traffic/map/4/tile/flow/relative0-dark/12/{x}/{y}.png",
                              params={"key": traffic_key, "tileSize": 512, "thickness": 5},
                              timeout=6, allow_redirects=False)
        if result.status_code == 200 and result.content.startswith(b"\x89PNG"):
            return Response(result.content, media_type="image/png")
    except requests.RequestException:
        pass
    raise HTTPException(502, "No current traffic data")


@desk.post("/messages")
def messages(body: PastedMessages):
    lines = [line.strip() for line in body.text.splitlines() if line.strip()]
    if not 1 <= len(lines) <= 40:
        raise HTTPException(422, "Paste 1 to 40 messages")
    return {"received": len(pipeline.process_batch(lines))}


@desk.get("/cases")
def cases(status: str | None = None):
    with pipeline.write_lock:
        pipeline.rescore_all()
        return [c.to_dict() for c in store.list_cases(status)]


@desk.get("/cases/{case_id}")
def details(case_id: str):
    c = get(case_id)
    d = c.to_dict()
    d["call_script"] = build_call_script(d, config.ACTIVE_PACK) if c.missing else ""
    d["partners"] = [dict(name=p["name"], km=round(km, 1)) for km, p in partners(c)]
    d["acknowledged"] = acknowledgements(c)
    return d


@desk.patch("/cases/{case_id}")
def change(case_id: str, body: StatusChange):
    if body.status not in STATUSES:
        raise HTTPException(422, "Unknown status")
    with pipeline.write_lock:
        get(case_id)
        return store.update_status(case_id, body.status).to_dict()


@desk.post("/cases/{case_id}/forward")
def send(case_id: str, partner: str):
    case = get(case_id)
    for result in acknowledgements(case):
        if partner == result["partner"]:
            return result
    result = forward(case, partner)
    with closing(sqlite3.connect(config.DB_PATH)) as con, con:
        con.execute("INSERT OR IGNORE INTO acknowledgements VALUES (?,?,?)",
                    (case_id, partner, result["accepted"]))
    return result


app.include_router(desk)
register(app)
register_nearby(app)
app.mount("/", StaticFiles(directory=Path(__file__).parent / "static", html=True), name="static")
