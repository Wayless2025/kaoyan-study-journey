"""Reproject NOAA's hourly longwave composite for the Earth renderer."""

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
    return image, {'captured': capture, 'through': end, 'maxLatitude': float(latitude[0]),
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
        image, metadata = cloud_texture(sample)
        metadata['url'] = source
        image.save(TEXTURE, quality=88, method=6)
        image.resize((2048, 1024), Image.Resampling.LANCZOS).save(
            TEXTURE.with_name('earth-cloud-medium.webp'), quality=85, method=6)
        META.write_text(json.dumps(metadata)+'\n', encoding='utf-8', newline='\n')
        print(f'NOAA infrared cloud snapshot: {metadata["captured"]} ({TEXTURE.stat().st_size:,} bytes)')


if __name__ == '__main__':
    main()
