#!/usr/bin/env npx tsx
/**
 * Reads watermark.config.json and generates language-specific config files
 * for all SDKs and the TypeScript core.
 *
 * Run: npx tsx scripts/generate-config.ts
 */
import { readFileSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(readFileSync(resolve(ROOT, 'watermark.config.json'), 'utf-8'));

const { strength, startRing, endRing, threshold, numRings } = config;

const HEADER = (comment: string) =>
	`${comment} AUTO-GENERATED from watermark.config.json — do not edit manually.\n${comment} Run: npx tsx scripts/generate-config.ts\n`;

// ── TypeScript ──────────────────────────────────────────────────────────────

writeFileSync(
	resolve(ROOT, 'src/lib/watermark/config.ts'),
	`${HEADER('//')}
export const DEFAULT_STRENGTH = ${strength};
export const DEFAULT_START_RING = ${startRing};
export const DEFAULT_END_RING = ${endRing};
export const DEFAULT_THRESHOLD = ${threshold};
export const DEFAULT_NUM_RINGS = ${numRings};
`
);

// ── Go ──────────────────────────────────────────────────────────────────────

writeFileSync(
	resolve(ROOT, 'sdks/go/hiddenmark/config.go'),
	`${HEADER('//')}
package hiddenmark

const (
	DefaultStrength  = ${strength}
	DefaultStartRing = ${startRing}
	DefaultEndRing   = ${endRing}
	DefaultThreshold = ${threshold}
	DefaultNumRings  = ${numRings}
)
`
);

// ── Python ──────────────────────────────────────────────────────────────────

writeFileSync(
	resolve(ROOT, 'sdks/python/hiddenmark/config.py'),
	`${HEADER('#')}

DEFAULT_STRENGTH = ${strength}
DEFAULT_START_RING = ${startRing}
DEFAULT_END_RING = ${endRing}
DEFAULT_THRESHOLD = ${threshold}
DEFAULT_NUM_RINGS = ${numRings}
`
);

// ── Rust ────────────────────────────────────────────────────────────────────

writeFileSync(
	resolve(ROOT, 'sdks/rust/src/config.rs'),
	`${HEADER('//')}

pub const DEFAULT_STRENGTH: f64 = ${strength};
pub const DEFAULT_START_RING: usize = ${startRing};
pub const DEFAULT_END_RING: usize = ${endRing};
pub const DEFAULT_THRESHOLD: f64 = ${threshold};
pub const DEFAULT_NUM_RINGS: usize = ${numRings};
`
);

// ── C++ ─────────────────────────────────────────────────────────────────────

writeFileSync(
	resolve(ROOT, 'sdks/cpp/include/hiddenmark/config.hpp'),
	`${HEADER('//')}
#pragma once

namespace hiddenmark {

constexpr double DEFAULT_STRENGTH = ${strength};
constexpr int DEFAULT_START_RING = ${startRing};
constexpr int DEFAULT_END_RING = ${endRing};
constexpr double DEFAULT_THRESHOLD = ${threshold};
constexpr int DEFAULT_NUM_RINGS = ${numRings};

} // namespace hiddenmark
`
);

// ── Dart ────────────────────────────────────────────────────────────────────

writeFileSync(
	resolve(ROOT, 'sdks/dart/lib/src/config.dart'),
	`${HEADER('//')}

const double defaultStrength = ${strength};
const int defaultStartRing = ${startRing};
const int defaultEndRing = ${endRing};
const double defaultThreshold = ${threshold};
const int defaultNumRings = ${numRings};
`
);

// ── Java ────────────────────────────────────────────────────────────────────

writeFileSync(
	resolve(ROOT, 'sdks/java/src/hiddenmark/Config.java'),
	`${HEADER('//')}
package hiddenmark;

public final class Config {
    public static final double DEFAULT_STRENGTH = ${strength};
    public static final int DEFAULT_START_RING = ${startRing};
    public static final int DEFAULT_END_RING = ${endRing};
    public static final double DEFAULT_THRESHOLD = ${threshold};
    public static final int DEFAULT_NUM_RINGS = ${numRings};

    private Config() {}
}
`
);

// ── Kotlin ──────────────────────────────────────────────────────────────────

writeFileSync(
	resolve(ROOT, 'sdks/kotlin/src/main/kotlin/hiddenmark/Config.kt'),
	`${HEADER('//')}
package hiddenmark

object Config {
    const val DEFAULT_STRENGTH = ${strength}
    const val DEFAULT_START_RING = ${startRing}
    const val DEFAULT_END_RING = ${endRing}
    const val DEFAULT_THRESHOLD = ${threshold}
    const val DEFAULT_NUM_RINGS = ${numRings}
}
`
);

// ── Swift ───────────────────────────────────────────────────────────────────

writeFileSync(
	resolve(ROOT, 'sdks/swift/Sources/Hiddenmark/Config.swift'),
	`${HEADER('//')}

public enum WatermarkConfig {
    public static let defaultStrength: Double = ${strength}
    public static let defaultStartRing: Int = ${startRing}
    public static let defaultEndRing: Int = ${endRing}
    public static let defaultThreshold: Double = ${threshold}
    public static let defaultNumRings: Int = ${numRings}
}
`
);

console.log('Generated config files for all SDKs from watermark.config.json');
