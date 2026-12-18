"""Fetch public spacecraft and natural-satellite state vectors for the live atlas."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen
from orbit_window import covers

DATA = Path(__file__).resolve().parents[1] / "assets" / "observation"
HORIZONS = "https://ssd.jpl.nasa.gov/api/horizons.api"
ISS = "https://nasa-public-data.s3.amazonaws.com/iss-coords/current/ISS_OEM/ISS.OEM_J2K_EPH.txt"
SATELLITES = {
    "moon": (301, 399, "2 h"),
    "phobos": (401, 499, "30 m"),
    "deimos": (402, 499, "1 h"),
    "mimas": (601, 699, "1 h"),
    "enceladus": (602, 699, "1 h"),
    "titan": (606, 699, "3 h"),
    "bepi": (-121, 199, "30 m"),
    "mro": (-74, 499, "5 m"),
}


def horizons(body, parent, step, start, end):
    query = {
        "format": "json", "COMMAND": str(body), "CENTER": f"500@{parent}",
        "EPHEM_TYPE": "VECTORS", "START_TIME": start, "STOP_TIME": end,
        "STEP_SIZE": step, "VEC_TABLE": "2", "CSV_FORMAT": "YES",
        "OUT_UNITS": "KM-S", "REF_PLANE": "ECLIPTIC", "OBJ_DATA": "NO",
    }
    with urlopen(HORIZONS + "?" + urlencode(query), timeout=28) as decoded:
        answer = json.load(decoded)["result"]
    if "$$SOE" not in answer:
        raise ValueError("Horizons returned no matching vectors in the requested interval.")
    rows = []
    for line in answer.split("$$SOE")[1].split("$$EOE")[0].strip().splitlines():
        fields = line.split(",")
        # Horizons vector times are TDB. The present TDB–UTC offset is about 69.184 seconds.
        timestamp = round((float(fields[0])-2440587.5)*86400-69.184)
        rows.append([timestamp, *[round(float(value), 6) for value in fields[2:8]]])
    if len(rows) < 2:
        raise ValueError("Insufficient Horizons vectors.")
    return rows


def iss_vectors():
    with urlopen(ISS, timeout=20) as response:
        content = response.read().decode("ascii")
        updated = response.headers.get("Last-Modified")
    headers = [line.split("=", 1) for line in content.splitlines() if "=" in line]
    for key, expected in {"REF_FRAME": "EME2000", "TIME_SYSTEM": "UTC",
                          "OBJECT_NAME": "ISS", "CENTER_NAME": "Earth"}.items():
        if {value.strip() for field, value in headers if field.strip() == key} != {expected}:
            raise ValueError(f"Unexpected ISS metadata: {key}")
    rows = []
    segment = 0
    for line in content.splitlines():
        if line.strip() == "META_START":
            segment += 1
        fields = line.split()
        if len(fields) != 7 or "T" not in fields[0] or not fields[0][0].isdigit():
            continue
        # The OEM file is UTC and uses both calendar and day-of-year ISO timestamps.
        stamp = fields[0].rstrip("Z")
        date, time = stamp.split("T")
        if len(date) == 8:
            stamp = datetime.strptime(date, "%Y-%j").date().isoformat() + "T" + time
        instant = datetime.fromisoformat(stamp).replace(tzinfo=timezone.utc)
        rows.append([round(instant.timestamp(), 3), *[round(float(v), 6) for v in fields[1:]], segment])
    if len(rows) < 2:
        raise ValueError("Insufficient ISS vectors.")
    return {"frame": "equatorial", "source": ISS, "updated": updated, "rows": rows}


def main():
    DATA.mkdir(parents=True, exist_ok=True)
    target = DATA / "orbits.json"
    previous = json.loads(target.read_text(encoding="utf-8")) if target.exists() else {}
    now = datetime.now(timezone.utc)
    start = (now - timedelta(days=3)).date().isoformat()
    end = (now + timedelta(days=8)).date().isoformat()
    bodies = previous.get("bodies", {})
    for name, (body, parent, step) in SATELLITES.items():
        try:
            rows = horizons(body, parent, step, start, end)
            if not covers(rows, now.timestamp()):
                raise ValueError("Missing current Horizons samples")
            bodies[name] = {"frame": "ecliptic", "rows": rows}
            print(name, len(rows), flush=True)
        except (OSError, ValueError, KeyError) as error:
            print(f"{name}: {error}", flush=True)
    try:
        candidate = iss_vectors()
        if not covers(candidate["rows"], now.timestamp()):
            raise ValueError("NASA OEM samples do not cover this instant")
        bodies["iss"] = candidate
        print("iss", len(bodies["iss"]["rows"]), flush=True)
    except (OSError, ValueError) as error:
        print(f"iss: {error}", flush=True)
    if not bodies:
        raise SystemExit("No usable public orbit data.")
    draft = target.with_suffix(".json.tmp")
    draft.write_text(json.dumps({"bodies": bodies}, separators=(",", ":")), encoding="utf-8")
    draft.replace(target)


if __name__ == "__main__":
    main()
