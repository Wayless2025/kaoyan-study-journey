"""Sample IERS Earth orientation for the web renderer's terrestrial frame."""

from datetime import datetime, timedelta, timezone
import json
from pathlib import Path

from astropy import units
from astropy.time import Time
from astropy.utils import iers
import erfa
import numpy as np


SITE = Path(__file__).resolve().parents[1]
OUTPUT = SITE/'assets/observation/earth-orientation.json'


def earth_matrices(times):
    iers.conf.auto_download = False
    table = iers.IERS_Auto.open()
    pole_x, pole_y = table.pm_xy(times)
    offset_x, offset_y = table.dcip_xy(times)
    x = offset_x.to_value(units.rad)
    y = offset_y.to_value(units.rad)
    tt = times.tt
    ut1 = times.ut1
    cip_x, cip_y, _ = erfa.xys06a(tt.jd1,tt.jd2)
    cip_x += np.nan_to_num(x,nan=0)
    cip_y += np.nan_to_num(y,nan=0)
    cio = erfa.s06(tt.jd1,tt.jd2,cip_x,cip_y)
    celestial = erfa.c2ixys(cip_x,cip_y,cio)
    polar = erfa.pom00(pole_x.to_value(units.rad),pole_y.to_value(units.rad),erfa.sp00(tt.jd1,tt.jd2))
    earth_rotation = erfa.era00(ut1.jd1,ut1.jd2)
    # Transpose GCRS → ITRS, then convert both bases to the Y-up scene.
    earth_to_eci = erfa.c2tcio(celestial,earth_rotation,polar).swapaxes(-2,-1)
    obliquity = np.deg2rad(23.4392911)
    c,s = np.cos(obliquity),np.sin(obliquity)
    to_ecliptic = np.array([[1,0,0],[0,-s,c],[0,-c,-s]])
    local_axes = earth_to_eci[:,:,[0,2,1]]*[1,1,-1]
    return to_ecliptic @ local_axes


def quaternion(matrix):
    diag = matrix.diagonal()
    magnitudes = .5*np.sqrt(np.maximum(0,1+np.r_[2*diag-diag.sum(),diag.sum()]))
    directions = [matrix[2,1]-matrix[1,2],matrix[0,2]-matrix[2,0],matrix[1,0]-matrix[0,1],1]
    q = np.copysign(magnitudes,directions)
    return (q/np.linalg.norm(q)).round(12).tolist()


def main():
    start=datetime.now(timezone.utc).replace(hour=0,minute=0,second=0,microsecond=0)-timedelta(days=2)
    stamp=int(start.timestamp())
    step=3600
    times=Time(stamp+np.arange(241)*step,format='unix',scale='utc')
    matrices=earth_matrices(times)
    if not np.isfinite(matrices).all() or not np.allclose(np.linalg.det(matrices),1,atol=2e-10):
        raise ValueError('Invalid Earth rotation series')
    rows=[quaternion(matrix) for matrix in matrices]
    draft=SITE/'.earth-orientation.tmp'
    draft.write_text(json.dumps({'start':stamp,'step':step,'rows':rows},separators=(',',':')),encoding='utf-8')
    draft.replace(OUTPUT)
    print(f'IERS Earth orientation: {start.isoformat()} through {times[-1].utc.isot}')


if __name__=='__main__':
    main()
