"""Pure-Python FFT implementation matching the TypeScript version."""

from __future__ import annotations

import math


def next_pow2(n: int) -> int:
    """Round up to the next power of 2."""
    p = 1
    while p < n:
        p <<= 1
    return p


def fft1d(data: list[list[float]], inverse: bool = False) -> None:
    """Radix-2 Cooley-Tukey FFT (in-place, iterative). Length must be power of 2.

    Each element is [real, imaginary].
    """
    n = len(data)

    # Bit-reversal permutation
    j = 0
    for i in range(1, n):
        bit = n >> 1
        while j & bit:
            j ^= bit
            bit >>= 1
        j ^= bit
        if i < j:
            data[i], data[j] = data[j], data[i]

    length = 2
    while length <= n:
        half_len = length // 2
        angle = (2 * math.pi / length) * (-1 if inverse else 1)
        w_base_re = math.cos(angle)
        w_base_im = math.sin(angle)
        for i in range(0, n, length):
            w_re, w_im = 1.0, 0.0
            for jj in range(half_len):
                # u = data[i + jj]
                u_re = data[i + jj][0]
                u_im = data[i + jj][1]
                # v = w * data[i + jj + half_len]
                d_re = data[i + jj + half_len][0]
                d_im = data[i + jj + half_len][1]
                v_re = w_re * d_re - w_im * d_im
                v_im = w_re * d_im + w_im * d_re
                data[i + jj] = [u_re + v_re, u_im + v_im]
                data[i + jj + half_len] = [u_re - v_re, u_im - v_im]
                # w *= w_base
                new_w_re = w_re * w_base_re - w_im * w_base_im
                w_im = w_re * w_base_im + w_im * w_base_re
                w_re = new_w_re
        length *= 2

    if inverse:
        for i in range(n):
            data[i][0] /= n
            data[i][1] /= n


def fft2d(data: list[list[float]], width: int, height: int, inverse: bool = False) -> None:
    """2D FFT: apply 1D FFT to each row, then each column."""
    # Rows
    for y in range(height):
        row = [data[y * width + x] for x in range(width)]
        fft1d(row, inverse)
        for x in range(width):
            data[y * width + x] = row[x]
    # Columns
    for x in range(width):
        col = [data[y * width + x] for y in range(height)]
        fft1d(col, inverse)
        for y in range(height):
            data[y * width + x] = col[y]


def fft_shift(data: list[list[float]], width: int, height: int) -> list[list[float]]:
    """Swap quadrants so DC component is at center. Applying twice reverses it."""
    shifted: list[list[float]] = [[0.0, 0.0]] * (width * height)
    half_w = width >> 1
    half_h = height >> 1
    for y in range(height):
        for x in range(width):
            new_x = (x + half_w) % width
            new_y = (y + half_h) % height
            shifted[new_y * width + new_x] = data[y * width + x]
    return shifted
