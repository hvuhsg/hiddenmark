/**
 * Cross-language tests: verify TypeScript <-> Java watermark interoperability.
 *
 * Test 1: Embed in TypeScript -> Detect in Java
 * Test 2: Embed in Java -> Detect in TypeScript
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
const JAVA_SDK = join(ROOT, 'sdks', 'java');

function run(cmd: string, cwd: string = ROOT): string {
	return execSync(cmd, { cwd, encoding: 'utf-8', timeout: 600_000 }).trim();
}

function parseResult(output: string): { correlation: number; confidence: number; present: boolean } {
	const lines = output.trim().split('\n');
	return JSON.parse(lines[lines.length - 1]);
}

// Compile Java SDK once
beforeAll(() => {
	run('make build', JAVA_SDK);
});

describe('cross-language: embed in TypeScript, detect in Java', () => {
	const tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-java-'));

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it('Java detects watermark embedded by TypeScript (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		run(`npx tsx ${join(CROSS_DIR, 'ts-embed.ts')} "${PASSPHRASE}" "${watermarkedPath}"`);

		const output = run(
			`java -cp build hiddenmark.DetectCLI "${PASSPHRASE}" "${watermarkedPath}"`,
			JAVA_SDK
		);
		const result = parseResult(output);
		console.log('  [TS->Java correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('Java does NOT detect with wrong key on TS-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'ts-watermarked.png');
		const output = run(
			`java -cp build hiddenmark.DetectCLI "${WRONG_PASSPHRASE}" "${watermarkedPath}"`,
			JAVA_SDK
		);
		const result = parseResult(output);
		console.log('  [TS->Java wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('Java does NOT detect in original (unwatermarked) image from TS', () => {
		const originalPath = join(tmpDir, 'ts-watermarked-original.png');
		const output = run(
			`java -cp build hiddenmark.DetectCLI "${PASSPHRASE}" "${originalPath}"`,
			JAVA_SDK
		);
		const result = parseResult(output);
		console.log('  [TS->Java original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});

describe('cross-language: embed in Java, detect in TypeScript', () => {
	const tmpDir = mkdtempSync(join(tmpdir(), 'hiddenmark-cross-java-'));

	afterAll(() => {
		rmSync(tmpDir, { recursive: true, force: true });
	});

	it('TS detects watermark embedded by Java (correct key)', () => {
		const watermarkedPath = join(tmpDir, 'java-watermarked.png');
		run(
			`java -cp build hiddenmark.EmbedCLI "${PASSPHRASE}" "${watermarkedPath}"`,
			JAVA_SDK
		);

		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [Java->TS correct]  correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(true);
		expect(result.correlation).toBeGreaterThan(0.3);
	});

	it('TS does NOT detect with wrong key on Java-watermarked image', () => {
		const watermarkedPath = join(tmpDir, 'java-watermarked.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${WRONG_PASSPHRASE}" "${watermarkedPath}"`
		);
		const result = parseResult(output);
		console.log('  [Java->TS wrong]    correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
		expect(result.confidence).toBeLessThan(0.3);
	});

	it('TS does NOT detect in original (unwatermarked) image from Java', () => {
		const originalPath = join(tmpDir, 'java-watermarked-original.png');
		const output = run(
			`npx tsx ${join(CROSS_DIR, 'ts-detect.ts')} "${PASSPHRASE}" "${originalPath}"`
		);
		const result = parseResult(output);
		console.log('  [Java->TS original] correlation:', result.correlation.toFixed(4));
		expect(result.present).toBe(false);
	});
});
