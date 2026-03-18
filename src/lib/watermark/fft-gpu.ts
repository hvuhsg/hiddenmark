/// <reference types="@webgpu/types" />

/**
 * WebGPU-accelerated 2D FFT.
 * Falls back gracefully when WebGPU is unavailable (e.g. older browsers, non-secure contexts).
 */

import type { Complex } from './fft.js';

// ─── GPU device (lazy singleton) ─────────────────────────────────────────────

let device: GPUDevice | null = null;
let initFailed = false;

async function getDevice(): Promise<GPUDevice | null> {
	if (device) return device;
	if (initFailed) return null;
	try {
		const gpu = (navigator as unknown as { gpu?: GPU }).gpu;
		if (!gpu) {
			initFailed = true;
			return null;
		}
		const adapter = await gpu.requestAdapter();
		if (!adapter) {
			initFailed = true;
			return null;
		}
		device = await adapter.requestDevice();
		device.lost.then(() => {
			device = null;
		});
		return device;
	} catch {
		initFailed = true;
		return null;
	}
}

/** Check whether WebGPU compute is available in the current context. */
export async function isWebGPUSupported(): Promise<boolean> {
	return (await getDevice()) !== null;
}

// ─── WGSL compute shaders ────────────────────────────────────────────────────

const WGSL = /* wgsl */ `
struct Params {
	n:              u32,
	log_n:          u32,
	num_ffts:       u32,
	stage:          u32,
	element_stride: u32,
	fft_stride:     u32,
	direction:      f32,
	total_size:     u32,
}

@group(0) @binding(0) var<storage, read_write> data: array<vec2f>;
@group(0) @binding(1) var<uniform> params: Params;

fn reverse_bits(x_in: u32, bits: u32) -> u32 {
	var x = x_in;
	var r = 0u;
	for (var i = 0u; i < bits; i++) {
		r = (r << 1u) | (x & 1u);
		x >>= 1u;
	}
	return r;
}

/* Bit-reversal permutation for one 1-D FFT dimension.
   gid.x = element index within FFT,  gid.y = which FFT (row/col index). */
@compute @workgroup_size(256)
fn bit_reverse(@builtin(global_invocation_id) gid: vec3u) {
	let k      = gid.x;
	let fft_id = gid.y;
	if (k >= params.n || fft_id >= params.num_ffts) { return; }

	let rev = reverse_bits(k, params.log_n);
	if (k >= rev) { return; }

	let base = fft_id * params.fft_stride;
	let i = base + k   * params.element_stride;
	let j = base + rev * params.element_stride;

	let tmp = data[i];
	data[i] = data[j];
	data[j] = tmp;
}

/* One Cooley-Tukey butterfly stage.
   gid.x = butterfly index (0 .. n/2-1),  gid.y = FFT index. */
@compute @workgroup_size(256)
fn butterfly(@builtin(global_invocation_id) gid: vec3u) {
	let t      = gid.x;
	let fft_id = gid.y;
	let half_len = 1u << params.stage;
	if (t >= params.n / 2u || fft_id >= params.num_ffts) { return; }

	let len = half_len << 1u;
	let grp = t / half_len;
	let pos = t % half_len;

	let base = fft_id * params.fft_stride;
	let i = base + (grp * len + pos) * params.element_stride;
	let j = i + half_len * params.element_stride;

	let angle = params.direction * 2.0 * 3.14159265358979 * f32(pos) / f32(len);
	let w = vec2f(cos(angle), sin(angle));

	let u = data[i];
	let v = vec2f(
		w.x * data[j].x - w.y * data[j].y,
		w.x * data[j].y + w.y * data[j].x,
	);

	data[i] = u + v;
	data[j] = u - v;
}

/* Inverse-FFT normalisation: divide every element by total_size (= width * height). */
@compute @workgroup_size(256)
fn normalize(@builtin(global_invocation_id) gid: vec3u) {
	let idx = gid.x;
	if (idx >= params.total_size) { return; }
	let scale = 1.0 / f32(params.total_size);
	data[idx] = data[idx] * scale;
}
`;

// ─── pipeline cache ──────────────────────────────────────────────────────────

interface Pipelines {
	bitReverse: GPUComputePipeline;
	butterfly: GPUComputePipeline;
	normalize: GPUComputePipeline;
	bindGroupLayout: GPUBindGroupLayout;
}

let pipelines: Pipelines | null = null;

function getPipelines(dev: GPUDevice): Pipelines {
	if (pipelines) return pipelines;
	const module = dev.createShaderModule({ code: WGSL });
	const bindGroupLayout = dev.createBindGroupLayout({
		entries: [
			{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
			{ binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
		],
	});
	const layout = dev.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] });
	pipelines = {
		bitReverse: dev.createComputePipeline({ layout, compute: { module, entryPoint: 'bit_reverse' } }),
		butterfly: dev.createComputePipeline({ layout, compute: { module, entryPoint: 'butterfly' } }),
		normalize: dev.createComputePipeline({ layout, compute: { module, entryPoint: 'normalize' } }),
		bindGroupLayout,
	};
	return pipelines;
}

// ─── helpers ─────────────────────────────────────────────────────────────────

function log2(n: number): number {
	let l = 0;
	let v = n;
	while (v > 1) {
		v >>= 1;
		l++;
	}
	return l;
}

function makeParams(
	n: number,
	logN: number,
	numFFTs: number,
	stage: number,
	elementStride: number,
	fftStride: number,
	direction: number,
	totalSize: number,
): ArrayBuffer {
	const buf = new ArrayBuffer(32);
	const u32 = new Uint32Array(buf);
	const f32 = new Float32Array(buf);
	u32[0] = n;
	u32[1] = logN;
	u32[2] = numFFTs;
	u32[3] = stage;
	u32[4] = elementStride;
	u32[5] = fftStride;
	f32[6] = direction;
	u32[7] = totalSize;
	return buf;
}

// ─── public API ──────────────────────────────────────────────────────────────

/**
 * GPU-accelerated 2D FFT (in-place).
 * Drops in as a replacement for the CPU `fft2d()` — same signature plus a Promise.
 * Throws if WebGPU is not available; callers should check `isWebGPUSupported()` first.
 */
export async function fft2dGPU(
	data: Complex[],
	width: number,
	height: number,
	inverse = false,
): Promise<void> {
	const dev = await getDevice();
	if (!dev) throw new Error('WebGPU not available');

	const { bitReverse, butterfly, normalize, bindGroupLayout } = getPipelines(dev);
	const totalElements = width * height;
	const direction = inverse ? -1.0 : 1.0;
	const logW = log2(width);
	const logH = log2(height);

	// ── upload Complex[] → GPU storage buffer ────────────────────────────
	const floats = new Float32Array(totalElements * 2);
	for (let i = 0; i < totalElements; i++) {
		floats[i * 2] = data[i][0];
		floats[i * 2 + 1] = data[i][1];
	}

	const dataBuffer = dev.createBuffer({
		size: floats.byteLength,
		usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
	});
	dev.queue.writeBuffer(dataBuffer, 0, floats);

	// ── build per-dispatch param buffers & bind groups ───────────────────
	// Each dispatch needs its own uniform so we can record everything into
	// a single command buffer (no writeBuffer between dispatches).

	interface Pass {
		pipeline: GPUComputePipeline;
		params: ArrayBuffer;
		workgroupsX: number;
		workgroupsY: number;
	}

	const passes: Pass[] = [];

	// Row-wise FFT (n = width, num_ffts = height, stride 1, fft_stride = width)
	passes.push({
		pipeline: bitReverse,
		params: makeParams(width, logW, height, 0, 1, width, direction, totalElements),
		workgroupsX: Math.ceil(width / 256),
		workgroupsY: height,
	});
	for (let s = 0; s < logW; s++) {
		passes.push({
			pipeline: butterfly,
			params: makeParams(width, logW, height, s, 1, width, direction, totalElements),
			workgroupsX: Math.ceil(width / 2 / 256),
			workgroupsY: height,
		});
	}

	// Column-wise FFT (n = height, num_ffts = width, element_stride = width, fft_stride = 1)
	passes.push({
		pipeline: bitReverse,
		params: makeParams(height, logH, width, 0, width, 1, direction, totalElements),
		workgroupsX: Math.ceil(height / 256),
		workgroupsY: width,
	});
	for (let s = 0; s < logH; s++) {
		passes.push({
			pipeline: butterfly,
			params: makeParams(height, logH, width, s, width, 1, direction, totalElements),
			workgroupsX: Math.ceil(height / 2 / 256),
			workgroupsY: width,
		});
	}

	// Inverse normalisation: divide every element by width * height
	if (inverse) {
		passes.push({
			pipeline: normalize,
			params: makeParams(0, 0, 0, 0, 0, 0, 0, totalElements),
			workgroupsX: Math.ceil(totalElements / 256),
			workgroupsY: 1,
		});
	}

	// Create one uniform buffer + bind group per pass
	const bindGroups: GPUBindGroup[] = passes.map((p) => {
		const ub = dev.createBuffer({
			size: 32,
			usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
		});
		dev.queue.writeBuffer(ub, 0, p.params);
		return dev.createBindGroup({
			layout: bindGroupLayout,
			entries: [
				{ binding: 0, resource: { buffer: dataBuffer } },
				{ binding: 1, resource: { buffer: ub } },
			],
		});
	});

	// ── record & submit ──────────────────────────────────────────────────
	const encoder = dev.createCommandEncoder();
	for (let i = 0; i < passes.length; i++) {
		const pass = encoder.beginComputePass();
		pass.setPipeline(passes[i].pipeline);
		pass.setBindGroup(0, bindGroups[i]);
		pass.dispatchWorkgroups(passes[i].workgroupsX, passes[i].workgroupsY);
		pass.end();
	}

	// Copy result to staging buffer for read-back
	const stagingBuffer = dev.createBuffer({
		size: floats.byteLength,
		usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
	});
	encoder.copyBufferToBuffer(dataBuffer, 0, stagingBuffer, 0, floats.byteLength);
	dev.queue.submit([encoder.finish()]);

	// ── read back ────────────────────────────────────────────────────────
	await stagingBuffer.mapAsync(GPUMapMode.READ);
	const result = new Float32Array(stagingBuffer.getMappedRange());
	for (let i = 0; i < totalElements; i++) {
		data[i] = [result[i * 2], result[i * 2 + 1]];
	}
	stagingBuffer.unmap();

	// ── cleanup ──────────────────────────────────────────────────────────
	stagingBuffer.destroy();
	dataBuffer.destroy();
}
