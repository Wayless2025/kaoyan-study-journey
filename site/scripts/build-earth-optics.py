"""Bake optical columns for the Earth atmosphere in units of Earth radii."""

from math import exp, log2, sqrt
from pathlib import Path

from PIL import Image


WIDTH, HEIGHT = 160, 96
TOP = 1.021
SAMPLES = 32


def integrate(radius, cosine):
    projection = radius * cosine
    tangent_squared = radius * radius - projection * projection
    end = -projection + sqrt(max(0, TOP * TOP - tangent_squared))
    closest = min(end, max(0, -projection))
    rayleigh = aerosol = ozone = 0.0
    # Resolve the dense part of the path around the tangent point.
    for length in (-closest, end - closest):
        for step in range(SAMPLES):
            near = (step / SAMPLES) ** 2
            far = ((step + 1) / SAMPLES) ** 2
            distance = closest + length * (near + far) / 2
            altitude = max(0, sqrt(tangent_squared + (projection + distance) ** 2) - 1)
            interval = abs(length) * (far - near)
            rayleigh += interval * exp(-altitude / .001254)
            aerosol += interval * exp(-altitude / .000188)
            ozone += interval * exp(-((altitude - .0039) / .0018) ** 2)
    return tuple(round(255 * min(1, log2(1 + 640 * value) / 8)) for value in (rayleigh, aerosol, ozone))


def main():
    pixels = []
    for y in reversed(range(HEIGHT)):
        radius = 1 + (TOP - 1) * (y / (HEIGHT - 1)) ** 2
        horizon = -sqrt(max(0, 1 - 1 / radius ** 2))
        for x in range(WIDTH):
            cosine = horizon + (1 - horizon) * (x / (WIDTH - 1)) ** 2
            pixels.append(integrate(radius, cosine))
    image = Image.new('RGB', (WIDTH, HEIGHT))
    image.putdata(pixels)
    image.save(Path(__file__).resolve().parents[1] / 'assets/worlds/earth-optical-depth.webp', lossless=True)


if __name__ == '__main__':
    main()
