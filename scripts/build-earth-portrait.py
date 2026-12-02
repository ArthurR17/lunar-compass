"""Build the optional Earth view assets from the NASA inputs listed in docs/SOURCES.md."""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import struct

from PIL import Image
import spiceypy as spice


KERNELS = (
    "naif0012.tls",
    "de440s.bsp",
    "moon_pa_de440_200625.bpc",
    "moon_de440_250416.tf",
    "earth_2026_260806_2126_predict.bpc",
    # Load the more recent high-precision solution last so it wins where they overlap.
    "earth_000101_270212_261116.bpc",
)


def build(inputs: Path, root: Path) -> None:
    ephemeris = json.loads((root / "public/data/ephemeris.json").read_text(encoding="utf-8"))
    start, step, count = (ephemeris[key] for key in ("t0Ms", "stepMs", "count"))
    output = root / "public/earth-portrait"
    output.mkdir(parents=True, exist_ok=True)
    records = bytearray(b"LCER" + struct.pack("<IdII", 1, start, step, count))
    try:
        for name in KERNELS:
            spice.furnsh(str(inputs / name))
        for index in range(count):
            utc = datetime.fromtimestamp((start + index * step) / 1000, tz=timezone.utc)
            et = spice.utc2et(utc.strftime("%Y-%m-%dT%H:%M:%S.%f"))
            # Earth is painted at its emission time (~1.3 s before reception at the Moon).
            _, light_time = spice.spkpos("EARTH", et, "J2000", "LT", "MOON")
            emission = et - light_time
            attitude = spice.pxfrm2("MOON_ME", "ITRF93", et, emission)
            earth_to_sun, _ = spice.spkpos("SUN", emission, "ITRF93", "LT+S", "EARTH")
            records.extend(struct.pack("<7f", *spice.m2q(attitude), *spice.vhat(earth_to_sun)))
    finally:
        spice.kclear()
    (output / "attitude.bin").write_bytes(records)
    with Image.open(inputs / "world.200412.3x5400x2700.jpg") as image:
        if image.size != (5400, 2700):
            raise ValueError("Expected the NASA 5400 × 2700 global December basemap")
        image.convert("RGB").resize((2048, 1024), Image.Resampling.LANCZOS).save(
            output / "blue-marble.webp", quality=88, method=6
        )
    print(f"Wrote {count} Earth attitudes and the Blue Marble texture to {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    args = parser.parse_args()
    build(args.inputs.resolve(), Path(__file__).resolve().parents[1])
