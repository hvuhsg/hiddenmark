/**
 * Cross-language tests: verify TypeScript ↔ Go watermark interoperability.
 *
 * Test 1: Embed in TypeScript → Detect in Go
 * Test 2: Embed in Go → Detect in TypeScript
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

function run(cmd: string, cwd: string = ROOT): string {
	return execSync(cmd, { cwd, encoding: 'utf-8', timeout: 120_000 }).trim();
}

function parseResult(output: string): { correlation: number; confidence: number; present: boolean } {
	// The JSON may be on the last line; skip any preceding output
	const lines = output.trim().split('\n');
	return JSON.parse(lines[lines.length - 1]);
}

describe('cross-language: embed in TypeScript, detect in Go', () => {
	let tmpDir: string;

	tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-'));

	it('Go detects watermark embedded by TypeScript (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		run(`npx tsx ${join(CROSS_DIR, 'ts-embed.ts')} "${PASSPHRASE}" "${watermarkedPath}"`);

		const output = run(
			`go run ${join(CROSS_DIR, 'go-detect.go')} "${PASSPHRASE}" "${watermarkedPath}"`,
			CROSS_DIR
		);
		const result = parseResult(output);
		console.log('  [TS→Go correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('Go does NOT detect with wrong key on TS-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		const output = run(
			`go run ${join(CROSS_DIR, 'go-detect.go')} "${WRONG_PASSPHRASE}" "${watermarkedPath}"`,
			CROSS_DIR
		);
		const result = parseResult(output);
		console.log('  [TS→Go wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('Go does NOT detect in original (unwatermarked) image from TS', () => {
		const originalPath = join(tmpDir, 'ts-watermarked-original.png');
		const output = run(
			`go run ${join(CROSS_DIR, 'go-detect.go')} "${PASSPHRASE}" "${originalPath}"`,
			CROSS_DIR
		);
		const result = parseResult(output);
		console.log('  [TS→Go original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});

	// cleanup
	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});
});

describe('cross-language: embed in Go, detect in TypeScript', () => {
	let tmpDir: string;

	tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-'));

	it('TS detects watermark embedded by Go (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'go-watermarked.png');
		run(
			`go run ${join(CROSS_DIR, 'go-embed.go')} "${PASSPHRASE}" "${watermarkedPath}"`,
			CROSS_DIR
		);

		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [Go→TS correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('TS does NOT detect with wrong key on Go-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'go-watermarked.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${WRONG_PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [Go→TS wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('TS does NOT detect in original (unwatermarked) image from Go', () => {
		const originalPath = join(tmpDir, 'go-watermarked-original.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${originalPath}"`
		);
		const result = parseResult(output);
		console.log('  [Go→TS original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});
});
