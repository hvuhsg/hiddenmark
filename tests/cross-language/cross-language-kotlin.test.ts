/**
 * Cross-language tests: verify TypeScript <-> Kotlin watermark interoperability.
 *
 * Test 1: Embed in TypeScript -> Detect in Kotlin
 * Test 2: Embed in Kotlin -> Detect in TypeScript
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
const KOTLIN_SDK = join(ROOT, 'sdks', 'kotlin');

function run(cmd: string, cwd: string = ROOT): string {
	return execSync(cmd, { cwd, encoding: 'utf-8', timeout: 600_000 }).trim();
}

function parseResult(output: string): { correlation: number; confidence: number; present: boolean } {
	// Strip terminal escape codes (gradle adds \x1b]9;4;0\x07 etc.)
	const clean = output.replace(/\x1b\][^\x07]*\x07|\]\d[;\d]*/g, '').trim();
	const lines = clean.split('\n').filter((l) => l.trim().length > 0);
	return JSON.parse(lines[lines.length - 1]);
}

function kotlinRun(args: string): string {
	return run(`./gradlew -q --console=plain run --args="${args}"`, KOTLIN_SDK);
}

beforeAll(() => {
	// Build the Kotlin SDK once
	run('./gradlew build -x test', KOTLIN_SDK);
});

describe('cross-language: embed in TypeScript, detect in Kotlin', () => {
	const tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-kt-'));

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it('Kotlin detects watermark embedded by TypeScript (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		run(`npx tsx ${join(CROSS_DIR, 'ts-embed.ts')} "${PASSPHRASE}" "${watermarkedPath}"`);

		const output = kotlinRun(`detect ${PASSPHRASE} ${watermarkedPath}`);
		const result = parseResult(output);
		console.log('  [TS->Kt correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('Kotlin does NOT detect with wrong key on TS-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		const output = kotlinRun(`detect ${WRONG_PASSPHRASE} ${watermarkedPath}`);
		const result = parseResult(output);
		console.log('  [TS->Kt wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('Kotlin does NOT detect in original (unwatermarked) image from TS', () => {
		const originalPath = join(tmpDir, 'ts-watermarked-original.png');
		const output = kotlinRun(`detect ${PASSPHRASE} ${originalPath}`);
		const result = parseResult(output);
		console.log('  [TS->Kt original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});

describe('cross-language: embed in Kotlin, detect in TypeScript', () => {
	const tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-kt-'));

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it('TS detects watermark embedded by Kotlin (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'kt-watermarked.png');
		kotlinRun(`embed ${PASSPHRASE} ${watermarkedPath}`);

		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [Kt->TS correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('TS does NOT detect with wrong key on Kotlin-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'kt-watermarked.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${WRONG_PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [Kt->TS wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('TS does NOT detect in original (unwatermarked) image from Kotlin', () => {
		const originalPath = join(tmpDir, 'kt-watermarked-original.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${originalPath}"`
		);
		const result = parseResult(output);
		console.log('  [Kt->TS original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});
