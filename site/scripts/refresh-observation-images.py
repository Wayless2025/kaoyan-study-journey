"""Cache published NASA images with source timestamps for browser fallback."""
import json
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import urlopen

DATA = Path(__file__).resolve().parents[1] / "assets" / "observation"
EPIC = "https://epic.gsfc.nasa.gov"
MARS = "https://mars.nasa.gov"
SUN = "https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_0304.jpg"
ROVER = MARS+"/mmgis-maps/M20/Layers/json/M20_waypoints_current.json"


def read_json(url):
    with urlopen(url, timeout=18) as response:
        return json.load(response)


def earth():
    image = max(read_json(EPIC+"/api/natural"), key=lambda row: row["date"])
    date = image["date"]
    path = date[:10].replace("-", "/")
    return f"{EPIC}/archive/natural/{path}/jpg/{image['image']}.jpg", date, None


def mars():
    query = MARS+"/rss/api/?feed=raw_images&category=mars2020&feedtype=json&num=12&page=0&order=sol+desc"
    latest = max(read_json(query)["images"], key=lambda row: row["date_taken_utc"])
    return latest["image_files"]["medium"], latest["date_taken_utc"], latest["sol"]


def save_mars_waypoint():
    data=read_json(ROVER)
    site=max(data["features"],key=lambda feature: int(feature["properties"]["sol"]))
    longitude,latitude,*_=site["geometry"]["coordinates"]
    sol=int(site["properties"]["sol"])
    if site["geometry"]["type"]!="Point" or not -180<=longitude<=360 or not -90<=latitude<=90 or sol<0:
        raise ValueError("Unexpected rover waypoint")
    target=DATA/"mars-waypoint.json"
    previous=json.loads(target.read_text(encoding="utf-8")) if target.exists() else {}
    if previous.get("sol",-1)>sol:
        return
    target.write_text(json.dumps({"longitude":longitude,"latitude":latitude,"sol":sol,"source":ROVER}),encoding="utf-8")
    print(f"Perseverance waypoint: sol {sol}, {latitude:.6f} N, {longitude:.6f} E",flush=True)


def save():
    DATA.mkdir(parents=True, exist_ok=True)
    index = DATA/"images.json"
    entries = json.loads(index.read_text(encoding="utf-8")) if index.exists() else {}
    feeds = {"english": earth, "politics": mars, "exam": lambda: (SUN, None, None)}
    for subject, select in feeds.items():
        try:
            url, captured, sol = select()
            if urlparse(url).hostname not in {"epic.gsfc.nasa.gov", "mars.nasa.gov", "sdo.gsfc.nasa.gov"}:
                raise ValueError("Unexpected observation URL")
            with urlopen(url, timeout=26) as response:
                data = response.read(1_750_001)
                updated = response.headers.get("Last-Modified")
            if len(data) > 1_750_000 or not data.startswith(bytes.fromhex("FFD8FF")):
                raise ValueError("Image response is not a bounded JPEG")
            filename = f"image-{subject}.jpg"
            (DATA/filename).write_bytes(data)
            entries[subject] = {"file": filename, "url": url, "captured": captured, "updated": updated, "sol": sol}
            print(subject, captured or updated, len(data), flush=True)
        except (OSError, ValueError, KeyError) as error:
            print(f"{subject}: {error}", flush=True)
    if entries:
        index.write_text(json.dumps(entries, separators=(",", ":")), encoding="utf-8")
    try:
        save_mars_waypoint()
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f"Perseverance waypoint: {error}",flush=True)


if __name__ == "__main__":
    save()
