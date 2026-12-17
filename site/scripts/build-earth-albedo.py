"""Compose NASA GIBS Blue Marble geographic strips into matching texture levels."""

import argparse
from functools import partial
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

from PIL import Image


TILE = 2048
SOURCE = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi'
OUT = Path(__file__).resolve().parents[1] / 'assets/worlds'


def fetch(cell, *, layer):
    column, row = cell
    west, north = -180 + column * 90, 90 - row * 90
    params = urlencode(dict(service='WMS', request='GetMap', version='1.3.0', format='image/png',
                            styles='', bbox=f'{north - 90},{west},{north},{west + 90}',
                            crs='EPSG:4326', height=TILE, width=TILE, layers=layer))
    with urlopen(f'{SOURCE}?{params}', timeout=45) as response:
        image = Image.open(BytesIO(response.read())).convert('RGB')
    if image.size != (TILE, TILE):
        raise ValueError(f'Invalid GIBS tile size {image.size} at {cell}')
    return cell, image


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--night', type=Path, help='Write the historical VIIRS mosaic instead of day textures')
    options = parser.parse_args()
    layer = 'VIIRS_CityLights_2012' if options.night else 'BlueMarble_NextGeneration'
    globe = Image.new('RGB', (4 * TILE, 2 * TILE))
    with ThreadPoolExecutor(max_workers=4) as pool:
        for (column, row), tile in pool.map(partial(fetch, layer=layer), [(column, row) for row in range(2) for column in range(4)]):
            globe.paste(tile, (column * TILE, row * TILE))
    if options.night:
        globe.save(options.night)
        return
    for name, width, quality in [('earth-low', 1024, 86), ('earth-high', 4096, 89), ('earth-detail', 8192, 84)]:
        texture = globe if width == globe.width else globe.resize((width, width // 2), Image.Resampling.LANCZOS)
        texture.save(OUT / f'{name}.webp', quality=quality, method=6)


if __name__ == '__main__':
    main()
