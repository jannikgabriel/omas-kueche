import gzip
import io
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

BERLIN = ZoneInfo("Europe/Berlin")
EPG_URL = "https://www.free-epg.de/api/epg/de.xml.gz"

TARGETS = [
    ("Das Erste", ["daserste.de", "das erste", "das erste hd", "ard"]),
    ("ZDF", ["zdf.de", "zdf", "zdf hd"]),
    ("NDR", ["ndr.de", "ndr", "ndr fernsehen", "ndr fs nds", "ndr fs hh", "ndr fernsehen niedersachsen", "ndr fernsehen hamburg"]),
    ("3sat", ["3sat.de", "3sat", "3sat hd"]),
    ("arte", ["arte.de", "arte", "arte hd"]),
    ("RTL", ["rtl.de", "rtl", "rtl television", "rtl hd"]),
    ("Sat.1", ["sat1.de", "sat.1", "sat1", "sat.1 hd"]),
    ("VOX", ["vox.de", "vox", "vox hd"]),
]


def parse_xmltv_time(ts: str) -> datetime | None:
    m = re.match(r"^(\d{14})\s*([+-]\d{4})?$", (ts or "").strip())
    if not m:
        return None
    dt = datetime.strptime(m.group(1), "%Y%m%d%H%M%S")
    if m.group(2):
        sign = 1 if m.group(2)[0] == "+" else -1
        hh, mm = int(m.group(2)[1:3]), int(m.group(2)[3:5])
        tz = timezone(timedelta(minutes=sign * (hh * 60 + mm)))
        dt = dt.replace(tzinfo=tz)
    else:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(BERLIN)


def match_channel(raw_id: str, names: list[str]) -> str | None:
    candidates = [raw_id.lower().strip()] + [n.lower().strip() for n in names]
    for canonical, aliases in TARGETS:
        if any(c in aliases for c in candidates):
            return canonical
    return None


def main():
    req = urllib.request.Request(
        EPG_URL,
        headers={"User-Agent": "Mozilla/5.0 (compatible; OmasKueche/1.0)"},
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        raw = resp.read()

    xml_bytes = gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw

    now = datetime.now(BERLIN)
    window_start = now - timedelta(hours=3)
    window_end = now + timedelta(hours=36)

    id_to_canonical: dict[str, str] = {}
    chosen_id_for_canonical: dict[str, str] = {}
    programs_by_channel: dict[str, list[dict]] = {name: [] for name, _ in TARGETS}

    for _, elem in ET.iterparse(io.BytesIO(xml_bytes), events=("end",)):
        if elem.tag == "channel":
            raw_id = elem.attrib.get("id", "")
            names = [el.text or "" for el in elem.findall("display-name")]
            canonical = match_channel(raw_id, names)
            if canonical and canonical not in chosen_id_for_canonical:
                chosen_id_for_canonical[canonical] = raw_id
                id_to_canonical[raw_id] = canonical
            elem.clear()

        elif elem.tag == "programme":
            raw_id = elem.attrib.get("channel", "")
            canonical = id_to_canonical.get(raw_id)
            if canonical:
                start_dt = parse_xmltv_time(elem.attrib.get("start", ""))
                stop_dt = parse_xmltv_time(elem.attrib.get("stop", ""))
                title_el = elem.find("title")
                title = (title_el.text or "").strip() if title_el is not None else ""
                if start_dt and stop_dt and title and stop_dt >= window_start and start_dt <= window_end:
                    cat_el = elem.find("category")
                    desc_el = elem.find("desc")
                    desc = (desc_el.text or "").strip() if desc_el is not None else ""
                    if len(desc) > 140:
                        desc = desc[:137].rstrip() + "…"
                    programs_by_channel[canonical].append({
                        "title": title,
                        "start": start_dt.isoformat(),
                        "stop": stop_dt.isoformat(),
                        "category": (cat_el.text or "").strip() if cat_el is not None else "",
                        "desc": desc,
                    })
            elem.clear()

    channels_out = []
    for canonical, _ in TARGETS:
        progs = sorted(programs_by_channel[canonical], key=lambda p: p["start"])
        channels_out.append({"name": canonical, "programs": progs})

    output = {
        "updatedAt": now.isoformat(),
        "channels": channels_out,
    }
    with open("tv.json", "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False, indent=2)

    counts = ", ".join(f"{c['name']}: {len(c['programs'])}" for c in channels_out)
    print("tv.json erstellt ->", counts)


if __name__ == "__main__":
    main()