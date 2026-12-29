"""Conservative English extraction when the optional Ollama model is unavailable."""
import re
from reliefrank.geo import load_areas


def read_message(text):
    def match(pattern):
        return re.search(r"\b(?:" + pattern + r")\b", text, re.I)

    phone = match(r"[6-9](?:[ -]?\d){9}")
    count = match(r"(\d{1,3}) (?:people|persons?|of us|members|aalukal|volunteers)")
    if not count:
        count = match(r"(?:family|group|party) of (\d{1,3})")
    level = match("ankle|knee|waist|chest") or match(r"water (?:at|near|up to) (?:the )?(roof)")
    names = [s for a in load_areas() for s in a["aliases"] + [a["name"]]]
    location = match("|".join(map(re.escape, sorted(names, key=len, reverse=True))))
    groups = {"child": "kids?|child(?:ren)?", "infant": "baby|infants?",
              "elderly": "elderly|grandmother|grandfather|seniors?|old (?:lady|man|woman)",
              "pregnant": "pregnant", "disabled": "disabled|wheelchair|bedridden",
              "injured": "injured|bleeding", "ill": "sick|ill|diabetic|heart (?:patient|problem)"}
    trapped = match("trapped|stuck|stranded|cannot leave|cut off|surrounded by water|"
                    "on (?:the )?(?:roof|terrace)|in (?:the )?attic")
    return dict(people_count=count[1] if count else None,
                phone=phone[0] if phone else None,
                location_text=location[0] if location else None,
                water_level=level[0].split()[-1].lower() if level else "unknown",
                vulnerable=[key for key, pat in groups.items() if match(pat)],
                medical_need=True if match("ambulance|medicine|insulin|injured|bleeding") else None,
                trapped=True if trapped and not match("not trapped|not stuck") else None,
                confidence={"location": .7, "phone": .95},
                gemma_note="Keyword fallback · Verify every detail against the original.")
