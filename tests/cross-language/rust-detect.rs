// CLI helper: detects a watermark in a PNG using Rust.
// Usage: cargo run --bin rust-detect -- <passphrase> <input.png>
// Outputs JSON: { "correlation": ..., "confidence": ..., "present": ... }

use std::fs;
use std::process;

use hiddenmark::image::detect_from_png;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() != 3 {
        eprintln!("Usage: rust-detect <passphrase> <input.png>");
        process::exit(1);
    }
    let passphrase = &args[1];
    let input_path = &args[2];

    let data = match fs::read(input_path) {
        Ok(d) => d,
        Err(e) => {
            eprintln!("read error: {}", e);
            process::exit(1);
        }
    };

    let result = match detect_from_png(&data, passphrase) {
        Ok(r) => r,
        Err(e) => {
            eprintln!("detect error: {}", e);
            process::exit(1);
        }
    };

    println!(
        "{{\"correlation\":{},\"confidence\":{},\"present\":{}}}",
        result.correlation, result.confidence, result.present
    );
}
