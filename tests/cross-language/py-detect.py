"""CLI helper: detect watermark in a PNG using Python.
Usage: python py-detect.py <passphrase> <input.png>
Outputs JSON: {"correlation": ..., "confidence": ..., "present": ...}
"""
import json
import sys
import os

# Add the SDK to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "sdks", "python"))

from hiddenmark import detect_from_png


def main():
    if len(sys.argv) != 3:
        print("Usage: python py-detect.py <passphrase> <input.png>", file=sys.stderr)
        sys.exit(1)

    passphrase = sys.argv[1]
    input_path = sys.argv[2]

    with open(input_path, "rb") as f:
        data = f.read()

    result = detect_from_png(data, passphrase)
    print(json.dumps({
        "correlation": result.correlation,
        "confidence": result.confidence,
        "present": result.present,
    }))


if __name__ == "__main__":
    main()
