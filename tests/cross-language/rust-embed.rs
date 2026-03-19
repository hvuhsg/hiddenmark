// CLI helper: generates a test image, embeds a watermark using Rust, saves as PNG.
// Usage: cargo run --bin rust-embed -- <passphrase> <output.png>

use std::f64::consts::PI;
use std::fs;
use std::io::Cursor;
use std::process;

use hiddenmark::image::embed_from_png;

const IMAGE_SIZE: usize = 512;

fn make_test_image(size: usize) -> Vec<u8> {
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
        let mut encoder = png::Encoder::new(Cursor::new(&mut output), size as u32, size as u32);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().unwrap();
        writer.write_image_data(&pixels).unwrap();
    }
    output
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() != 3 {
        eprintln!("Usage: rust-embed <passphrase> <output.png>");
        process::exit(1);
    }
    let passphrase = &args[1];
    let output_path = &args[2];

    let original = make_test_image(IMAGE_SIZE);
    let watermarked = match embed_from_png(&original, passphrase) {
        Ok(data) => data,
        Err(e) => {
            eprintln!("embed error: {}", e);
            process::exit(1);
        }
    };

    if let Err(e) = fs::write(output_path, &watermarked) {
        eprintln!("write error: {}", e);
        process::exit(1);
    }

    // Also save original for negative testing
    let orig_path = output_path.replace(".png", "-original.png");
    if let Err(e) = fs::write(&orig_path, &original) {
        eprintln!("write error: {}", e);
        process::exit(1);
    }

    println!("OK");
}
