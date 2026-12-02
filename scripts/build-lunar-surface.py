"""Convert the NASA SVS CGI Moon Kit TIFFs into the optional browser assets."""

import argparse
import gzip
from pathlib import Path
import struct

from PIL import Image, ImageFilter, ImageOps


def build_regolith(photo: Path, destination: Path) -> None:
    with Image.open(photo) as image:
        width, height = image.size
        # A patch of loose soil left of the bootprint and between the camera reticle marks.
        box = (round(width * .142), round(height * .532), round(width * .291), round(height * .681))
        grain = image.crop(box).convert("L").resize((512, 512), Image.Resampling.LANCZOS)
    grain = grain.filter(ImageFilter.GaussianBlur(.65))
    lighting = grain.filter(ImageFilter.GaussianBlur(20))
    detail = Image.new("L", grain.size)
    detail.putdata([round(max(30, min(224, 128 + 1.85 * (a - b))))
                    for a, b in zip(grain.get_flattened_data(), lighting.get_flattened_data())])
    tile = Image.new("L", (1024, 1024))
    tile.paste(detail, (0, 0))
    tile.paste(ImageOps.mirror(detail), (512, 0))
    tile.paste(ImageOps.flip(detail), (0, 512))
    tile.paste(ImageOps.flip(ImageOps.mirror(detail)), (512, 512))
    tile.save(destination, quality=90, method=6)


def build(inputs: Path, output: Path) -> None:
    output.mkdir(parents=True, exist_ok=True)
    with Image.open(inputs / "lroc_color_16bit_srgb_4k.tif") as image:
        image.convert("RGB").save(output / "lroc-albedo.webp", quality=88, method=6)
    with Image.open(inputs / "ldem_4.tif") as elevation:
        if elevation.mode != "F" or elevation.size != (1440, 720):
            raise ValueError("Expected the 4 pixels/degree floating-point NASA LOLA TIFF")
        # TIFF values are kilometers relative to the 1737.4 km lunar reference sphere.
        samples = b"".join(struct.pack("<h", round(km * 1000)) for km in elevation.get_flattened_data())
        (output / "lola-global.bin.gz").write_bytes(gzip.compress(samples, mtime=0))
    build_regolith(inputs / "as11-40-5878.jpg", output / "regolith-detail.webp")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    args = parser.parse_args()
    build(args.inputs, Path(__file__).resolve().parents[1] / "public/lunar-surface")
