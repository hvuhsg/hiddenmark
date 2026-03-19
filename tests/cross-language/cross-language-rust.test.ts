/**
 * Cross-language tests: verify TypeScript <-> Rust watermark interoperability.
 *
 * Test 1: Embed in TypeScript -> Detect in Rust
 * Test 2: Embed in Rust -> Detect in TypeScript
 */
import { describe, it, expect, afterAll } from 'vitest';
import { execSync } from 'child_process';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

const PASSPHRASE = 'test-secret-key-for-watermark';
const WRONG_PASSPHRASE = 'completely-different-wrong-key';
const ROOT = join(__dirname, '..', '..');
const CROSS_DIR = __dirname;
const RUST_SDK_DIR = join(ROOT, 'sdks', 'rust');

function run(cmd: string, cwd: string = ROOT): string {
	return execSync(cmd, { cwd, encoding: 'utf-8', timeout: 600_000 }).trim();
}

function parseResult(output: string): { correlation: number; confidence: number; present: boolean } {
	const lines = output.trim().split('\n');
	return JSON.parse(lines[lines.length - 1]);
}

// Build Rust binaries once before all tests
run('cargo build --release --bin rust-embed --bin rust-detect', RUST_SDK_DIR);

const RUST_EMBED = join(RUST_SDK_DIR, 'target', 'release', 'rust-embed');
const RUST_DETECT = join(RUST_SDK_DIR, 'target', 'release', 'rust-detect');

describe('cross-language: embed in TypeScript, detect in Rust', () => {
	const tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-rust-'));

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it('Rust detects watermark embedded by TypeScript (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		run(`npx tsx ${join(CROSS_DIR, 'ts-embed.ts')} "${PASSPHRASE}" "${watermarkedPath}"`);

		const output = run(`"${RUST_DETECT}" "${PASSPHRASE}" "${watermarkedPath}"`);
		const result = parseResult(output);
		console.log('  [TS->Rust correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('Rust does NOT detect with wrong key on TS-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		const output = run(`"${RUST_DETECT}" "${WRONG_PASSPHRASE}" "${watermarkedPath}"`);
		const result = parseResult(output);
		console.log('  [TS->Rust wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('Rust does NOT detect in original (unwatermarked) image from TS', () => {
		const originalPath = join(tmpDir, 'ts-watermarked-original.png');
		const output = run(`"${RUST_DETECT}" "${PASSPHRASE}" "${originalPath}"`);
		const result = parseResult(output);
		console.log('  [TS->Rust original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});

describe('cross-language: embed in Rust, detect in TypeScript', () => {
	const tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-rust-'));

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it('TS detects watermark embedded by Rust (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'rust-watermarked.png');
		run(`"${RUST_EMBED}" "${PASSPHRASE}" "${watermarkedPath}"`);

		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [Rust->TS correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('TS does NOT detect with wrong key on Rust-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'rust-watermarked.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${WRONG_PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [Rust->TS wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('TS does NOT detect in original (unwatermarked) image from Rust', () => {
		const originalPath = join(tmpDir, 'rust-watermarked-original.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${originalPath}"`
		);
		const result = parseResult(output);
		console.log('  [Rust->TS original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});
