"""Preserve the hourly NOAA grid and export compatible global cloud maps."""

import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from urllib.parse import quote, urlencode
from urllib.request import urlopen
from xml.etree import ElementTree

from netCDF4 import Dataset
import numpy as np
from PIL import Image


SITE = Path(__file__).resolve().parents[1]
BUCKET = 'https://noaa-gmgsi-pds.s3.amazonaws.com/'
META = SITE / 'assets/observation/earth-clouds.json'
TEXTURE = SITE / 'assets/worlds/earth-cloud-observed.webp'
WIDTH, HEIGHT = 4096, 2048


def latest_url():
    now = datetime.now(timezone.utc)
    for day in (now, now - timedelta(days=1)):
        prefix = day.strftime('GMGSI_LW/%Y/%m/%d/')
        query = urlencode({'list-type': '2', 'prefix': prefix})
        with urlopen(f'{BUCKET}?{query}', timeout=18) as response:
            listing = ElementTree.fromstring(response.read())
        keys = [node.text for node in listing.findall('.//{*}Key') if node.text.endswith('.nc')]
        if keys:
            return BUCKET + quote(max(keys), safe='/')
    raise RuntimeError('No recent NOAA longwave mosaics')


def smooth(low, high, value):
    fraction = np.clip((value - low) / (high - low), 0, 1)
    return fraction * fraction * (3 - 2 * fraction)


def mercator_grid(latitude, longitude):
    """Fit pixel centers, then reject products with a different projection."""
    height, width = latitude.size, longitude.size
    lon = np.degrees(np.unwrap(np.radians(longitude.astype(np.float64))))
    lon -= 360*round((lon[0]+180)/360)
    lat = np.radians(latitude.astype(np.float64))
    northing = np.arcsinh(np.tan(lat))
    x = np.arange(width)
    y = np.arange(height)
    sx, ox = np.polyfit(lon, x, 1)
    sy, oy = np.polyfit(northing, y, 1)
    error = max(np.max(np.abs(sx*lon+ox-x)), np.max(np.abs(sy*northing+oy-y)))
    if not np.isfinite(error) or error > 0.05 or sx <= 0 or sy >= 0 or abs(360*sx-width) > 2:
        raise ValueError('Unexpected projection in NOAA longwave product')
    # WebGL V runs from south to north after unpacking. The shader samples
    # the satellite grid directly instead of first resampling to lat/lon.
    return {'width': width, 'height': height, 'pixelError': float(error),
            'transform': [float(360*sx/width), float((ox+.5-180*sx)/width),
                          float(-sy/height), float(1-(oy+.5)/height)]}


def native_texture(temperature, quality, brightness, latitude):
    # R contains estimated coverage, G the validity mask. Filtering the
    # premultiplied coverage preserves polar gaps and missing measurements.
    pixels = np.zeros((*temperature.shape, 3), dtype=np.uint8)
    clear = 299-37*np.sin(np.abs(np.radians(latitude)))**1.12
    for top in range(0, latitude.size, 128):
        rows = slice(top, top+128)
        valid = (quality[rows] < 20) & (brightness[rows] > 0) & (brightness[rows] < 255)
        opacity = 1-smooth(clear[rows, None]-46, clear[rows, None]-6, temperature[rows])
        pixels[rows, :, 0] = np.uint8(np.round(255*opacity*valid))
        pixels[rows, :, 1] = valid*255
    return Image.fromarray(pixels)


def cloud_texture(path):
    with Dataset(path) as mosaic:
        latitude = np.asarray(mosaic['lat'][:, 0])
        longitude = np.asarray(mosaic['lon'][latitude.size // 2, :])
        if not (np.allclose(mosaic['lat'][:, -1], latitude) and
                np.allclose(mosaic['lon'][0, :], longitude) and np.all(np.diff(latitude) < 0)):
            raise ValueError('Unexpected NOAA mosaic grid')
        brightness = np.ma.filled(mosaic['data'][0], 0)
        quality = np.ma.filled(mosaic['dqf'][0], 20)
        capture = mosaic.time_coverage_start
        end = mosaic.time_coverage_end
    # The composite stores Mode-A brightness counts. Convert to Kelvin before estimating opacity.
    temperature = np.where(brightness < 176, (660-brightness)/2, 418-brightness)
    projection = mercator_grid(latitude, longitude)
    native = native_texture(temperature, quality, brightness, latitude)
    longitude = (longitude+180) % 360 - 180
    sort = np.argsort(longitude)
    grid_lon = longitude[sort]
    grid_lon = np.r_[grid_lon[-1]-360, grid_lon, grid_lon[0]+360]
    columns = np.r_[sort[-1], sort, sort[0]]
    horizontal = -180+(np.arange(WIDTH)+.5)*360/WIDTH
    vertical = 90-(np.arange(HEIGHT)+.5)*180/HEIGHT
    x = np.interp(horizontal, grid_lon, np.arange(grid_lon.size))
    y = np.interp(vertical, latitude[::-1], np.arange(latitude.size)[::-1])
    ix = np.minimum(x.astype(int), columns.size-2)
    iy = np.minimum(y.astype(int), latitude.size-2)
    wx = x - ix
    wy = (y - iy)[:, None]
    nearest = columns[np.rint(x).astype(int)]
    center = np.rint(y).astype(int)[:, None]
    valid = (quality[center, nearest] < 20) & (brightness[center, nearest] > 0) & (brightness[center, nearest] < 255)
    top = temperature[iy[:, None], columns[ix]]*(1-wx)+temperature[iy[:, None], columns[ix+1]]*wx
    bottom = temperature[iy[:, None]+1, columns[ix]]*(1-wx)+temperature[iy[:, None]+1, columns[ix+1]]*wx
    kelvin = top*(1-wy)+bottom*wy
    clear = 299-37*np.sin(np.abs(np.radians(vertical)))**1.12
    cloud = 1-smooth(clear[:, None]-46, clear[:, None]-6, kelvin)
    coverage = 1-smooth(65, min(latitude[0], -latitude[-1]), np.abs(vertical))
    weight = coverage[:, None]*valid
    with Image.open(SITE/'assets/worlds/cloud.webp') as reference:
        background = np.asarray(reference.convert('RGB').resize((WIDTH, HEIGHT), Image.Resampling.BILINEAR))[:, :, 0]/255
    alpha = cloud*weight+background*(1-weight)
    image = Image.fromarray(np.uint8(np.round(255*alpha)))
    return image, native, {'grid': projection, 'captured': capture, 'through': end, 'maxLatitude': float(latitude[0]),
                   'minLatitude': float(latitude[-1])}


def main():
    arguments = argparse.ArgumentParser()
    arguments.add_argument('--input', type=Path)
    arguments.add_argument('--source-url')
    options = arguments.parse_args()
    with TemporaryDirectory() as folder:
        if options.input:
            source = options.source_url or 'https://registry.opendata.aws/noaa-gmgsi/'
            sample = options.input
        else:
            source = latest_url()
            sample = Path(folder)/'mosaic.nc'
            with urlopen(source, timeout=50) as response, sample.open('wb') as file:
                shutil.copyfileobj(response, file)
        image, native, metadata = cloud_texture(sample)
        metadata['url'] = source
        native.save(TEXTURE.with_name('earth-cloud-grid.webp'), lossless=True, method=4)
        image.save(TEXTURE, quality=88, method=6)
        image.resize((2048, 1024), Image.Resampling.LANCZOS).save(
            TEXTURE.with_name('earth-cloud-medium.webp'), quality=85, method=6)
        META.write_text(json.dumps(metadata)+'\n', encoding='utf-8', newline='\n')
        print(f'NOAA infrared cloud snapshot: {metadata["captured"]} ({TEXTURE.stat().st_size:,} bytes)')


if __name__ == '__main__':
    main()
