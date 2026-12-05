"""Assemble the NASA Ames / USGS Viking MDIM 2.1 map from NASA Trek tiles."""

from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen

from PIL import Image


TILES = ('https://trek.nasa.gov/tiles/Mars/EQ/Mars_Viking_MDIM21_ClrMosaic_global_232m/'
         '1.0.0/default/default028mm/')
OUTPUT = Path(__file__).resolve().parents[1]/'assets/worlds'
LEVEL, SIZE = 2, 256


def tile(position):
    row,col=position
    with urlopen(f'{TILES}{LEVEL}/{row}/{col}.jpg',timeout=28) as response:
        with Image.open(BytesIO(response.read())) as image:
            if image.size!=(SIZE,SIZE):
                raise ValueError(f'Unexpected Mars Trek tile size at {row},{col}')
            return image.convert('RGB')


if __name__=='__main__':
    height,width=2**LEVEL,2**(LEVEL+1)
    cells=[(row,col) for row in range(height) for col in range(width)]
    mosaic=Image.new('RGB',(width*SIZE,height*SIZE))
    with ThreadPoolExecutor(max_workers=4) as pool:
        for (row,col),image in zip(cells,pool.map(tile,cells)):
            mosaic.paste(image,(col*SIZE,row*SIZE))
    mosaic.save(OUTPUT/'mars.webp',quality=91,method=6)
    mosaic.resize((1024,512),Image.Resampling.LANCZOS).save(OUTPUT/'mars-low.webp',quality=84,method=6)
    print(f'Viking MDIM 2.1: {len(cells)} tiles, {mosaic.width}×{mosaic.height}')
