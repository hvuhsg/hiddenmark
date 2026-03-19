/**
 * Cross-language tests: verify TypeScript <-> Dart watermark interoperability.
 *
 * Test 1: Embed in TypeScript -> Detect in Dart
 * Test 2: Embed in Dart -> Detect in TypeScript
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
const DART_DIR = join(ROOT, 'sdks', 'dart');

function run(cmd: string, cwd: string = ROOT): string {
	return execSync(cmd, { cwd, encoding: 'utf-8', timeout: 600_000 }).trim();
}

function parseResult(output: string): { correlation: number; confidence: number; present: boolean } {
	const lines = output.trim().split('\n');
	return JSON.parse(lines[lines.length - 1]);
}

describe('cross-language: embed in TypeScript, detect in Dart', () => {
	const tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-dart-'));

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it('Dart detects watermark embedded by TypeScript (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		run(`npx tsx ${join(CROSS_DIR, 'ts-embed.ts')} "${PASSPHRASE}" "${watermarkedPath}"`);

		const output = run(
			`dart run bin/detect.dart "${PASSPHRASE}" "${watermarkedPath}"`,
			DART_DIR
		);
		const result = parseResult(output);
		console.log('  [TS->Dart correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('Dart does NOT detect with wrong key on TS-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		const output = run(
			`dart run bin/detect.dart "${WRONG_PASSPHRASE}" "${watermarkedPath}"`,
			DART_DIR
		);
		const result = parseResult(output);
		console.log('  [TS->Dart wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('Dart does NOT detect in original (unwatermarked) image from TS', () => {
		const originalPath = join(tmpDir, 'ts-watermarked-original.png');
		const output = run(
			`dart run bin/detect.dart "${PASSPHRASE}" "${originalPath}"`,
			DART_DIR
		);
		const result = parseResult(output);
		console.log('  [TS->Dart original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});

describe('cross-language: embed in Dart, detect in TypeScript', () => {
	const tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-dart-'));

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it('TS detects watermark embedded by Dart (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'dart-watermarked.png');
		run(
			`dart run bin/embed.dart "${PASSPHRASE}" "${watermarkedPath}"`,
			DART_DIR
		);

		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [Dart->TS correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('TS does NOT detect with wrong key on Dart-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'dart-watermarked.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${WRONG_PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [Dart->TS wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('TS does NOT detect in original (unwatermarked) image from Dart', () => {
		const originalPath = join(tmpDir, 'dart-watermarked-original.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${originalPath}"`
		);
		const result = parseResult(output);
		console.log('  [Dart->TS original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});
