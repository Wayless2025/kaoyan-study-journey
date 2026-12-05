"""Extract the IAU orientation polynomials and periodic terms from a NAIF PCK."""

from argparse import ArgumentParser
from itertools import zip_longest
import json
from pathlib import Path

import spiceypy as spice


BODIES = {'exam': 10, 'english': 399, 'math': 199, 'politics': 499, 'computing': 699, 'moon': 301}
OUTPUT = Path(__file__).resolve().parents[1]/'src/space/body-orientation.json'


def numbers(key):
    return spice.gdpool(key,0,512).tolist() if spice.expool(key) else []


def extract(body):
    prefix=f'BODY{body}_'
    ra, dec, pm = (numbers(prefix+name) for name in ('POLE_RA','POLE_DEC','PM'))
    if any(len(axis)!=3 for axis in (ra,dec,pm)):
        raise ValueError(f'Missing orientation polynomial for {body}')
    system=f'BODY{body//100}_'
    angles=numbers(system+'NUT_PREC_ANGLES')
    degree=numbers(system+'MAX_PHASE_DEGREE')
    width=(int(degree[0]) if degree else 1)+1
    coefficients=[numbers(prefix+'NUT_PREC_'+name) for name in ('RA','DEC','PM')]
    terms=[]
    for index, amplitudes in enumerate(zip_longest(*coefficients, fillvalue=0)):
        if not any(amplitudes):
            continue
        phase=angles[index*width:(index+1)*width]
        if len(phase)!=width or width>3:
            raise ValueError(f'Missing phase polynomial for {body}: {index}')
        terms.append([*phase,*([0]*(3-width)),*amplitudes])
    return {'ra':ra,'dec':dec,'pm':pm,'terms':terms}


if __name__=='__main__':
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('kernel',type=Path)
    args=parser.parse_args()
    spice.furnsh(str(args.kernel))
    series={id:extract(body) for id,body in BODIES.items()}
    OUTPUT.write_text(json.dumps(series,separators=(',',':'))+'\n',encoding='utf-8')
    print({id:len(entry['terms']) for id,entry in series.items()})
