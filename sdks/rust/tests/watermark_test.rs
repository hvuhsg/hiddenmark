use std::f64::consts::PI;
use std::io::Cursor;

use hiddenmark::fft::{fft1d, fft2d, fft_shift, next_pow2, Complex};
use hiddenmark::image::{detect_from_png, embed_from_png, fft_to_image, image_to_fft};
use hiddenmark::watermark::{
    build_ring_map, detect_watermark, embed_watermark, generate_ring_pattern, hash_passphrase,
    pearson_correlation,
};

#[test]
fn test_prng_pattern_known_passphrase() {
    let seed = hash_passphrase("test-secret-key-for-watermark");
    let pattern = generate_ring_pattern(&seed, 300);
    assert_eq!(&pattern[..10], &[-1, -1, 1, 1, -1, 1, 1, -1, -1, -1]);
}

#[test]
fn test_fft1d_roundtrip() {
    let original: Vec<Complex> = (0..8).map(|i| Complex::new(i as f64, 0.0)).collect();
    let mut data = original.clone();
    fft1d(&mut data, false);
    fft1d(&mut data, true);
    for (a, b) in original.iter().zip(data.iter()) {
        assert!((a.re - b.re).abs() < 1e-10, "re mismatch: {} vs {}", a.re, b.re);
        assert!((a.im - b.im).abs() < 1e-10, "im mismatch: {} vs {}", a.im, b.im);
    }
}

#[test]
fn test_fft2d_roundtrip() {
    let w = 8;
    let h = 8;
    let original: Vec<Complex> = (0..(w * h)).map(|i| Complex::new(i as f64, 0.0)).collect();
    let mut data = original.clone();
    fft2d(&mut data, w, h, false);
    fft2d(&mut data, w, h, true);
    for (a, b) in original.iter().zip(data.iter()) {
        assert!((a.re - b.re).abs() < 1e-8);
        assert!((a.im - b.im).abs() < 1e-8);
    }
}

#[test]
fn test_embed_detect_roundtrip() {
    // Create a simple test image as PNG
    let size: usize = 512;
    let png_data = make_test_png(size);

    let passphrase = "test-secret-key-for-watermark";

    // Embed
    let watermarked = embed_from_png(&png_data, passphrase).expect("embed failed");

    // Detect with correct key
    let result = detect_from_png(&watermarked, passphrase).expect("detect failed");
    assert!(
        result.present,
        "watermark should be detected, correlation={}",
        result.correlation
    );
    assert!(result.correlation > 0.3);

    // Detect with wrong key
    let result_wrong =
        detect_from_png(&watermarked, "completely-different-wrong-key").expect("detect failed");
    assert!(
        !result_wrong.present,
        "watermark should NOT be detected with wrong key, correlation={}",
        result_wrong.correlation
    );

    // Detect on original (unwatermarked)
    let result_orig = detect_from_png(&png_data, passphrase).expect("detect failed");
    assert!(
        !result_orig.present,
        "watermark should NOT be detected on original, correlation={}",
        result_orig.correlation
    );
}

fn make_test_png(size: usize) -> Vec<u8> {
    struct Scale {
        fx: f64,
        fy: f64,
        amp: f64,
    }
    let scales = [
        Scale { fx: 0.005, fy: 0.003, amp: 80.0 },
        Scale { fx: 0.01, fy: 0.015, amp: 50.0 },
        Scale { fx: 0.02, fy: 0.025, amp: 30.0 },
        Scale { fx: 0.05, fy: 0.04, amp: 15.0 },
        Scale { fx: 0.1, fy: 0.08, amp: 8.0 },
        Scale { fx: 0.2, fy: 0.15, amp: 4.0 },
    ];

    let mut pixels = vec![0u8; size * size * 4];
    for y in 0..size {
        for x in 0..size {
            let mut r = 128.0f64;
            let mut g = 128.0f64;
            let mut b = 128.0f64;
            for s in &scales {
                let t = 2.0 * PI;
                r += s.amp * (t * s.fx * x as f64 + t * s.fy * y as f64 * 0.7).sin();
                g += s.amp * (t * s.fx * x as f64 * 0.8 + t * s.fy * y as f64).cos();
                b += s.amp * (t * s.fx * x as f64 * 1.1 + t * s.fy * y as f64 * 0.9 + 1.0).sin();
            }
            let clamp = |v: f64| -> u8 {
                if v < 0.0 { 0 } else if v > 255.0 { 255 } else { v.round() as u8 }
            };
            let px = (y * size + x) * 4;
            pixels[px] = clamp(r);
            pixels[px + 1] = clamp(g);
            pixels[px + 2] = clamp(b);
            pixels[px + 3] = 255;
        }
    }

    let mut output = Vec::new();
    {
        let mut encoder =
            png::Encoder::new(Cursor::new(&mut output), size as u32, size as u32);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().unwrap();
        writer.write_image_data(&pixels).unwrap();
    }
    output
}
