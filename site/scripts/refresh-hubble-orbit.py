"""Propagate recent public Hubble elements and export geocentric inertial vectors."""

from datetime import datetime, timezone
import json
from pathlib import Path
from urllib.request import urlopen

from astropy import units
from astropy.coordinates import CartesianDifferential, CartesianRepresentation, GCRS, TEME
from astropy.time import Time
from astropy.utils import iers
import numpy as np
from sgp4.api import Satrec


SOURCE = 'https://celestrak.org/NORAD/elements/gp.php?CATNR=20580&FORMAT=TLE'
INDEX = Path(__file__).resolve().parents[1]/'assets/observation/orbits.json'


def propagation(satellite, seconds):
    # The public elements propagate in TEME. Convert both position and velocity
    # to GCRS before the browser's rotation from inertial equatorial axes.
    iers.conf.auto_download = False
    times = Time(seconds, format='unix', scale='utc')
    error, position, speed = satellite.sgp4_array(times.utc.jd1, times.utc.jd2)
    if error.any():
        raise ValueError(f'SGP4 error codes: {np.unique(error)}')
    velocity = CartesianDifferential(speed.T*units.km/units.s)
    frame = TEME(CartesianRepresentation(position.T*units.km, differentials=velocity), obstime=times)
    inertial = frame.transform_to(GCRS(obstime=times))
    return np.column_stack((inertial.cartesian.xyz.to_value(units.km).T,
                            inertial.velocity.d_xyz.to_value(units.km/units.s).T))


def main():
    with urlopen(SOURCE, timeout=20) as response:
        lines = response.read().decode('ascii').strip().splitlines()
    if len(lines)!=3 or not lines[1].startswith('1 20580') or not lines[2].startswith('2 20580'):
        raise ValueError('Missing Hubble GP element set')
    satellite = Satrec.twoline2rv(lines[1], lines[2])
    epoch = Time(satellite.jdsatepoch, satellite.jdsatepochF, format='jd', scale='utc')
    instant = float(epoch.unix)
    hours_old = (datetime.now(timezone.utc).timestamp()-instant)/3600
    if not 0 <= hours_old < 48:
        raise ValueError(f'Hubble elements are not recent: {epoch.utc.isot}')
    step = 120
    begin = round(instant/step)*step-24*3600
    end = begin+72*3600
    seconds = np.arange(begin, end+1, step, dtype=np.float64)
    vectors = propagation(satellite, seconds)
    bodies = json.loads(INDEX.read_text(encoding='utf-8'))
    bodies['bodies']['hubble']={
        'frame': 'equatorial', 'epoch': epoch.utc.isot+'Z', 'source': SOURCE, 'tle': lines[1:],
        'rows': [[int(stamp), *np.round(row, 6).tolist()] for stamp, row in zip(seconds,vectors)],
    }
    draft = INDEX.with_suffix('.json.tmp')
    draft.write_text(json.dumps(bodies,separators=(',', ':')), encoding='utf-8')
    draft.replace(INDEX)
    print(f'HST from GP epoch {epoch.utc.isot}, {len(seconds)} TEME → GCRS samples')


if __name__ == '__main__':
    main()
