"""Python-only watermark correctness tests."""

import io
import math

from PIL import Image

from hiddenmark import (
    detect_watermark,
    embed_watermark,
    generate_ring_pattern,
    hash_passphrase,
)
from hiddenmark.fft import fft2d, next_pow2
from hiddenmark.image import fft_to_image, image_to_fft

PASSPHRASE = "test-secret-key-for-watermark"
WRONG_PASSPHRASE = "completely-different-wrong-key"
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


def embed(img_buf: bytes, pattern: list[int]) -> bytes:
    channels, orig_w, orig_h, fft_w, fft_h = image_to_fft(img_buf)
    start_ring = len(pattern) // 2
    embed_watermark(channels, fft_w, fft_h, pattern, 0.1, start_ring)
    return fft_to_image(channels, orig_w, orig_h, fft_w, fft_h)


def detect(img_buf: bytes, pattern: list[int]):
    channels, _, _, fft_w, fft_h = image_to_fft(img_buf)
    start_ring = len(pattern) // 2
    return detect_watermark(channels, fft_w, fft_h, pattern, 0.3, start_ring)


def test_detects_watermark_with_correct_key():
    original = make_test_image()
    seed = hash_passphrase(PASSPHRASE)
    pattern = generate_ring_pattern(seed)
    watermarked = embed(original, pattern)
    result = detect(watermarked, pattern)
    print(f"  [correct key]  correlation: {result.correlation:.4f}")
    assert result.present
    assert result.correlation > 0.3


def test_does_not_detect_in_original():
    original = make_test_image()
    seed = hash_passphrase(PASSPHRASE)
    pattern = generate_ring_pattern(seed)
    result = detect(original, pattern)
    print(f"  [no watermark] correlation: {result.correlation:.4f}")
    assert not result.present
    assert result.confidence < 0.3


def test_does_not_detect_with_wrong_key():
    original = make_test_image()
    seed = hash_passphrase(PASSPHRASE)
    wrong_seed = hash_passphrase(WRONG_PASSPHRASE)
    pattern = generate_ring_pattern(seed)
    wrong_pattern = generate_ring_pattern(wrong_seed)
    watermarked = embed(original, pattern)
    result = detect(watermarked, wrong_pattern)
    print(f"  [wrong key]    correlation: {result.correlation:.4f}")
    assert not result.present
    assert result.confidence < 0.3


def test_wrong_key_on_original():
    original = make_test_image()
    wrong_seed = hash_passphrase(WRONG_PASSPHRASE)
    wrong_pattern = generate_ring_pattern(wrong_seed)
    result = detect(original, wrong_pattern)
    print(f"  [orig+wrong]   correlation: {result.correlation:.4f}")
    assert not result.present


def test_prng_matches_typescript():
    """Verify PRNG produces same pattern as TypeScript/Go."""
    seed = hash_passphrase(PASSPHRASE)
    pattern = generate_ring_pattern(seed)
    print(f"  first 10 pattern values: {pattern[:10]}")
    # Must match Go output: [-1 -1 1 1 -1 1 1 -1 -1 -1]
    assert pattern[:10] == [-1, -1, 1, 1, -1, 1, 1, -1, -1, -1]
    for v in pattern:
        assert v in (-1, 1)
