#!/usr/bin/env python3
"""
build_airports.py
Builds a compact global commercial airports WGS-84 coordinate database
(data/airports_global.json) from OurAirports merged with local Chinese names
in data/airports.js and data/airports_overseas.json.
"""

import csv
import io
import json
import os
import re
import urllib.request

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
AIRPORTS_JS = os.path.join(DATA_DIR, "airports.js")
AIRPORTS_OVERSEAS = os.path.join(DATA_DIR, "airports_overseas.json")
OUTPUT_FILE = os.path.join(DATA_DIR, "airports_global.json")

OURAIRPORTS_URL = "https://davidmegginson.github.io/ourairports-data/airports.csv"
USER_AGENT = "Ticket-Travel-Traces/2.0 (https://github.com/travel-traces)"


def format_zh_name(city: str, name: str) -> str:
    city = city.strip()
    name = name.strip()
    if not city:
        return name
    if not name or name == city:
        return city
    if name.startswith(city):
        return name
    return f"{city}{name}"


def load_local_zh_airports():
    """Load localized Chinese airport metadata from airports.js and airports_overseas.json."""
    zh_map = {}

    if os.path.exists(AIRPORTS_JS):
        with open(AIRPORTS_JS, "r", encoding="utf-8") as f:
            raw = f.read()
        pattern = re.compile(
            r'([A-Z0-9]{3})\s*:\s*\{\s*city\s*:\s*"([^"]*)"\s*,\s*name\s*:\s*"([^"]*)"\s*,\s*lat\s*:\s*([-\d.]+)\s*,\s*lng\s*:\s*([-\d.]+)\s*\}'
        )
        for m in pattern.finditer(raw):
            iata, city, name, lat_s, lng_s = m.groups()
            zh_map[iata] = {
                "n": format_zh_name(city, name),
                "c": city,
                "cc": "CN",
                "lat": round(float(lat_s), 5),
                "lng": round(float(lng_s), 5),
            }

    if os.path.exists(AIRPORTS_OVERSEAS):
        with open(AIRPORTS_OVERSEAS, "r", encoding="utf-8") as f:
            overseas = json.load(f)
        for row in overseas:
            if not isinstance(row, list) or len(row) < 7:
                continue
            iata, zh_city, zh_name, zh_country, _en, lat, lng = row[:7]
            iata = str(iata).strip().upper()
            if len(iata) == 3:
                zh_map[iata] = {
                    "n": format_zh_name(str(zh_city), str(zh_name)),
                    "c": str(zh_city).strip(),
                    "cc": str(zh_country).strip(),
                    "lat": round(float(lat), 5),
                    "lng": round(float(lng), 5),
                }

    return zh_map


def download_ourairports_csv() -> str:
    req = urllib.request.Request(OURAIRPORTS_URL, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=45) as resp:
        return resp.read().decode("utf-8", errors="replace")


def main():
    zh_map = load_local_zh_airports()
    print(f"Loaded {len(zh_map)} localized Chinese airport entries.")

    print(f"Downloading OurAirports CSV from {OURAIRPORTS_URL} ...")
    csv_text = download_ourairports_csv()
    reader = csv.DictReader(io.StringIO(csv_text))

    airports = {}
    type_priority = {"large_airport": 3, "medium_airport": 2, "small_airport": 1}
    seen_priority = {}

    for row in reader:
        iata = (row.get("iata_code") or "").strip().upper()
        if not re.fullmatch(r"[A-Z]{3}", iata):
            continue

        atype = (row.get("type") or "").strip()
        if atype in ("closed", "heliport", "seaplane_base", "balloonport"):
            continue

        scheduled = (row.get("scheduled_service") or "").strip().lower() == "yes"
        if atype not in ("large_airport", "medium_airport") and not scheduled and iata not in zh_map:
            continue

        try:
            lat = float(row.get("latitude_deg") or "")
            lng = float(row.get("longitude_deg") or "")
        except ValueError:
            continue

        if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
            continue

        prio = type_priority.get(atype, 0) + (10 if scheduled else 0)
        if iata in seen_priority and prio <= seen_priority[iata]:
            continue
        seen_priority[iata] = prio

        en_name = (row.get("name") or "").strip()
        city = (row.get("municipality") or "").strip()
        iso_cc = (row.get("iso_country") or "").strip().upper()

        zh = zh_map.get(iata)
        display_name = zh["n"] if zh else en_name
        display_city = zh["c"] if zh and zh.get("c") else city

        airports[iata] = {
            "n": display_name,
            "c": display_city,
            "cc": iso_cc,
            "lat": round(lat, 5),
            "lng": round(lng, 5),
        }

    # Backfill any localized airports missing from OurAirports
    backfilled = 0
    for iata, zh in zh_map.items():
        if iata not in airports:
            airports[iata] = zh
            backfilled += 1

    # Sort keys deterministically
    sorted_airports = {k: airports[k] for k in sorted(airports.keys())}

    tmp_output = f"{OUTPUT_FILE}.tmp"
    try:
        with open(tmp_output, "w", encoding="utf-8") as f:
            json.dump(sorted_airports, f, ensure_ascii=False, separators=(",", ":"))
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_output, OUTPUT_FILE)
    except Exception:
        if os.path.exists(tmp_output):
            try:
                os.remove(tmp_output)
            except OSError:
                pass
        raise

    size_bytes = os.path.getsize(OUTPUT_FILE)
    print(
        f"Wrote {len(sorted_airports)} airports (backfilled {backfilled}) to {OUTPUT_FILE} "
        f"({size_bytes:,} bytes / {size_bytes / 1024:.1f} KB)."
    )
    if size_bytes >= 900_000:
        raise RuntimeError(f"Output exceeds 900 KB limit: {size_bytes} bytes")


if __name__ == "__main__":
    main()
