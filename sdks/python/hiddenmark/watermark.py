"""Watermark embedding and detection matching the TypeScript implementation."""

from __future__ import annotations

import hashlib
import math
from dataclasses import dataclass

from .fft import fft_shift
from .config import (
    DEFAULT_STRENGTH,
    DEFAULT_START_RING,
    DEFAULT_END_RING,
    DEFAULT_THRESHOLD,
    DEFAULT_NUM_RINGS,
)


class _Xorshift128:
    """xorshift128 PRNG seeded from first 16 bytes of a hash."""

    def __init__(self, seed: bytes) -> None:
        # Read as little-endian uint32
        self.s0 = int.from_bytes(seed[0:4], "little") & 0xFFFFFFFF
        self.s1 = int.from_bytes(seed[4:8], "little") & 0xFFFFFFFF
        self.s2 = int.from_bytes(seed[8:12], "little") & 0xFFFFFFFF
        self.s3 = int.from_bytes(seed[12:16], "little") & 0xFFFFFFFF

    def next(self) -> int:
        t = self.s3
        t ^= (t << 11) & 0xFFFFFFFF
        t ^= (t >> 8)
        self.s3 = self.s2
        self.s2 = self.s1
        self.s1 = self.s0
        t ^= self.s0
        t ^= (self.s0 >> 19)
        self.s0 = t & 0xFFFFFFFF
        return self.s0


def hash_passphrase(passphrase: str) -> bytes:
    """Hash a passphrase to SHA-256 bytes."""
    return hashlib.sha256(passphrase.encode("utf-8")).digest()


def generate_ring_pattern(seed: bytes, num_rings: int = DEFAULT_NUM_RINGS) -> list[int]:
    """Generate a ring pattern of -1/+1 values from a SHA-256 seed."""
    prng = _Xorshift128(seed)
    pattern = []
    for _ in range(num_rings):
        pattern.append(-1 if prng.next() % 2 == 0 else 1)
    return pattern


def build_ring_map(width: int, height: int, num_rings: int = DEFAULT_NUM_RINGS) -> list[int]:
    """Map each pixel in the (shifted) FFT grid to its ring index. -1 if beyond."""
    ring_map = [0] * (width * height)
    cx = width >> 1
    cy = height >> 1
    max_radius = min(cx, cy)
    ring_width = max_radius / num_rings

    for y in range(height):
        for x in range(width):
            dx = x - cx
            dy = y - cy
            r = math.sqrt(dx * dx + dy * dy)
            ring = int(math.floor(r / ring_width))
            ring_map[y * width + x] = ring if ring < num_rings else -1
    return ring_map


def embed_watermark(
    channels: list[list[list[float]]],
    width: int,
    height: int,
    pattern: list[int],
    strength: float = DEFAULT_STRENGTH,
    start_ring: int | None = None,
    end_ring: int | None = None,
) -> None:
    """Embed watermark by modulating frequency magnitudes per ring (in-place).

    Only rings in [start_ring, end_ring) are modified.
    """
    num_rings = len(pattern)
    if start_ring is None:
        start_ring = DEFAULT_START_RING
    if end_ring is None:
        end_ring = DEFAULT_END_RING
    effective_end = min(end_ring, num_rings)
    ring_map = build_ring_map(width, height, num_rings)

    for c in range(len(channels)):
        shifted = fft_shift(channels[c], width, height)

        for i in range(width * height):
            ring = ring_map[i]
            if ring < start_ring or ring >= effective_end:
                continue
            factor = 1.0 + strength * pattern[ring]
            shifted[i] = [shifted[i][0] * factor, shifted[i][1] * factor]

        unshifted = fft_shift(shifted, width, height)
        for i in range(width * height):
            channels[c][i] = unshifted[i]


@dataclass
class DetectResult:
    correlation: float
    confidence: float
    present: bool


def detect_watermark(
    channels: list[list[list[float]]],
    width: int,
    height: int,
    pattern: list[int],
    threshold: float = DEFAULT_THRESHOLD,
    start_ring: int | None = None,
    end_ring: int | None = None,
) -> DetectResult:
    """Detect watermark by correlating ring magnitude deviations with expected pattern.

    Only examines rings in [start_ring, end_ring) — must match embed parameters.
    """
    num_rings = len(pattern)
    if start_ring is None:
        start_ring = DEFAULT_START_RING
    if end_ring is None:
        end_ring = DEFAULT_END_RING
    effective_end = min(end_ring, num_rings)
    ring_map = build_ring_map(width, height, num_rings)

    ring_sum = [0.0] * num_rings
    ring_count = [0.0] * num_rings

    for c in range(len(channels)):
        shifted = fft_shift(channels[c], width, height)
        for i in range(width * height):
            ring = ring_map[i]
            if ring < start_ring or ring >= effective_end:
                continue
            mag = math.sqrt(shifted[i][0] ** 2 + shifted[i][1] ** 2)
            ring_sum[ring] += mag
            ring_count[ring] += 1

    avg_mag = [0.0] * num_rings
    for i in range(start_ring, effective_end):
        if ring_count[i] > 0:
            avg_mag[i] = ring_sum[i] / ring_count[i]

    # Deviation from local mean (window ±5 rings)
    window_size = 5
    deviation = [0.0] * num_rings
    for i in range(start_ring, effective_end):
        local_sum = 0.0
        local_count = 0
        j_min = max(start_ring, i - window_size)
        j_max = min(effective_end - 1, i + window_size)
        for j in range(j_min, j_max + 1):
            local_sum += avg_mag[j]
            local_count += 1
        local_mean = local_sum / local_count
        if local_mean > 0:
            deviation[i] = (avg_mag[i] - local_mean) / local_mean

    observed = [deviation[i] for i in range(start_ring, effective_end)]
    expected = [float(pattern[i]) for i in range(start_ring, effective_end)]

    correlation = pearson_correlation(observed, expected)
    return DetectResult(
        correlation=correlation,
        confidence=abs(correlation),
        present=abs(correlation) >= threshold,
    )


def pearson_correlation(a: list[float], b: list[float]) -> float:
    """Pearson correlation coefficient."""
    n = len(a)
    if n == 0:
        return 0.0
    sum_a = sum(a)
    sum_b = sum(b)
    mean_a = sum_a / n
    mean_b = sum_b / n
    num = 0.0
    den_a = 0.0
    den_b = 0.0
    for i in range(n):
        da = a[i] - mean_a
        db = b[i] - mean_b
        num += da * db
        den_a += da * da
        den_b += db * db
    den = math.sqrt(den_a * den_b)
    if den == 0:
        return 0.0
    return num / den
