"""Rebuild the Saturn ring atlas from selected Cassini UVIS solar occultations."""
from argparse import ArgumentParser
from bisect import bisect_left
from csv import reader
from math import exp, isfinite
from pathlib import Path
from statistics import median

from PIL import Image


OBSERVATIONS = (
    "2008_111_ingress",
    "2016_221_egress",
    "2016_269_egress",
    "2016_325_ingress",
)
RADIUS_KM = 60_268
INNER_KM = 74_510
OUTER_KM = 140_580
WIDTH = 2048


def read_profile(path):
    """The PDS columns are radius at mid-integration, normal optical depth and flag."""
    samples = {}
    with path.open(encoding="ascii", newline="") as source:
        rows = reader(source)
        next(rows)
        for row in rows:
            radius, depth, flag = float(row[6]), float(row[21]), int(row[22])
            if flag == 0 and isfinite(depth) and -.1 <= depth < 10:
                samples[radius] = max(0., depth)
    radii = sorted(samples)
    return radii, [samples[radius] for radius in radii]


def interpolate(profile, radius):
    radii, depths = profile
    index = bisect_left(radii, radius)
    if index == 0 or index == len(radii):
        return None
    lower, upper = radii[index-1], radii[index]
    if upper-lower > 280:
        return None
    blend = (radius-lower)/(upper-lower)
    return depths[index-1]*(1-blend)+depths[index]*blend


def color_at(atlas, radius):
    # The legacy CC BY color strip is registered to the previous display bounds.
    ratio = (radius/RADIUS_KM-1.29)/1.05
    column = min(atlas.width-1, max(0, round(ratio*(atlas.width-1))))
    r, g, b = atlas.getpixel((column, atlas.height//2))
    return max(r, 105), max(g, 99), max(b, 93)


def create_atlas(source, base, output):
    profiles = []
    for observation in OBSERVATIONS:
        date, direction = observation.rsplit("_", 1)
        profiles.append(read_profile(source / f"uvis_euv_{date}_solar_time_series_{direction}.tab"))
    with Image.open(base) as image:
        color = image.convert("RGB")
    texels = []
    for index in range(WIDTH):
        radius = INNER_KM+(index+.5)*(OUTER_KM-INNER_KM)/WIDTH
        samples = [value for profile in profiles if (value := interpolate(profile, radius)) is not None]
        if not samples:
            raise ValueError(f"Missing Cassini coverage near {radius:.1f} km")
        depth = median(samples)
        alpha = 0 if index in (0, WIDTH-1) else round(255*(1-exp(-depth)))
        texels.append((*color_at(color, radius), alpha))
    atlas = Image.new("RGBA", (WIDTH, 1))
    atlas.putdata(texels)
    atlas.save(output, lossless=True, method=6)


if __name__ == "__main__":
    assets = Path(__file__).resolve().parents[1] / "assets" / "worlds"
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("pds_tables", type=Path)
    args = parser.parse_args()
    create_atlas(args.pds_tables, assets / "ring.webp", assets / "ring-profile.webp")
