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


def main():
    now = datetime.now(timezone.utc)
    desired = (now-timedelta(minutes=35)).isoformat(timespec='seconds').replace('+00:00', 'Z')
    with urlopen(source('getClosestImage', sourceId=13, date=desired), timeout=18) as response:
        metadata = json.load(response)
    captured = metadata['date'].replace(' ', 'T')+'Z'
    if not timedelta(0) <= now-datetime.fromisoformat(captured) <= timedelta(hours=12):
        raise ValueError('No recent AIA 304 acquisition')
    angular_radius = 3600*degrees(asin(695700000/float(metadata['dsun'])))
    pixels, radius = 768, 332
    url = source('takeScreenshot', date=captured, layers='[13,1,100]', imageScale=angular_radius/radius,
                 x0=0, y0=0, width=pixels, height=pixels, scale='false', watermark='false', display='true')
    with urlopen(url, timeout=30) as response:
        with Image.open(BytesIO(response.read())) as image:
            if image.size != (pixels, pixels):
                raise ValueError(f'Unexpected disc size {image.size}')
            intensity = np.asarray(image.convert('L'), dtype=float)/255
    yy, xx = np.ogrid[:pixels, :pixels]
    interior = ((xx-(pixels-1)/2)**2+(yy-(pixels-1)/2)**2) < (radius*.84)**2
    low, high = np.quantile(intensity[interior], [.02, .985])
    if high-low < .08:
        raise ValueError('AIA disc has insufficient contrast')
    contrast = np.clip((intensity-low)/(high-low), 0, 1)
    texture = Image.fromarray(np.uint8(np.round((.08+.80*contrast**.91)*255)))
    texture.save(SITE/'assets/worlds/sun-aia304.webp', quality=92, method=5)
    fields = {'captured': captured, 'radiusFraction': radius/pixels, 'id': int(metadata['id']), 'source': url}
    (SITE/'assets/observation/solar-disc.json').write_text(json.dumps(fields)+'\n', encoding='utf-8')
    print('SDO/AIA 304 solar disc:', captured, fields['id'])


if __name__ == '__main__':
    main()
