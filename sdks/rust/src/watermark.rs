use sha2::{Digest, Sha256};

use crate::fft::{fft_shift, Complex};

/// Hash a passphrase to SHA-256 bytes.
pub fn hash_passphrase(passphrase: &str) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(passphrase.as_bytes());
    let result = hasher.finalize();
    let mut out = [0u8; 32];
    out.copy_from_slice(&result);
    out
}

/// xorshift128 PRNG seeded from first 16 bytes of a hash (little-endian uint32s).
struct Xorshift128 {
    s0: u32,
    s1: u32,
    s2: u32,
    s3: u32,
}

impl Xorshift128 {
    fn from_seed(seed: &[u8; 32]) -> Self {
        Self {
            s0: u32::from_le_bytes([seed[0], seed[1], seed[2], seed[3]]),
            s1: u32::from_le_bytes([seed[4], seed[5], seed[6], seed[7]]),
            s2: u32::from_le_bytes([seed[8], seed[9], seed[10], seed[11]]),
            s3: u32::from_le_bytes([seed[12], seed[13], seed[14], seed[15]]),
        }
    }

    fn next(&mut self) -> u32 {
        let mut t = self.s3;
        t ^= t << 11;
        t ^= t >> 8;
        self.s3 = self.s2;
        self.s2 = self.s1;
        self.s1 = self.s0;
        t ^= self.s0;
        t ^= self.s0 >> 19;
        self.s0 = t;
        t
    }
}

/// Generate a ring pattern of -1/+1 values from a SHA-256 seed.
pub fn generate_ring_pattern(seed: &[u8; 32], num_rings: usize) -> Vec<i8> {
    let mut prng = Xorshift128::from_seed(seed);
    let mut pattern = vec![0i8; num_rings];
    for i in 0..num_rings {
        pattern[i] = if prng.next() % 2 == 0 { -1 } else { 1 };
    }
    pattern
}

/// Build a map from each pixel in the (shifted) FFT grid to its ring index.
/// Returns -1 for pixels beyond num_rings.
pub fn build_ring_map(width: usize, height: usize, num_rings: usize) -> Vec<i16> {
    let mut map = vec![0i16; width * height];
    let cx = (width >> 1) as f64;
    let cy = (height >> 1) as f64;
    let max_radius = cx.min(cy);
    let ring_width = max_radius / num_rings as f64;

    for y in 0..height {
        for x in 0..width {
            let dx = x as f64 - cx;
            let dy = y as f64 - cy;
            let r = (dx * dx + dy * dy).sqrt();
            let ring = (r / ring_width) as usize;
            map[y * width + x] = if ring < num_rings { ring as i16 } else { -1 };
        }
    }
    map
}

/// Embed watermark by modulating frequency magnitudes per ring (in-place).
/// Only rings in [start_ring, end_ring) are modified.
pub fn embed_watermark(
    channels: &mut [Vec<Complex>],
    width: usize,
    height: usize,
    pattern: &[i8],
    strength: f64,
    start_ring: usize,
    end_ring: usize,
) {
    let num_rings = pattern.len();
    let effective_end = end_ring.min(num_rings);
    let ring_map = build_ring_map(width, height, num_rings);

    for channel in channels.iter_mut() {
        let shifted = fft_shift(channel, width, height);
        let mut modified = shifted;

        for i in 0..(width * height) {
            let ring = ring_map[i];
            if ring < start_ring as i16 || ring >= effective_end as i16 {
                continue;
            }
            let factor = 1.0 + strength * pattern[ring as usize] as f64;
            modified[i].re *= factor;
            modified[i].im *= factor;
        }

        let unshifted = fft_shift(&modified, width, height);
        for i in 0..(width * height) {
            channel[i] = unshifted[i];
        }
    }
}

/// Result of watermark detection.
#[derive(Debug, Clone)]
pub struct DetectResult {
    pub correlation: f64,
    pub confidence: f64,
    pub present: bool,
}

/// Detect watermark by correlating ring magnitude deviations with expected pattern.
/// Only examines rings in [start_ring, end_ring) — must match embed parameters.
pub fn detect_watermark(
    channels: &[Vec<Complex>],
    width: usize,
    height: usize,
    pattern: &[i8],
    threshold: f64,
    start_ring: usize,
    end_ring: usize,
) -> DetectResult {
    let num_rings = pattern.len();
    let effective_end = end_ring.min(num_rings);
    let ring_map = build_ring_map(width, height, num_rings);

    let mut ring_sum = vec![0.0f64; num_rings];
    let mut ring_count = vec![0.0f64; num_rings];

    for channel in channels.iter() {
        let shifted = fft_shift(channel, width, height);
        for i in 0..(width * height) {
            let ring = ring_map[i];
            if ring < start_ring as i16 || ring >= effective_end as i16 {
                continue;
            }
            let mag = shifted[i].magnitude();
            ring_sum[ring as usize] += mag;
            ring_count[ring as usize] += 1.0;
        }
    }

    let mut avg_mag = vec![0.0f64; num_rings];
    for i in start_ring..effective_end {
        avg_mag[i] = if ring_count[i] > 0.0 {
            ring_sum[i] / ring_count[i]
        } else {
            0.0
        };
    }

    // Deviation from local mean (window of +/-5 rings)
    let window_size: i64 = 5;
    let mut deviation = vec![0.0f64; num_rings];
    for i in start_ring..effective_end {
        let lo = (start_ring as i64).max(i as i64 - window_size) as usize;
        let hi = ((effective_end - 1) as i64).min(i as i64 + window_size) as usize;
        let mut local_sum = 0.0;
        let mut local_count = 0.0;
        for j in lo..=hi {
            local_sum += avg_mag[j];
            local_count += 1.0;
        }
        let local_mean = local_sum / local_count;
        deviation[i] = if local_mean > 0.0 {
            (avg_mag[i] - local_mean) / local_mean
        } else {
            0.0
        };
    }

    let observed: Vec<f64> = (start_ring..effective_end).map(|i| deviation[i]).collect();
    let expected: Vec<f64> = (start_ring..effective_end).map(|i| pattern[i] as f64).collect();

    let correlation = pearson_correlation(&observed, &expected);
    DetectResult {
        correlation,
        confidence: correlation.abs(),
        present: correlation.abs() >= threshold,
    }
}

/// Pearson correlation coefficient.
pub fn pearson_correlation(a: &[f64], b: &[f64]) -> f64 {
    let n = a.len();
    if n == 0 {
        return 0.0;
    }
    let sum_a: f64 = a.iter().sum();
    let sum_b: f64 = b.iter().sum();
    let mean_a = sum_a / n as f64;
    let mean_b = sum_b / n as f64;

    let mut num = 0.0;
    let mut den_a = 0.0;
    let mut den_b = 0.0;
    for i in 0..n {
        let da = a[i] - mean_a;
        let db = b[i] - mean_b;
        num += da * db;
        den_a += da * da;
        den_b += db * db;
    }
    let den = (den_a * den_b).sqrt();
    if den == 0.0 {
        0.0
    } else {
        num / den
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_prng_pattern_for_known_passphrase() {
        let seed = hash_passphrase("test-secret-key-for-watermark");
        let pattern = generate_ring_pattern(&seed, 300);
        let first_10: Vec<i8> = pattern[..10].to_vec();
        assert_eq!(first_10, vec![-1, -1, 1, 1, -1, 1, 1, -1, -1, -1]);
    }

    #[test]
    fn test_ring_pattern_length() {
        let seed = hash_passphrase("any-key");
        let pattern = generate_ring_pattern(&seed, 300);
        assert_eq!(pattern.len(), 300);
        for &v in &pattern {
            assert!(v == -1 || v == 1);
        }
    }

    #[test]
    fn test_pearson_correlation_perfect() {
        let a = vec![1.0, 2.0, 3.0, 4.0, 5.0];
        let b = vec![1.0, 2.0, 3.0, 4.0, 5.0];
        let r = pearson_correlation(&a, &b);
        assert!((r - 1.0).abs() < 1e-10);
    }

    #[test]
    fn test_pearson_correlation_inverse() {
        let a = vec![1.0, 2.0, 3.0, 4.0, 5.0];
        let b = vec![5.0, 4.0, 3.0, 2.0, 1.0];
        let r = pearson_correlation(&a, &b);
        assert!((r + 1.0).abs() < 1e-10);
    }

    #[test]
    fn test_build_ring_map_center() {
        let map = build_ring_map(8, 8, 300);
        // Center pixel (4, 4) should be ring 0
        assert_eq!(map[4 * 8 + 4], 0);
    }
}
