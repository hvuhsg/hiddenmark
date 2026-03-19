/**
 * Cross-language tests: verify TypeScript <-> Swift watermark interoperability.
 *
 * Test 1: Embed in TypeScript -> Detect in Swift
 * Test 2: Embed in Swift -> Detect in TypeScript
 */
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { execSync } from 'child_process';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

const PASSPHRASE = 'test-secret-key-for-watermark';
const WRONG_PASSPHRASE = 'completely-different-wrong-key';
const ROOT = join(__dirname, '..', '..');
const CROSS_DIR = __dirname;
const SWIFT_SDK = join(ROOT, 'sdks', 'swift');

function run(cmd: string, cwd: string = ROOT): string {
	return execSync(cmd, { cwd, encoding: 'utf-8', timeout: 600_000 }).trim();
}

function parseResult(output: string): { correlation: number; confidence: number; present: boolean } {
	const lines = output.trim().split('\n');
	return JSON.parse(lines[lines.length - 1]);
}

// Build Swift SDK once before all tests
beforeAll(() => {
	run(`swift build -c release`, SWIFT_SDK);
}, 600_000);

describe('cross-language: embed in TypeScript, detect in Swift', () => {
	const tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-swift-'));

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it('Swift detects watermark embedded by TypeScript (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		run(`npx tsx ${join(CROSS_DIR, 'ts-embed.ts')} "${PASSPHRASE}" "${watermarkedPath}"`);

		const output = run(
			`swift run -c release SwiftDetect "${PASSPHRASE}" "${watermarkedPath}"`,
			SWIFT_SDK
		);
		const result = parseResult(output);
		console.log('  [TS->Swift correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('Swift does NOT detect with wrong key on TS-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		const output = run(
			`swift run -c release SwiftDetect "${WRONG_PASSPHRASE}" "${watermarkedPath}"`,
			SWIFT_SDK
		);
		const result = parseResult(output);
		console.log('  [TS->Swift wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('Swift does NOT detect in original (unwatermarked) image from TS', () => {
		const originalPath = join(tmpDir, 'ts-watermarked-original.png');
		const output = run(
			`swift run -c release SwiftDetect "${PASSPHRASE}" "${originalPath}"`,
			SWIFT_SDK
		);
		const result = parseResult(output);
		console.log('  [TS->Swift original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});

describe('cross-language: embed in Swift, detect in TypeScript', () => {
	const tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-swift-'));

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it('TS detects watermark embedded by Swift (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'swift-watermarked.png');
		run(
			`swift run -c release SwiftEmbed "${PASSPHRASE}" "${watermarkedPath}"`,
			SWIFT_SDK
		);

		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [Swift->TS correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('TS does NOT detect with wrong key on Swift-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'swift-watermarked.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${WRONG_PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [Swift->TS wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('TS does NOT detect in original (unwatermarked) image from Swift', () => {
		const originalPath = join(tmpDir, 'swift-watermarked-original.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${originalPath}"`
		);
		const result = parseResult(output);
		console.log('  [Swift->TS original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});
