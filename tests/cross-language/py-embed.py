"""CLI helper: generate test image, embed watermark in Python, save as PNG.
Usage: python py-embed.py <passphrase> <output.png>
"""
import io
import math
import sys
import os

# Add the SDK to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "sdks", "python"))

from PIL import Image
from hiddenmark import embed_from_png

IMAGE_SIZE = 512


def make_test_image(size: int = IMAGE_SIZE) -> bytes:
    scales = [
        (0.005, 0.003, 80),
        (0.01, 0.015, 50),
        (0.02, 0.025, 30),
        (0.05, 0.04, 15),
        (0.1, 0.08, 8),
        (0.2, 0.15, 4),
    ]
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            r, g, b = 128.0, 128.0, 128.0
            for fx, fy, amp in scales:
                t = 2 * math.pi
                r += amp * math.sin(t * fx * x + t * fy * y * 0.7)
                g += amp * math.cos(t * fx * x * 0.8 + t * fy * y)
                b += amp * math.sin(t * fx * x * 1.1 + t * fy * y * 0.9 + 1)
            px[x, y] = (
                max(0, min(255, round(r))),
                max(0, min(255, round(g))),
                max(0, min(255, round(b))),
            )
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def main():
    if len(sys.argv) != 3:
        print("Usage: python py-embed.py <passphrase> <output.png>", file=sys.stderr)
        sys.exit(1)

    passphrase = sys.argv[1]
    output_path = sys.argv[2]

    original = make_test_image()
    watermarked = embed_from_png(original, passphrase)

    with open(output_path, "wb") as f:
        f.write(watermarked)

    # Also save original for negative testing
    orig_path = output_path.replace(".png", "-original.png")
    with open(orig_path, "wb") as f:
        f.write(original)

    print("OK")


if __name__ == "__main__":
    main()
