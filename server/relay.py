"""Structured requests bypass AI. An operator can forward to a provisioned partner."""
import json
import math
import os
from datetime import datetime, timezone
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID
import requests
from fastapi import HTTPException
from pydantic import BaseModel, Field, AwareDatetime, model_validator

import config
from reliefrank import store
from reliefrank.models import Case
from reliefrank.score import apply_score


class Position(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class Signal(BaseModel):
    id: UUID
    created: AwareDatetime
    point: Position | None = None
    accuracy: float | None = Field(None, ge=0, le=10000000)
    fix: AwareDatetime | None = None
    landmark: str = Field("", max_length=160)
    phone: str = Field("", pattern=r"^(?:\+?[0-9][0-9 -]{4,22})?$")
    people: int = Field(ge=1, le=500)
    risk: list[Literal["trapped", "medical", "child", "elderly", "disabled", "pregnant", "fire", "police"]] = Field(default_factory=list, max_length=8)
    water: Literal["unknown", "ankle", "knee", "waist", "chest", "roof"] = "unknown"
    note: str = Field("", max_length=600)

    @model_validator(mode="after")
    def validate_signal(self):
        if self.id.version != 4 or not (self.point or self.landmark.strip()):
            raise ValueError("Provide a location and a random report ID")
        return self

    def case(self):
        coords = f"{self.point.lat:.6f}, {self.point.lon:.6f}" if self.point else ""
        location = " · ".join(filter(None, [self.landmark.strip(), coords]))
        details = [f"Created {self.created.isoformat()}", location, f"{self.people} people",
                   ", ".join(self.risk), self.water + " water" if self.water != "unknown" else "",
                   self.phone, self.note]
        if self.point:
            details.append(f"GPS ±{self.accuracy} m at {self.fix}" if self.fix and self.accuracy is not None
                           else "User supplied point")
        missing = [] if self.phone else ["phone"]
        return apply_score(Case(case_id="s_" + self.id.hex, message_ids=["m_" + self.id.hex],
                                raw_texts=["\n".join(filter(None, details))], received_at=store.now_iso(),
                                lat=self.point.lat if self.point else None,
                                lon=self.point.lon if self.point else None, location_text=location,
                                phone=self.phone or None, people_count=self.people, water_level=self.water,
                                vulnerable=sorted(set(self.risk) & {"elderly", "child", "pregnant", "disabled"}),
                                medical_need="medical" in self.risk, trapped="trapped" in self.risk,
                                missing=missing, needs_call=bool(missing),
                                status="needs call" if missing else "new",
                                gemma_note="Direct SOS · User reported · Verify conditions and position"))


def distance(case, agency):
    a, b = map(math.radians, [case.lat, agency["lat"]])
    h = math.sin((a-b)/2)**2 + math.cos(a)*math.cos(b)*math.sin(math.radians(case.lon-agency["lon"])/2)**2
    return 12742 * math.asin(math.sqrt(min(1, h)))


def partners(case):
    if case.lat is None or case.lon is None or not case.case_id.startswith("s_"):
        return []
    options = []
    for partner in json.loads(config.AGENCIES):
        url = urlsplit(partner["url"])
        if url.scheme != "https" or not url.hostname or not os.getenv(partner["token_env"]):
            continue
        km = distance(case, partner)
        if km <= partner["radius_km"]:
            options.append((km, partner))
    return sorted(options, key=lambda entry: entry[0])


def forward(case, name):
    partner = next((p for _, p in partners(case) if p["name"] == name), None)
    if not partner or case.status == "resolved":
        raise HTTPException(409, "No eligible partner")
    try:
        body = case.to_dict()
        body.pop("message_ids")
        response = requests.post(partner["url"], json=body, timeout=8, allow_redirects=False,
                                 headers={"Authorization": "Bearer " + os.environ[partner["token_env"]],
                                          "Idempotency-Key": case.case_id})
        result = response.json()
        if (200 <= response.status_code < 300 and isinstance(result, dict)
                and result.get("accepted") is True and result.get("case_id") == case.case_id):
            return {"partner": name, "accepted": datetime.now(timezone.utc).isoformat()}
    except (requests.RequestException, ValueError):
        pass
    raise HTTPException(502, "No confirmed partner receipt. Verify by phone.")
