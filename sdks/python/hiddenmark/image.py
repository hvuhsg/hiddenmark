"""PNG image ↔ FFT conversion utilities."""

from __future__ import annotations

import io
import math

from .fft import fft2d, next_pow2
from .watermark import (
    DetectResult,
    detect_watermark,
    embed_watermark,
    generate_ring_pattern,
    hash_passphrase,
)

try:
    from PIL import Image
except ImportError:
    Image = None  # type: ignore[assignment,misc]


def _require_pil() -> None:
    if Image is None:
        raise ImportError("Pillow is required for image operations: pip install Pillow")


def image_to_fft(png_data: bytes) -> tuple[list[list[list[float]]], int, int, int, int]:
    """Load a PNG and return (channels, origW, origH, fftW, fftH)."""
    _require_pil()
    img = Image.open(io.BytesIO(png_data)).convert("RGB")
    orig_w, orig_h = img.size
    pixels = list(img.getdata())

    fft_w = next_pow2(orig_w)
    fft_h = next_pow2(orig_h)
    num_pixels = fft_w * fft_h

    channels: list[list[list[float]]] = []
    for c in range(3):
        data: list[list[float]] = [[0.0, 0.0] for _ in range(num_pixels)]
        for y in range(orig_h):
            for x in range(orig_w):
                data[y * fft_w + x] = [float(pixels[y * orig_w + x][c]), 0.0]
        fft2d(data, fft_w, fft_h)
        channels.append(data)

    return channels, orig_w, orig_h, fft_w, fft_h


def fft_to_image(
    channels: list[list[list[float]]], orig_w: int, orig_h: int, fft_w: int, fft_h: int
) -> bytes:
    """Convert FFT channels back to a PNG via inverse FFT."""
    _require_pil()

    # Deep-clone before destructive inverse FFT
    ch = [[list(c) for c in channel] for channel in channels]
    for c in range(len(ch)):
        fft2d(ch[c], fft_w, fft_h, inverse=True)

    img = Image.new("RGB", (orig_w, orig_h))
    px = img.load()
    for y in range(orig_h):
        for x in range(orig_w):
            r = max(0, min(255, round(ch[0][y * fft_w + x][0])))
            g = max(0, min(255, round(ch[1][y * fft_w + x][0])))
            b = max(0, min(255, round(ch[2][y * fft_w + x][0])))
            px[x, y] = (r, g, b)  # type: ignore[index]

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def embed_from_png(png_data: bytes, passphrase: str) -> bytes:
    """Convenience: embed watermark in a PNG, return watermarked PNG."""
    channels, orig_w, orig_h, fft_w, fft_h = image_to_fft(png_data)
    seed = hash_passphrase(passphrase)
    pattern = generate_ring_pattern(seed, 300)
    start_ring = len(pattern) // 2
    embed_watermark(channels, fft_w, fft_h, pattern, 0.1, start_ring)
    return fft_to_image(channels, orig_w, orig_h, fft_w, fft_h)


def detect_from_png(png_data: bytes, passphrase: str) -> DetectResult:
    """Convenience: detect watermark in a PNG."""
    channels, _, _, fft_w, fft_h = image_to_fft(png_data)
    seed = hash_passphrase(passphrase)
    pattern = generate_ring_pattern(seed, 300)
    start_ring = len(pattern) // 2
    return detect_watermark(channels, fft_w, fft_h, pattern, 0.3, start_ring)
