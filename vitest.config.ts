import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
	test: {
		environment: 'node',
		testTimeout: 120_000 // FFT on large images is slow
	},
	resolve: {
		alias: {
			$lib: resolve('./src/lib')
		}
	}
});
