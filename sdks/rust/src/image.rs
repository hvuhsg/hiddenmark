use std::io::Cursor;

use crate::fft::{fft2d, next_pow2, Complex};
use crate::config::{
    DEFAULT_END_RING, DEFAULT_NUM_RINGS, DEFAULT_START_RING, DEFAULT_STRENGTH, DEFAULT_THRESHOLD,
};
use crate::watermark::{
    detect_watermark, embed_watermark, generate_ring_pattern, hash_passphrase, DetectResult,
};

/// Decode a PNG from bytes and return per-channel FFT data.
/// Returns (channels, orig_w, orig_h, fft_w, fft_h).
pub fn image_to_fft(
    png_data: &[u8],
) -> Result<(Vec<Vec<Complex>>, usize, usize, usize, usize), String> {
    let decoder = png::Decoder::new(Cursor::new(png_data));
    let mut reader = decoder.read_info().map_err(|e| e.to_string())?;
    let mut buf = vec![0u8; reader.output_buffer_size()];
    let info = reader.next_frame(&mut buf).map_err(|e| e.to_string())?;
    let buf = &buf[..info.buffer_size()];

    let orig_w = info.width as usize;
    let orig_h = info.height as usize;
    let fft_w = next_pow2(orig_w);
    let fft_h = next_pow2(orig_h);
    let num_pixels = fft_w * fft_h;

    let bytes_per_pixel = match info.color_type {
        png::ColorType::Rgb => 3,
        png::ColorType::Rgba => 4,
        other => return Err(format!("Unsupported color type: {:?}", other)),
    };

    let mut channels = vec![vec![Complex::default(); num_pixels]; 3];

    for y in 0..orig_h {
        for x in 0..orig_w {
            let offset = (y * orig_w + x) * bytes_per_pixel;
            let r = buf[offset] as f64;
            let g = buf[offset + 1] as f64;
            let b = buf[offset + 2] as f64;
            channels[0][y * fft_w + x] = Complex::new(r, 0.0);
            channels[1][y * fft_w + x] = Complex::new(g, 0.0);
            channels[2][y * fft_w + x] = Complex::new(b, 0.0);
        }
    }

    for c in 0..3 {
        fft2d(&mut channels[c], fft_w, fft_h, false);
    }

    Ok((channels, orig_w, orig_h, fft_w, fft_h))
}

/// Convert FFT channels back to a PNG image via inverse FFT.
pub fn fft_to_image(
    channels: &[Vec<Complex>],
    orig_w: usize,
    orig_h: usize,
    fft_w: usize,
    fft_h: usize,
) -> Result<Vec<u8>, String> {
    // Deep-clone before destructive inverse FFT
    let mut ch: Vec<Vec<Complex>> = channels.iter().map(|c| c.clone()).collect();
    for c in 0..3 {
        fft2d(&mut ch[c], fft_w, fft_h, true);
    }

    // Build RGBA pixel data
    let mut pixels = vec![0u8; orig_w * orig_h * 4];
    for y in 0..orig_h {
        for x in 0..orig_w {
            let idx = y * fft_w + x;
            let r = clamp(ch[0][idx].re.round());
            let g = clamp(ch[1][idx].re.round());
            let b = clamp(ch[2][idx].re.round());
            let px = (y * orig_w + x) * 4;
            pixels[px] = r;
            pixels[px + 1] = g;
            pixels[px + 2] = b;
            pixels[px + 3] = 255;
        }
    }

    // Encode PNG
    let mut output = Vec::new();
    {
        let mut encoder = png::Encoder::new(Cursor::new(&mut output), orig_w as u32, orig_h as u32);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().map_err(|e| e.to_string())?;
        writer
            .write_image_data(&pixels)
            .map_err(|e| e.to_string())?;
    }

    Ok(output)
}

fn clamp(v: f64) -> u8 {
    if v < 0.0 {
        0
    } else if v > 255.0 {
        255
    } else {
        v as u8
    }
}

/// Convenience function: takes PNG bytes, embeds watermark, returns PNG bytes.
pub fn embed_from_png(png_data: &[u8], passphrase: &str) -> Result<Vec<u8>, String> {
    let (mut channels, orig_w, orig_h, fft_w, fft_h) = image_to_fft(png_data)?;

    let seed = hash_passphrase(passphrase);
    let pattern = generate_ring_pattern(&seed, DEFAULT_NUM_RINGS);
    embed_watermark(&mut channels, fft_w, fft_h, &pattern, DEFAULT_STRENGTH, DEFAULT_START_RING, DEFAULT_END_RING);
    fft_to_image(&channels, orig_w, orig_h, fft_w, fft_h)
}

/// Convenience function: takes PNG bytes, detects watermark.
pub fn detect_from_png(png_data: &[u8], passphrase: &str) -> Result<DetectResult, String> {
    let (channels, _orig_w, _orig_h, fft_w, fft_h) = image_to_fft(png_data)?;

    let seed = hash_passphrase(passphrase);
    let pattern = generate_ring_pattern(&seed, DEFAULT_NUM_RINGS);

    Ok(detect_watermark(
        &channels, fft_w, fft_h, &pattern, DEFAULT_THRESHOLD, DEFAULT_START_RING, DEFAULT_END_RING,
    ))
}
