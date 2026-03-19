/**
 * Cross-language tests: verify TypeScript <-> C++ watermark interoperability.
 *
 * Test 1: Embed in TypeScript -> Detect in C++
 * Test 2: Embed in C++ -> Detect in TypeScript
 */
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { execSync } from 'child_process';
import { mkdtempSync, rmSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

const PASSPHRASE = 'test-secret-key-for-watermark';
const WRONG_PASSPHRASE = 'completely-different-wrong-key';
const ROOT = join(__dirname, '..', '..');
const CROSS_DIR = __dirname;
const CPP_SDK = join(ROOT, 'sdks', 'cpp');
const CPP_BUILD = join(CPP_SDK, 'build');

function run(cmd: string, cwd: string = ROOT): string {
	return execSync(cmd, { cwd, encoding: 'utf-8', timeout: 600_000 }).trim();
}

function parseResult(output: string): { correlation: number; confidence: number; present: boolean } {
	const lines = output.trim().split('\n');
	return JSON.parse(lines[lines.length - 1]);
}

// Build C++ SDK before tests
beforeAll(() => {
	if (!existsSync(join(CPP_BUILD, 'cpp-embed')) || !existsSync(join(CPP_BUILD, 'cpp-detect'))) {
		run(`cmake -B build && cmake --build build`, CPP_SDK);
	}
});

const CPP_EMBED = join(CPP_BUILD, 'cpp-embed');
const CPP_DETECT = join(CPP_BUILD, 'cpp-detect');

describe('cross-language: embed in TypeScript, detect in C++', () => {
	const tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-cpp-'));

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it('C++ detects watermark embedded by TypeScript (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		run(`npx tsx ${join(CROSS_DIR, 'ts-embed.ts')} "${PASSPHRASE}" "${watermarkedPath}"`);

		const output = run(`${CPP_DETECT} "${PASSPHRASE}" "${watermarkedPath}"`);
		const result = parseResult(output);
		console.log('  [TS->C++ correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('C++ does NOT detect with wrong key on TS-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		const output = run(`${CPP_DETECT} "${WRONG_PASSPHRASE}" "${watermarkedPath}"`);
		const result = parseResult(output);
		console.log('  [TS->C++ wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('C++ does NOT detect in original (unwatermarked) image from TS', () => {
		const originalPath = join(tmpDir, 'ts-watermarked-original.png');
		const output = run(`${CPP_DETECT} "${PASSPHRASE}" "${originalPath}"`);
		const result = parseResult(output);
		console.log('  [TS->C++ original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});

describe('cross-language: embed in C++, detect in TypeScript', () => {
	const tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-cpp-'));

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it('TS detects watermark embedded by C++ (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'cpp-watermarked.png');
		run(`${CPP_EMBED} "${PASSPHRASE}" "${watermarkedPath}"`);

		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [C++->TS correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('TS does NOT detect with wrong key on C++-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'cpp-watermarked.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${WRONG_PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [C++->TS wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('TS does NOT detect in original (unwatermarked) image from C++', () => {
		const originalPath = join(tmpDir, 'cpp-watermarked-original.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${originalPath}"`
		);
		const result = parseResult(output);
		console.log('  [C++->TS original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});
