"""Select bright stars and astrometric fields from ESA Hipparcos via CDS VizieR."""
from argparse import ArgumentParser
import json
from pathlib import Path


def extract(source):
    rows = []
    for line in source.read_text(encoding="utf-8").splitlines():
        fields = line.split("\t")
        if len(fields) != 8 or not fields[0].strip().isdigit():
            continue
        _, ra, dec, parallax, magnitude, color, pm_ra, pm_dec = fields
        if not (ra.strip() and dec.strip() and magnitude.strip()):
            continue
        values = [round(float(ra), 6), round(float(dec), 6),
                  float(parallax or 0) if parallax.strip() else 0,
                  float(magnitude), float(color) if color.strip() else .65,
                  float(pm_ra) if pm_ra.strip() else 0, float(pm_dec) if pm_dec.strip() else 0]
        if values[3] <= 6.8:
            rows.append(values)
    if len(rows) < 4000:
        raise ValueError("Unexpectedly small Hipparcos subset.")
    return sorted(rows, key=lambda row: row[3])


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("catalog", type=Path)
    args = parser.parse_args()
    output = Path(__file__).resolve().parents[1] / "assets/observation/stars.json"
    rows = extract(args.catalog)
    output.write_text(json.dumps(rows, separators=(",", ":")), encoding="utf-8")
    print(len(rows))
