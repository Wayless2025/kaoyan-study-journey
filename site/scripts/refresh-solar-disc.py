"""Save a centered, north-up SDO/AIA 304 disc with its capture geometry."""

from datetime import datetime, timedelta, timezone
from io import BytesIO
import json
from math import asin, degrees
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

import numpy as np
from PIL import Image


SITE = Path(__file__).resolve().parents[1]
API = 'https://api.helioviewer.org/v2/'


def source(endpoint, **parameters):
    return API + endpoint + '/?' + urlencode(parameters)


def capture(source_id, frame, metadata_path):
    now = datetime.now(timezone.utc)
    desired = (now-timedelta(minutes=35)).isoformat(timespec='seconds').replace('+00:00', 'Z')
    with urlopen(source('getClosestImage', sourceId=source_id, date=desired), timeout=18) as response:
        metadata = json.load(response)
    captured = metadata['date'].replace(' ', 'T')+'Z'
    if not timedelta(0) <= now-datetime.fromisoformat(captured) <= timedelta(hours=12):
        raise ValueError(f'No recent solar acquisition for source {source_id}')
    angular_radius = 3600*degrees(asin(695700000/float(metadata['dsun'])))
    pixels, radius = 1536, 664
    url = source('takeScreenshot', date=captured, layers=f'[{source_id},1,100]', imageScale=angular_radius/radius,
                 x0=0, y0=0, width=pixels, height=pixels, scale='false', watermark='false', display='true')
    with urlopen(url, timeout=30) as response:
        with Image.open(BytesIO(response.read())) as image:
            if image.size != (pixels, pixels):
                raise ValueError(f'Unexpected disc size {image.size}')
            intensity = np.asarray(image.convert('L'), dtype=float)/255
    yy, xx = np.ogrid[:pixels, :pixels]
    interior = ((xx-(pixels-1)/2)**2+(yy-(pixels-1)/2)**2) < (radius*.84)**2
    if source_id == 18:
        disk = ((xx-(pixels-1)/2)**2+(yy-(pixels-1)/2)**2) < (radius*.975)**2
        high = float(np.quantile(intensity[interior], .99))
        shade = np.where(disk, np.clip(intensity/max(.08, high), 0, 1), 0.)
        if high<.10 or float(np.std(shade[interior]))<.015:
            raise ValueError('HMI disc has insufficient contrast')
    else:
        low, high = np.quantile(intensity[interior], [.02, .985])
        if high-low < .08:
            raise ValueError('AIA disc has insufficient contrast')
        shade = .08+.80*np.clip((intensity-low)/(high-low), 0, 1)**.91
    texture = Image.fromarray(np.uint8(np.round(shade*255)))
    texture.save(SITE/f'assets/worlds/{frame}.webp', quality=92, method=5)
    fields = {'captured': captured, 'radiusFraction': radius/pixels, 'id': int(metadata['id']), 'source': url}
    (SITE/f'assets/observation/{metadata_path}.json').write_text(json.dumps(fields)+'\n', encoding='utf-8', newline='\n')
    print(f'SDO source {source_id}:', captured, fields['id'])


def main():
    from sys import argv

    sources = [(13, 'sun-aia304', 'solar-disc'), (18, 'sun-hmi', 'solar-photosphere')]
    if '--continuum-only' in argv:
        sources = sources[1:]
    failed = []
    for parameters in sources:
        try:
            capture(*parameters)
        except (OSError, ValueError, KeyError) as error:
            failed.append(error)
            print(f'SDO source {parameters[0]} retained its cached image: {error}')
    if len(failed) == len(sources):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
