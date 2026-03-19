use std::f64::consts::PI;

/// A complex number represented as (real, imaginary).
#[derive(Clone, Copy, Debug, Default)]
pub struct Complex {
    pub re: f64,
    pub im: f64,
}

impl Complex {
    pub fn new(re: f64, im: f64) -> Self {
        Self { re, im }
    }

    pub fn mul(self, other: Self) -> Self {
        Self {
            re: self.re * other.re - self.im * other.im,
            im: self.re * other.im + self.im * other.re,
        }
    }

    pub fn add(self, other: Self) -> Self {
        Self {
            re: self.re + other.re,
            im: self.im + other.im,
        }
    }

    pub fn sub(self, other: Self) -> Self {
        Self {
            re: self.re - other.re,
            im: self.im - other.im,
        }
    }

    pub fn magnitude(self) -> f64 {
        (self.re * self.re + self.im * self.im).sqrt()
    }
}

/// Radix-2 Cooley-Tukey FFT (in-place, iterative). Input length must be a power of 2.
pub fn fft1d(data: &mut [Complex], inverse: bool) {
    let n = data.len();

    // Bit-reversal permutation
    let mut j: usize = 0;
    for i in 1..n {
        let mut bit = n >> 1;
        while j & bit != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j ^= bit;
        if i < j {
            data.swap(i, j);
        }
    }

    // Butterfly stages
    let mut len = 2;
    while len <= n {
        let half_len = len / 2;
        let angle = (2.0 * PI / len as f64) * if inverse { -1.0 } else { 1.0 };
        let w_base = Complex::new(angle.cos(), angle.sin());

        let mut i = 0;
        while i < n {
            let mut w = Complex::new(1.0, 0.0);
            for jj in 0..half_len {
                let u = data[i + jj];
                let v = w.mul(data[i + jj + half_len]);
                data[i + jj] = u.add(v);
                data[i + jj + half_len] = u.sub(v);
                w = w.mul(w_base);
            }
            i += len;
        }
        len *= 2;
    }

    if inverse {
        let n_f = n as f64;
        for val in data.iter_mut() {
            val.re /= n_f;
            val.im /= n_f;
        }
    }
}

/// 2D FFT: apply 1D FFT to each row, then each column.
pub fn fft2d(data: &mut [Complex], width: usize, height: usize, inverse: bool) {
    // Rows
    for y in 0..height {
        let mut row: Vec<Complex> = (0..width).map(|x| data[y * width + x]).collect();
        fft1d(&mut row, inverse);
        for x in 0..width {
            data[y * width + x] = row[x];
        }
    }
    // Columns
    for x in 0..width {
        let mut col: Vec<Complex> = (0..height).map(|y| data[y * width + x]).collect();
        fft1d(&mut col, inverse);
        for y in 0..height {
            data[y * width + x] = col[y];
        }
    }
}

/// FFT shift: swap quadrants so DC component is at the center. Applying twice reverses it.
pub fn fft_shift(data: &[Complex], width: usize, height: usize) -> Vec<Complex> {
    let mut shifted = vec![Complex::default(); width * height];
    let half_w = width >> 1;
    let half_h = height >> 1;
    for y in 0..height {
        for x in 0..width {
            let new_x = (x + half_w) % width;
            let new_y = (y + half_h) % height;
            shifted[new_y * width + new_x] = data[y * width + x];
        }
    }
    shifted
}

/// Round up to the next power of 2.
pub fn next_pow2(n: usize) -> usize {
    let mut p = 1;
    while p < n {
        p <<= 1;
    }
    p
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_next_pow2() {
        assert_eq!(next_pow2(1), 1);
        assert_eq!(next_pow2(2), 2);
        assert_eq!(next_pow2(3), 4);
        assert_eq!(next_pow2(5), 8);
        assert_eq!(next_pow2(512), 512);
        assert_eq!(next_pow2(513), 1024);
    }

    #[test]
    fn test_fft1d_roundtrip() {
        let original: Vec<Complex> = (0..8)
            .map(|i| Complex::new(i as f64, 0.0))
            .collect();
        let mut data = original.clone();
        fft1d(&mut data, false);
        fft1d(&mut data, true);
        for (a, b) in original.iter().zip(data.iter()) {
            assert!((a.re - b.re).abs() < 1e-10);
            assert!((a.im - b.im).abs() < 1e-10);
        }
    }

    #[test]
    fn test_fft2d_roundtrip() {
        let w = 4;
        let h = 4;
        let original: Vec<Complex> = (0..(w * h))
            .map(|i| Complex::new(i as f64, 0.0))
            .collect();
        let mut data = original.clone();
        fft2d(&mut data, w, h, false);
        fft2d(&mut data, w, h, true);
        for (a, b) in original.iter().zip(data.iter()) {
            assert!((a.re - b.re).abs() < 1e-8);
            assert!((a.im - b.im).abs() < 1e-8);
        }
    }

    #[test]
    fn test_fft_shift_double_roundtrip() {
        let w = 4;
        let h = 4;
        let data: Vec<Complex> = (0..(w * h))
            .map(|i| Complex::new(i as f64, 0.0))
            .collect();
        let shifted = fft_shift(&data, w, h);
        let back = fft_shift(&shifted, w, h);
        for (a, b) in data.iter().zip(back.iter()) {
            assert!((a.re - b.re).abs() < 1e-10);
            assert!((a.im - b.im).abs() < 1e-10);
        }
    }
}
