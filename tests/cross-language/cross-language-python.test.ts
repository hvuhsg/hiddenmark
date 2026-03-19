/**
 * Cross-language tests: verify TypeScript ↔ Python watermark interoperability.
 *
 * Test 1: Embed in TypeScript → Detect in Python
 * Test 2: Embed in Python → Detect in TypeScript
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
const PYTHON = join(ROOT, 'sdks', 'python', '.venv', 'bin', 'python');

function run(cmd: string, cwd: string = ROOT): string {
	return execSync(cmd, { cwd, encoding: 'utf-8', timeout: 600_000 }).trim();
}

function parseResult(output: string): { correlation: number; confidence: number; present: boolean } {
	const lines = output.trim().split('\n');
	return JSON.parse(lines[lines.length - 1]);
}

describe('cross-language: embed in TypeScript, detect in Python', () => {
	const tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-py-'));

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it('Python detects watermark embedded by TypeScript (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		run(`npx tsx ${join(CROSS_DIR, 'ts-embed.ts')} "${PASSPHRASE}" "${watermarkedPath}"`);

		const output = run(
			`${PYTHON} ${join(CROSS_DIR, 'py-detect.py')} "${PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [TS→Py correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('Python does NOT detect with wrong key on TS-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		const output = run(
			`${PYTHON} ${join(CROSS_DIR, 'py-detect.py')} "${WRONG_PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [TS→Py wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('Python does NOT detect in original (unwatermarked) image from TS', () => {
		const originalPath = join(tmpDir, 'ts-watermarked-original.png');
		const output = run(
			`${PYTHON} ${join(CROSS_DIR, 'py-detect.py')} "${PASSPHRASE}" "${originalPath}"`
		);
		const result = parseResult(output);
		console.log('  [TS→Py original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});

describe('cross-language: embed in Python, detect in TypeScript', () => {
	const tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-py-'));

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it('TS detects watermark embedded by Python (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'py-watermarked.png');
		run(
			`${PYTHON} ${join(CROSS_DIR, 'py-embed.py')} "${PASSPHRASE}" "${watermarkedPath}"`
		);

		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [Py→TS correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('TS does NOT detect with wrong key on Python-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'py-watermarked.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${WRONG_PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [Py→TS wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('TS does NOT detect in original (unwatermarked) image from Python', () => {
		const originalPath = join(tmpDir, 'py-watermarked-original.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${originalPath}"`
		);
		const result = parseResult(output);
		console.log('  [Py→TS original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});
