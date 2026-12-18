"""Propagate recent public low-Earth orbit elements and export geocentric inertial vectors."""

from datetime import datetime, timezone
import json
from pathlib import Path
from email.utils import parsedate_to_datetime
from orbit_window import covers
from urllib.request import urlopen

from astropy import units
from astropy.coordinates import CartesianDifferential, CartesianRepresentation, GCRS, TEME
from astropy.time import Time
from astropy.utils import iers
import numpy as np
from sgp4.api import Satrec
from sgp4.io import verify_checksum


SOURCE = 'https://celestrak.org/NORAD/elements/gp.php?CATNR={catalog}&FORMAT=TLE'
DEPLOYED = 'https://wayless2025.github.io/kaoyan-study-journey/assets/observation/orbits.json'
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


def checked_elements(lines, now, catalog):
    if (not isinstance(lines, list) or len(lines) != 2 or
            not all(isinstance(line, str) and line.isascii() and len(line) == 69 and
                    line.startswith(f'{n} {catalog}') and line[-1].isdigit()
                    for n, line in enumerate(lines, 1))):
        raise ValueError('Missing or mismatched GP element set')
    verify_checksum(*lines)
    satellite = Satrec.twoline2rv(*lines)
    epoch = Time(satellite.jdsatepoch, satellite.jdsatepochF, format='jd', scale='utc')
    if not 0 <= now - float(epoch.unix) < 48*3600:
        raise ValueError(f'{catalog} elements are not recent: {epoch.utc.isot}')
    return satellite, epoch, lines


def element_set(previous, now, name, catalog):
    try:
        with urlopen(SOURCE.format(catalog=catalog), timeout=20) as response:
            lines = response.read(4096).decode('ascii').strip().splitlines()
        return checked_elements(lines[-2:], now, catalog)
    except (OSError, ValueError) as error:
        print(f'{name} live request failed: {error}', flush=True)

    # A new Pages build starts with the Git snapshot, not the preceding
    # deployment. Reuse only the validated GP lines and repropagate locally.
    candidates = []
    try:
        with urlopen(DEPLOYED, timeout=12) as response:
            cached = json.loads(response.read(4000000))['bodies'][name]
        candidates.append(checked_elements(cached['tle'], now, catalog))
    except (OSError, ValueError, TypeError, KeyError) as error:
        print(f'{name} last deployment unavailable: {error}', flush=True)
    try:
        candidates.append(checked_elements(previous.get('tle'), now, catalog))
    except (ValueError, TypeError):
        pass
    if not candidates:
        raise ValueError('No valid GP epoch. Keep the existing bounded ephemeris.')
    print('Using previously published elements within their original time window.', flush=True)
    return max(candidates, key=lambda entry: float(entry[1].unix))


def propagated(previous, now, name, catalog):
    satellite, epoch, lines = element_set(previous, now, name, catalog)
    instant = float(epoch.unix)
    step = 120
    begin = int(instant//step)*step-24*3600
    end = begin+72*3600
    seconds = np.arange(begin, end+1, step, dtype=np.float64)
    vectors = propagation(satellite, seconds)
    if not np.isfinite(vectors).all() or now >= end:
        raise ValueError('No usable current samples')
    print(f'{name} from GP epoch {epoch.utc.isot}, {len(seconds)} TEME → GCRS samples')
    return {
        'frame': 'equatorial', 'epoch': epoch.utc.isot+'Z', 'source': SOURCE.format(catalog=catalog), 'tle': lines,
        'rows': [[int(stamp), *np.round(row, 6).tolist()] for stamp, row in zip(seconds,vectors)],
    }


def recent_oem(previous, now):
    if previous.get('tle') or not covers(previous.get('rows'), now):
        return False
    try:
        age = now - parsedate_to_datetime(previous['updated']).timestamp()
        return 0 <= age <= 48*3600
    except (KeyError, ValueError, TypeError):
        return False


def main():
    bodies = json.loads(INDEX.read_text(encoding='utf-8'))
    now = datetime.now(timezone.utc).timestamp()
    for name, catalog in [('iss', 25544), ('hubble', 20580)]:
        previous = bodies['bodies'].get(name, {})
        if name == 'iss' and recent_oem(previous, now):
            continue
        try:
            bodies['bodies'][name] = propagated(previous, now, name, catalog)
        except (OSError, ValueError, TypeError) as error:
            print(f'{name}: {error}. Keeping bounded snapshot.', flush=True)
    draft = INDEX.with_suffix('.json.tmp')
    draft.write_text(json.dumps(bodies,separators=(',', ':')), encoding='utf-8')
    draft.replace(INDEX)



if __name__ == '__main__':
    main()
