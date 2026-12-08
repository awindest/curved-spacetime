/**
 * WebGPU + TSL renderer for the curved-spacetime page.
 *
 *
 * Built against three r187 (`three/webgpu`, `three/tsl`).
 */
import * as THREE from 'three/webgpu';
import {
	Fn as FnTyped, varying as varyingTyped, Loop, If, Discard, select, uniform, uniformArray, texture,
	instancedDynamicBufferAttribute, attribute,
	float, vec2, vec3, vec4,
	mix, smoothstep, fract, floor, dot, cross, normalize, length, clamp,
	pow, exp, sqrt, sin, cos, atan, max, min, abs, inverseSqrt,
	fwidth, dFdx, dFdy,
	positionGeometry, positionWorld, cameraPosition, cameraViewMatrix, cameraProjectionMatrix,
	screenUV, screenCoordinate, screenSize, pass
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';

// @types/three's Fn() overloads don't model the array-destructured form, so use a loose signature.
const Fn = FnTyped as unknown as (f: (args: any[]) => any) => (...args: any[]) => any;

const varying = varyingTyped as unknown as (node: any, name?: string) => any;

export interface Cfg {
	HALF: number;
	EXTENT: number;
	FADE_START: number;
	FADE_END: number;
	WELL_SCALE: number;
	SHADE_REF: number;
	WAVE_N: number;
	MAX_BODIES: number;
	DUST: number;
	TRAIL: number;
	SHEET_BAND: number;
	FOV: number; // radians, vertical
}

export interface GpuBody {
	x: number; y: number; z: number;
	mass: number; soften: number;
	kind: 'star' | 'planet' | 'hole';
	hue: number[];
}

export interface FrameInput {
	time: number;
	eye: number[];
	target: number[];
	sheetLift: number;
	waveH: Float32Array;
	bodies: GpuBody[];
	radiusOf: (b: GpuBody) => number;
	sheetOrder: { axis: 'x' | 'z'; ascending: boolean };
	dustData: Float32Array; // DUST * [x, y, z, speed/16]
	moons: { pos: number[]; tint: number[]; fade: number; trail: number[][] }[];
	lens: Float32Array; // 4 * [sx, sy, E^2, rPx], y up, physical pixels
	lensCount: number;
}

const LIGHT_COLORS = { star: [1.0, 0.55, 0.25], hole: [1.0, 0.6, 0.35] };
const KIND_ID = { star: 0, planet: 1, hole: 2 };
const MAX_LIGHTS = 4;
const MAX_LENS = 4;

// ---------------------------------------------------------------------------------------------
// Shader library. GLSL functions become Fn(); loops become Loop(); `if` becomes If()/select().
// Two portability traps handled here: WGSL pow() with a negative base is NaN (GLSL leaves it
// undefined and most drivers return NaN too, but WGSL drivers differ), so squares are written
// as x * x; and smoothstep() needs edge0 < edge1.
// ---------------------------------------------------------------------------------------------

const hash13 = Fn(([p0]) => {
	const p: any = fract(p0.mul(0.1031)).toVar();
	p.addAssign(dot(p, p.zyx.add(31.32)));
	return fract(p.x.add(p.y).mul(p.z));
});

const hash12 = Fn(([p0]) => {
	const q: any = fract(vec3(p0.xyx).mul(0.1031)).toVar();
	q.addAssign(dot(q, q.yzx.add(33.33)));
	return fract(q.x.add(q.y).mul(q.z));
});

const noise3 = Fn(([x]) => {
	const i: any = floor(x);
	const f0: any = fract(x);
	const f: any = f0.mul(f0).mul(float(3).sub(f0.mul(2)));
	const h = (a: number, b: number, c: number) => hash13(i.add(vec3(a, b, c)));
	return mix(
		mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y),
		mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y),
		f.z
	);
});

const fbm = Fn(([p0]) => {
	const p = vec3(p0).toVar();
	const s = float(0).toVar();
	const a = float(0.5).toVar();
	Loop(5, () => {
		s.addAssign(a.mul(noise3(p)));
		p.assign(p.mul(2.03).add(17.1));
		a.mulAssign(0.5);
	});
	return s;
});

const palette = Fn(([t]) => {
	const c0 = vec3(0.05, 0.1, 0.32);
	const c1 = vec3(0.1, 0.55, 1.0);
	const c2 = vec3(0.42, 0.28, 1.0);
	const c3 = vec3(1.0, 0.22, 0.75);
	const c4 = vec3(1.0, 0.62, 0.28);
	const out = vec3(0).toVar();
	If(t.lessThan(0.18), () => {
		out.assign(mix(c0, c1, t.div(0.18)));
	})
		.ElseIf(t.lessThan(0.42), () => {
			out.assign(mix(c1, c2, t.sub(0.18).div(0.24)));
		})
		.ElseIf(t.lessThan(0.68), () => {
			out.assign(mix(c2, c3, t.sub(0.42).div(0.26)));
		})
		.Else(() => {
			out.assign(mix(c3, c4, t.sub(0.68).div(0.32)));
		});
	return out;
});

const gridAA = Fn(([p, width]) => {
	const fw: any = fwidth(p);
	const g: any = abs(fract(p.sub(0.5)).sub(0.5)).div(fw);
	const line = float(1).sub(clamp(min(g.x, g.y).div(width), 0, 1));
	return line.mul(float(1).sub(smoothstep(0.25, 0.6, max(fw.x, fw.y))));
});

const aces = Fn(([x]) =>
	clamp(
		x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14)),
		0,
		1
	)
);

// ---------------------------------------------------------------------------------------------
// A batch of camera-facing quads whose per-quad data lives in vertex attributes. This replaces
// "one gl.uniform* block + one gl.drawArrays per body": the same shader draws every body in one
// call, and nothing needs a uniform array or instancing.
// ---------------------------------------------------------------------------------------------
class QuadBatch {
	readonly geo = new THREE.BufferGeometry();
	readonly mesh: THREE.Mesh;
	private attrs: Record<string, { a: THREE.BufferAttribute; size: number }> = {};
	count = 0;

	constructor(
		private cap: number,
		spec: Record<string, number>,
		material: THREE.Material
	) {
		const corner = new Float32Array(cap * 4 * 2);
		const index = new Uint32Array(cap * 6);
		for (let q = 0; q < cap; q++) {
			corner.set([-1, -1, 1, -1, 1, 1, -1, 1], q * 8);
			index.set([0, 1, 2, 0, 2, 3].map((v) => v + q * 4), q * 6);
		}
		this.geo.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
		this.geo.setIndex(new THREE.BufferAttribute(index, 1));
		// three needs a `position` attribute to size the draw; the shaders never read it.
		this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cap * 4 * 3), 3));
		for (const [name, size] of Object.entries(spec)) {
			const a = new THREE.BufferAttribute(new Float32Array(cap * 4 * size), size);
			a.setUsage(THREE.DynamicDrawUsage);
			this.geo.setAttribute(name, a);
			this.attrs[name] = { a, size };
		}
		this.mesh = new THREE.Mesh(this.geo, material);
		this.mesh.frustumCulled = false;
	}

	begin() {
		this.count = 0;
	}

	push(values: Record<string, number[]>) {
		if (this.count >= this.cap) return;
		for (const [name, { a, size }] of Object.entries(this.attrs)) {
			const v = values[name];
			for (let k = 0; k < 4; k++) a.array.set(v, (this.count * 4 + k) * size);
		}
		this.count++;
	}

	end() {
		for (const { a } of Object.values(this.attrs)) a.needsUpdate = true;
		this.geo.setDrawRange(0, this.count * 6);
		this.mesh.visible = this.count > 0;
	}
}

// One instanced quad per point. WebGPU has no gl_PointSize, so points become screen-space quads.
const instancedQuad = (count: number) => {
	const g = new THREE.InstancedBufferGeometry();
	g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
	g.setIndex([0, 1, 2, 2, 1, 3]);
	g.instanceCount = count;
	return g;
};

export class SpacetimeGpu {
	static async create(canvas: HTMLCanvasElement, cfg: Cfg) {
		const renderer = new THREE.WebGPURenderer({
			canvas,
			antialias: false, // MSAA lives on the scene pass below, not on the canvas
			alpha: false,
			powerPreference: 'high-performance'
		});
		await renderer.init(); // also picks WebGPU, or falls back to its WebGL 2 backend
		return new SpacetimeGpu(renderer, cfg);
	}

	readonly renderer: THREE.WebGPURenderer;
	readonly isWebGPU: boolean;
	private cfg: Cfg;
	private scene = new THREE.Scene();
	private camera: THREE.PerspectiveCamera;
	private pipeline!: THREE.RenderPipeline;

	// Uniforms the page used to set with gl.uniform*
	private uTime = uniform(0);
	private uLift = uniform(0);
	private uPixels = uniform(1);
	private uRight = uniform(new THREE.Vector3(1, 0, 0));
	private uUp = uniform(new THREE.Vector3(0, 1, 0));
	private uBodies: any;
	private uLights: any;
	private uLightColors: any;
	private uLens: any;
	private uLensCount = uniform(0, 'int');
	private uBloomGain = uniform(0.55);

	private waveData: Uint16Array;
	private waveTex: THREE.DataTexture;

	private sheetMat!: THREE.MeshBasicNodeMaterial;
	private depthMat!: THREE.MeshBasicNodeMaterial;
	private sheetGroup = new THREE.Group();
	private rowBands: THREE.Mesh[] = [];
	private colBands: THREE.Mesh[] = [];

	private bodies!: QuadBatch;
	private glowFlat!: QuadBatch;
	private glowHalo!: QuadBatch;

	private dustAttr: THREE.InstancedBufferAttribute;
	private moonPoint = new THREE.InstancedBufferAttribute(new Float32Array(8), 4);
	private moonTint = new THREE.InstancedBufferAttribute(new Float32Array(8), 4);
	private trails: { line: THREE.Line; pos: THREE.BufferAttribute; alpha: THREE.BufferAttribute; tint: ReturnType<typeof uniform> }[] = [];
	private sky!: THREE.Mesh;

	private constructor(renderer: THREE.WebGPURenderer, cfg: Cfg) {
		this.renderer = renderer;
		this.cfg = cfg;
		this.isWebGPU = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
		this.camera = new THREE.PerspectiveCamera((cfg.FOV * 180) / Math.PI, 1, 0.1, 400);

		const zero4 = () => new THREE.Vector4(0, 0, 0, 0);
		this.uBodies = uniformArray(Array.from({ length: cfg.MAX_BODIES }, () => new THREE.Vector4(0, 0, 0, 1)), 'vec4');
		this.uLights = uniformArray(Array.from({ length: MAX_LIGHTS }, zero4), 'vec4');
		this.uLightColors = uniformArray(Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector3()), 'vec3');
		this.uLens = uniformArray(Array.from({ length: MAX_LENS }, zero4), 'vec4');

		// R16F in GL; half floats stay filterable on every WebGPU device, float32 does not.
		this.waveData = new Uint16Array(cfg.WAVE_N * cfg.WAVE_N);
		this.waveTex = new THREE.DataTexture(this.waveData, cfg.WAVE_N, cfg.WAVE_N, THREE.RedFormat, THREE.HalfFloatType);
		this.waveTex.minFilter = this.waveTex.magFilter = THREE.LinearFilter;
		this.waveTex.wrapS = this.waveTex.wrapT = THREE.ClampToEdgeWrapping;
		this.waveTex.generateMipmaps = false;
		this.waveTex.needsUpdate = true;

		this.dustAttr = new THREE.InstancedBufferAttribute(new Float32Array(cfg.DUST * 4), 4);
		this.dustAttr.setUsage(THREE.DynamicDrawUsage);
		this.moonPoint.setUsage(THREE.DynamicDrawUsage);
		this.moonTint.setUsage(THREE.DynamicDrawUsage);

		this.buildSky();
		this.buildSheetMaterials();
		this.buildBodies();
		this.buildPoints();
		this.buildTrails();
		this.scene.add(this.sheetGroup);
		this.buildPipeline(0);
	}

	// ------------------------------------------------------------------------------- sky
	private buildSky() {
		const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false, fog: false });
		const uTime = this.uTime;

		const stars = Fn(([d, scale, density, size]) => {
			const c: any = floor(d.mul(scale));
			const h = hash13(c);
			const o = vec3(hash13(c.add(17.1)), hash13(c.add(31.7)), hash13(c.add(47.3))).mul(0.6).add(0.2);
			const dist = length(d.sub(normalize(c.add(o)))).mul(scale);
			const twinkle = sin(uTime.mul(h.mul(3.0).add(0.8)).add(h.mul(60.0))).mul(0.35).add(0.65);
			const tint = mix(vec3(0.65, 0.78, 1.0), vec3(1.0, 0.82, 0.62), hash13(c.add(5.0)));
			const s = tint
				.mul(exp(dist.mul(dist).div(size.mul(size)).negate()))
				.mul(twinkle)
				.mul(fract(h.mul(13.0)).mul(1.6).add(0.4));
			return select(h.lessThan(float(1).sub(density)), vec3(0), s);
		});

		mat.fragmentNode = Fn(() => {
			const d = normalize(positionWorld.sub(cameraPosition));
			const bandN = normalize(vec3(0.35, 1.0, -0.25));
			const bd = dot(d, bandN).mul(2.2);
			const band = exp(bd.mul(bd).negate()); // was pow(x, 2.0)
			const n1 = fbm(d.mul(3.0).add(3.1));
			const n2 = fbm(d.mul(6.0).sub(1.7));
			const lanes = smoothstep(0.32, 0.62, fbm(d.mul(9.0).add(5.0)));
			const neb = mix(vec3(0.03, 0.07, 0.2), vec3(0.26, 0.05, 0.24), smoothstep(0.35, 0.7, n2))
				.mul(pow(n1, 2.6)).mul(1.1).mul(band).mul(lanes.mul(0.65).add(0.35))
				.add(vec3(0.004, 0.006, 0.016).mul(d.y.mul(0.4).add(0.6)));
			const col = neb
				.add(stars(d, 160.0, 0.035, 0.11).mul(0.7))
				.add(stars(d, 70.0, 0.025, 0.09).mul(1.2).mul(band.add(0.5)));
			return vec4(col, 1);
		})();

		this.sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), mat);
		this.sky.frustumCulled = false;
		this.sky.renderOrder = -100;
		this.scene.add(this.sky);
	}

	// ------------------------------------------------------------------------------- sheet
	private buildSheetMaterials() {
		const { HALF, FADE_START, FADE_END, WELL_SCALE, SHADE_REF, MAX_BODIES } = this.cfg;
		const { uBodies, uLights, uLightColors, uLift } = this as any;

		const well = Fn(([p]) => {
			const h = float(0).toVar();
			// Empty slots hold mass 0, softening 1, so they add exactly 0 and need no `if (i >= count) break`.
			Loop(MAX_BODIES, ({ i }) => {
				const b = uBodies.element(i);
				const d = p.sub(b.xy);
				h.subAssign(float(WELL_SCALE).mul(b.z).mul(inverseSqrt(dot(d, d).add(b.w.mul(b.w)))));
			});
			return h;
		});

		// Vertex stage: was SHEET_VS.
		const flat: any = positionGeometry.xz;
		const w = texture(this.waveTex, flat.add(HALF).div(2 * HALF)).level(float(0)).r;
		const world = vec3(flat.x, well(flat).add(w).sub(uLift), flat.y);
		const vWorld = varying(world, 'vWorld');
		const vFlat = varying(flat, 'vFlat');
		const vWave = varying(w, 'vWave');

		const sheet = new THREE.MeshBasicNodeMaterial({
			transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false
		});
		sheet.positionNode = world;

		// Fragment stage: was SHEET_FS.
		sheet.fragmentNode = Fn(() => {
			const reach = mix(max(abs(vFlat.x), abs(vFlat.y)), length(vFlat), 0.5);
			const edge = pow(float(1).sub(smoothstep(FADE_START, FADE_END, reach)), 2.2);
			const t = pow(clamp(vWorld.y.negate().div(SHADE_REF), 0, 1), 0.75);
			const pal = palette(t);

			// WGSL's dpdy points down the framebuffer, GLSL's up, so this normal can come out
			// flipped. The facing test on the next line already repairs that.
			const n: any = normalize(cross(dFdx(vWorld) as any, dFdy(vWorld) as any)).toVar();
			const v = normalize(cameraPosition.sub(vWorld));
			n.assign(select(dot(n, v).lessThan(0), n.negate(), n));
			const fres = pow(float(1).sub(max(dot(n, v), 0)), 3.0);

			const lit = vec3(0).toVar();
			Loop(MAX_LIGHTS, ({ i }) => {
				const L = uLights.element(i);
				const d = L.xyz.sub(vWorld);
				const dd = dot(d, d);
				const ndl = max(dot(n, d.mul(inverseSqrt(dd))), 0);
				// Unused lights have w = 0, so they contribute nothing.
				lit.addAssign(uLightColors.element(i).mul(L.w).mul(ndl.mul(0.7).add(0.3)).div(dd.mul(0.05).add(1)));
			});

			const major = gridAA(vFlat, 1.25);
			const minor = gridAA(vFlat.mul(4), 1.0).mul(0.2);
			const mm = major.add(minor);
			const wave = clamp(abs(vWave).mul(3), 0, 1);
			const lines = pal.mul(mm).mul(wave.mul(3).add(1.2)).add(mm.mul(lit).mul(2.2));
			const base = vec3(0.004, 0.006, 0.018).add(pal.mul(fres.mul(0.14).add(0.025))).add(lit.mul(0.06));
			return vec4(base.add(lines), edge.mul(mix(0.9, 0.32, t)));
		})();
		this.sheetMat = sheet;

		// The depth-only pass after the colour pass. colorMask(false) becomes colorWrite: false.
		// It must be `transparent` so three sorts it with the sheet bands, not before them.
		const depth = new THREE.MeshBasicNodeMaterial({
			transparent: true, colorWrite: false, depthWrite: true, side: THREE.DoubleSide, toneMapped: false, fog: false
		});
		depth.positionNode = world;
		depth.fragmentNode = vec4(0);
		this.depthMat = depth;
	}

	/** Rebuild the grid at a new resolution (quality tiers). Replaces buildSheet() and its VAO. */
	buildSheet(n: number) {
		const { EXTENT, SHEET_BAND } = this.cfg;
		for (const m of this.sheetGroup.children as THREE.Mesh[]) m.geometry.dispose();
		this.sheetGroup.clear();
		this.rowBands = [];
		this.colBands = [];

		const pos = new Float32Array((n + 1) ** 2 * 3);
		for (let j = 0, k = 0; j <= n; j++) {
			for (let i = 0; i <= n; i++) {
				pos[k++] = -EXTENT + (2 * EXTENT * i) / n;
				pos[k++] = 0;
				pos[k++] = -EXTENT + (2 * EXTENT * j) / n;
			}
		}
		const position = new THREE.BufferAttribute(pos, 3);
		const perLine = n * 6;
		const rows = new Uint32Array(perLine * n);
		const cols = new Uint32Array(perLine * n);
		const put = (arr: Uint32Array, o: number, i: number, j: number) => {
			const a = j * (n + 1) + i;
			const b = a + n + 1;
			arr.set([a, b, a + 1, a + 1, b, b + 1], o);
		};
		let o = 0;
		for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, o += 6) put(rows, o, i, j);
		o = 0;
		for (let i = 0; i < n; i++) for (let j = 0; j < n; j++, o += 6) put(cols, o, i, j);

		const mesh = (idx: Uint32Array, mat: THREE.Material) => {
			const g = new THREE.BufferGeometry();
			g.setAttribute('position', position);
			g.setIndex(new THREE.BufferAttribute(idx, 1));
			const m = new THREE.Mesh(g, mat);
			m.frustumCulled = false;
			this.sheetGroup.add(m);
			return m;
		};
		// Painter's order: one mesh per band, ordered each frame with renderOrder.
		const bands = n / SHEET_BAND;
		for (let b = 0; b < bands; b++) {
			const a = b * SHEET_BAND * perLine;
			const e = a + SHEET_BAND * perLine;
			this.rowBands.push(mesh(rows.slice(a, e), this.sheetMat));
			this.colBands.push(mesh(cols.slice(a, e), this.sheetMat));
		}
		const depthOnly = mesh(rows, this.depthMat);
		depthOnly.renderOrder = 100;
	}

	// ------------------------------------------------------------------------------- bodies + glows
	private buildBodies() {
		const uTime = this.uTime;
		const { MAX_BODIES } = this.cfg;

		// Shared vertex stage: was BILLBOARD_VS. Attributes replace uCenter/uSize/uFlat/uKind/...
		const corner = attribute('aCorner', 'vec2');
		const aCenter = attribute('aCenter', 'vec3');
		const aA: any = attribute('aA', 'vec4'); // body: [size, radius, kind, _]  glow: [size, ratio, kind, gain]
		const aFlat = attribute('aFlat', 'float');
		const billboard = (withFlat: boolean) => {
			const facing = this.uRight.mul(corner.x).add(this.uUp.mul(corner.y));
			const offset = withFlat
				? select(aFlat.greaterThan(0.5), vec3(corner.x, 0, corner.y), facing)
				: facing;
			return aCenter.add(offset.mul(aA.x));
		};

		// ---- Ray-traced spheres (BODY_FS). gl_FragDepth becomes material.depthNode.
		const body = new THREE.MeshBasicNodeMaterial({ toneMapped: false, fog: false, side: THREE.DoubleSide });
		const bodyPos = billboard(false);
		body.positionNode = bodyPos;
		const vPos = varying(bodyPos, 'vPos');
		const vCenter = varying(aCenter, 'vCenter');
		const vRadius = varying(aA.y, 'vRadius');
		const vKind = varying(aA.z, 'vKind');
		const vHue = varying(attribute('aHue', 'vec3'), 'vHue');
		const vLight = varying(attribute('aLight', 'vec3'), 'vLight');

		const rd = normalize(vPos.sub(cameraPosition));
		const oc = cameraPosition.sub(vCenter);
		const bb = dot(oc, rd);
		const hh = bb.mul(bb).sub(dot(oc, oc).sub(vRadius.mul(vRadius)));
		const hit = cameraPosition.add(rd.mul(bb.negate().sub(sqrt(max(hh, 0)))));
		const clipHit = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(hit, 1));
		// NDC z already is the depth value in WebGPU's 0..1 range; GL needed `* 0.5 + 0.5`.
		body.depthNode = clipHit.z.div(clipHit.w);

		body.fragmentNode = Fn(() => {
			Discard(hh.lessThan(0));
			const n = hit.sub(vCenter).div(vRadius);
			const mu = max(dot(n, rd.negate()), 0);
			const col = vec3(0).toVar();

			// `kind` arrives interpolated, so compare with thresholds, never with ==.
			If(vKind.lessThan(0.5), () => {
				const a = uTime.mul(0.12);
				const q0 = n.mul(3.2);
				const c = cos(a);
				const s = sin(a);
				// GLSL mat2(c, -s, s, c) * q.xz
				const q = vec3(c.mul(q0.x).add(s.mul(q0.z)), q0.y, c.mul(q0.z).sub(s.mul(q0.x)));
				const g = fbm(q.add(vec3(0, uTime.mul(0.18), 0)));
				const cells = fbm(q.mul(2.6).sub(uTime.mul(0.08)));
				const hot = vec3(1.0, 0.93, 0.78);
				const warm = vec3(1.0, 0.46, 0.12);
				col.assign(mix(warm, hot, smoothstep(0.35, 0.72, g)).mul(cells.mul(0.5).add(0.5)));
				col.mulAssign(pow(mu, 0.45).mul(2.6));
				col.addAssign(vec3(1.0, 0.35, 0.08).mul(pow(float(1).sub(mu), 3.0)).mul(2.0));
			}).ElseIf(vKind.lessThan(1.5), () => {
				const L = normalize(vLight.sub(hit));
				const diff = max(dot(n, L), 0);
				const bands = fbm(vec3(n.y.mul(7.0), n.x.add(n.z).mul(1.3), uTime.mul(0.03)));
				const albedo = mix(vHue.mul(0.25), vHue, smoothstep(0.3, 0.75, bands));
				col.assign(albedo.mul(diff.mul(1.6).add(0.06)));
				const rim = pow(float(1).sub(mu), 2.5);
				col.addAssign(vHue.mul(rim).mul(max(dot(n, L).add(0.35), 0).mul(2.2).add(0.25)));
			});
			// Black holes: col stays 0, but the fragment still writes depth.
			return vec4(col, 1);
		})();

		this.bodies = new QuadBatch(MAX_BODIES, { aCenter: 3, aA: 4, aFlat: 1, aHue: 3, aLight: 3 }, body);
		this.scene.add(this.bodies.mesh);

		// ---- Glows (GLOW_FS): one fragment graph, two materials that differ only in depth test.
		const gPos = billboard(true);
		const gPosV = varying(gPos, 'gPos');
		const vCorner = varying(corner, 'vCorner');
		const gRatio = varying(aA.y, 'gRatio');
		const gKind = varying(aA.z, 'gKind');
		const gGain = varying(aA.w, 'gGain');

		const glowColor = Fn(() => {
			const q: any = length(vCorner).mul(gRatio);
			const fadeOut = float(1).sub(smoothstep(gRatio.mul(0.6), gRatio, q));
			const col = vec3(0).toVar();
			const outside = max(q.sub(1.0), 0);

			If(gKind.lessThan(0.5), () => {
				// star halo
				const dir: any = vCorner.div(max(length(vCorner), 1e-4));
				const rays = pow(noise3(vec3(dir.mul(4.0), q.mul(0.6).sub(uTime.mul(0.35)))), 3.0).mul(2.2);
				const halo = exp(outside.mul(-1.3));
				col.assign(vec3(1.0, 0.5, 0.18).mul(halo.mul(1.3).add(rays.mul(exp(outside.mul(-0.6))))).mul(fadeOut));
			}).ElseIf(gKind.lessThan(2.5), () => {
				// photon ring
				const r5 = q.sub(1.45).mul(5.0);
				const ring = exp(r5.mul(r5).negate()); // was exp(-pow(x, 2.0))
				col.assign(
					vec3(1.0, 0.72, 0.42).mul(ring).mul(3.5)
						.add(vec3(0.55, 0.3, 1.0).mul(exp(outside.mul(-1.2))).mul(0.25))
						.mul(fadeOut)
				);
			}).Else(() => {
				// accretion disk, flat on the sheet
				const inner = 3.0;
				Discard(q.lessThan(inner).or(q.greaterThan(gRatio)));
				const ang = atan(vCorner.y, vCorner.x);
				const spin = ang.sub(uTime.mul(3.0).div(pow(q, 1.5)));
				const pr: any = vec2(cos(spin) as any, sin(spin) as any).mul(q);
				const n = fbm(vec3(pr.mul(1.4), q.mul(2.5)));
				const profile = smoothstep(inner, inner * 1.12, q).mul(exp(q.sub(inner).mul(-0.42))).mul(fadeOut);
				const tangent = vec3(sin(ang).negate(), 0, cos(ang));
				const beta = sqrt(float(0.5).div(q.sub(1.0)));
				const g = sqrt(max(float(1).sub(float(1.5).div(q)), 0)).div(
					float(1).sub(beta.mul(dot(tangent, normalize(cameraPosition.sub(gPosV)))))
				);
				const doppler = pow(g, 3.0).div(Math.pow(1 - 1.5 / inner, 1.5));
				const hot = mix(vec3(1.0, 0.45, 0.15), vec3(1.0, 0.92, 0.82), exp(q.sub(inner).mul(-0.55)));
				col.assign(hot.mul(profile).mul(n.mul(n).mul(1.8).add(0.25)).mul(doppler).mul(1.4));
			});
			return vec4(col.mul(gGain), 1);
		})();

		const glow = (depthTest: boolean) => {
			const m = new THREE.MeshBasicNodeMaterial({
				transparent: true, depthWrite: false, depthTest,
				blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false
			});
			m.positionNode = gPos;
			m.fragmentNode = glowColor;
			return m;
		};
		const spec = { aCenter: 3, aA: 4, aFlat: 1 };
		this.glowFlat = new QuadBatch(MAX_BODIES, spec, glow(true)); // before the sheet, depth tested
		this.glowHalo = new QuadBatch(MAX_BODIES * 2, spec, glow(false)); // after it, spills over the rim
		this.glowFlat.mesh.renderOrder = 1;
		this.glowHalo.mesh.renderOrder = 110;
		this.scene.add(this.glowFlat.mesh, this.glowHalo.mesh);
	}

	// ------------------------------------------------------------------------------- dust + moons
	private buildPoints() {
		const uPixels = this.uPixels;

		const make = (attr: THREE.InstancedBufferAttribute, tintAttr: THREE.InstancedBufferAttribute | null, count: number, gain: number, uSize: number, order: number) => {
			const g = instancedQuad(count);
			g.setAttribute('aPoint', attr);
			if (tintAttr) g.setAttribute('aTint', tintAttr);

			const aPoint: any = instancedDynamicBufferAttribute(attr, 'vec4');
			const aTint: any = tintAttr ? instancedDynamicBufferAttribute(tintAttr, 'vec4') : null;
			const clip = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(aPoint.xyz, 1));
			const size = aTint ? aTint.w : float(uSize); // moons carry their own size per instance
			const px = clamp(size.mul(uPixels).div(clip.w), 1.5, 64);
			const corner = positionGeometry.xy;

			const m = new THREE.MeshBasicNodeMaterial({
				transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
				side: THREE.DoubleSide, toneMapped: false, fog: false
			});
			// gl_Position += corner * pixelSize / viewportSize * w  (a quad that is `px` wide on screen)
			m.vertexNode = vec4(clip.xy.add(corner.mul(px).div(screenSize).mul(clip.w)), clip.z, clip.w);

			const vCorner = varying(corner, 'pCorner');
			const vValue = varying(aPoint.w, 'pValue');
			const vTint: any = aTint ? varying(aTint.xyz, 'pTint') : null;
			m.fragmentNode = Fn(() => {
				const r2 = dot(vCorner, vCorner); // gl_PointCoord math: dot(d, d) * 4 with d = corner / 2
				Discard(r2.greaterThan(1));
				const a = exp(r2.mul(-3.5));
				const c = vTint ?? mix(vec3(1.0, 0.45, 0.2), vec3(0.45, 0.75, 1.0), clamp(vValue, 0, 1));
				return vec4(c.mul(a).mul(gain), 1);
			})();

			const mesh = new THREE.Mesh(g, m);
			mesh.frustumCulled = false;
			mesh.renderOrder = order;
			this.scene.add(mesh);
			return mesh;
		};

		make(this.dustAttr, null, this.cfg.DUST, 1.6, 0.12, 120);
		make(this.moonPoint, this.moonTint, 2, 2.2, 0.55, 140);
	}

	// ------------------------------------------------------------------------------- trails
	private buildTrails() {
		const { TRAIL } = this.cfg;
		for (let k = 0; k < 2; k++) {
			const g = new THREE.BufferGeometry();
			const pos = new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3);
			const alpha = new THREE.BufferAttribute(new Float32Array(TRAIL), 1);
			pos.setUsage(THREE.DynamicDrawUsage);
			alpha.setUsage(THREE.DynamicDrawUsage);
			g.setAttribute('position', pos);
			g.setAttribute('aAlpha', alpha);
			const tint = uniform(new THREE.Vector3(1, 1, 1));
			const m = new THREE.LineBasicNodeMaterial({
				transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false
			});
			m.fragmentNode = vec4(tint.mul(varying(attribute('aAlpha', 'float'), 'tAlpha')), 1);
			const line = new THREE.Line(g, m);
			line.frustumCulled = false;
			line.renderOrder = 130;
			line.visible = false;
			this.scene.add(line);
			this.trails.push({ line, pos, alpha, tint });
		}
	}

	// ------------------------------------------------------------------------------- post
	/**
	 * Scene pass (MSAA) -> bloom -> composite. Replaces the MSAA framebuffer, the blit, the
	 * 6-level down/up chain and COMPOSITE_FS. three's BloomNode is a different (mip-chain
	 * gaussian) bloom from the dual-filter one in the page, so expect to retune threshold,
	 * radius and uBloomGain.
	 */
	private buildPipeline(samples: number) {
		const scenePass = pass(this.scene, this.camera, { samples });
		const sceneTex = scenePass.getTextureNode('output');
		const bloomPass = bloom(sceneTex, 1, 0.6, 1.2);
		// @types/three still lists getTexture(); the runtime method in r187 is getTextureNode().
		const bloomTex = (bloomPass as any).getTextureNode();
		const { uLens, uLensCount, uTime, uBloomGain } = this as any;

		const composite = Fn(() => {
			// screenCoordinate is physical pixels with y up, the same convention as the lens data
			// and as gl_FragCoord / vUv * uRes in the original.
			const px = screenCoordinate.toVar();
			const shadow = float(1).toVar();
			Loop(MAX_LENS, ({ i }) => {
				If(i.lessThan(uLensCount), () => {
					const L = uLens.element(i);
					const d = px.sub(L.xy);
					const r = max(length(d), 1e-3);
					shadow.mulAssign(smoothstep(L.w.mul(2.45), L.w.mul(2.6), r));
					px.assign(L.xy.add(d.div(r).mul(r.sub(L.z.div(r)))));
				});
			});
			const uv = clamp(px.div(screenSize), 0, 1);
			const cd = screenUV.sub(0.5);
			const ca = cd.mul(dot(cd, cd)).mul(0.006);
			const col = vec3(
				sceneTex.sample(uv.add(ca)).r,
				sceneTex.sample(uv).g,
				sceneTex.sample(uv.sub(ca)).b
			).toVar();
			col.assign(col.add(bloomTex.sample(uv).rgb.mul(uBloomGain)).mul(shadow));
			col.assign(aces(col.mul(1.05)));
			const vig = float(1).sub(
				smoothstep(0.35, 1.15, length(cd.mul(vec2(screenSize.x.div(screenSize.y), 1))).mul(0.95))
			);
			col.mulAssign(mix(0.5, 1.0, vig));
			col.assign(pow(col, vec3(1 / 2.2)));
			col.addAssign(hash12(screenCoordinate.add(fract(uTime).mul(91.0))).sub(0.5).mul(0.028));
			return vec4(col, 1);
		})();

		this.pipeline = new THREE.RenderPipeline(this.renderer, composite);
		// The composite already tone maps (ACES) and applies gamma, so turn three's output transform off.
		this.pipeline.outputColorTransform = false;
	}

	/** Called when the quality tier changes MSAA. */
	setSamples(samples: number) {
		this.pipeline.dispose?.();
		this.buildPipeline(samples);
	}

	// ------------------------------------------------------------------------------- sizing
	/** Replaces resize()/buildTargets(): the canvas, the render targets and the bloom chain all follow. */
	resize(cssW: number, cssH: number, dpr: number) {
		this.renderer.setPixelRatio(dpr);
		this.renderer.setSize(cssW, cssH, false); // false: the page's CSS owns the canvas box
		const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
		this.camera.aspect = size.x / size.y;
		this.camera.updateProjectionMatrix();
		this.uPixels.value = size.y / 2 / Math.tan(this.cfg.FOV / 2);
		return { w: size.x, h: size.y };
	}

	// ------------------------------------------------------------------------------- per frame
	render(f: FrameInput) {
		const { MAX_BODIES, DUST, TRAIL } = this.cfg;
		this.uTime.value = f.time;
		this.uLift.value = f.sheetLift;
		this.uLensCount.value = f.lensCount;
		for (let i = 0; i < MAX_LENS; i++) (this.uLens.array[i] as THREE.Vector4).fromArray(f.lens, i * 4);

		// Camera: three builds the view/projection matrices; the page keeps its own for picking.
		const cam = this.camera;
		cam.position.fromArray(f.eye);
		cam.up.set(0, 1, 0);
		cam.lookAt(f.target[0], f.target[1], f.target[2]);
		cam.updateMatrixWorld();
		this.uRight.value.setFromMatrixColumn(cam.matrixWorld, 0);
		this.uUp.value.setFromMatrixColumn(cam.matrixWorld, 1);
		this.sky.position.copy(cam.position);

		// Wave texture (was texSubImage2D).
		const wd = this.waveData;
		for (let i = 0; i < wd.length; i++) wd[i] = THREE.DataUtils.toHalfFloat(f.waveH[i]);
		this.waveTex.needsUpdate = true;

		// Bodies and lights.
		for (let i = 0; i < MAX_BODIES; i++) {
			const b = f.bodies[i];
			(this.uBodies.array[i] as THREE.Vector4).set(b ? b.x : 0, b ? b.z : 0, b ? b.mass : 0, b ? b.soften : 1);
		}
		const lights = f.bodies.filter((b) => b.kind !== 'planet').slice(0, MAX_LIGHTS);
		for (let i = 0; i < MAX_LIGHTS; i++) {
			const l = lights[i];
			const w = l ? (l.kind === 'star' ? Math.sqrt(l.mass) : 0.6 * Math.sqrt(l.mass)) : 0;
			(this.uLights.array[i] as THREE.Vector4).set(l ? l.x : 0, l ? l.y : 0, l ? l.z : 0, w);
			(this.uLightColors.array[i] as THREE.Vector3).fromArray(l ? LIGHT_COLORS[l.kind as 'star' | 'hole'] : [0, 0, 0]);
		}

		this.bodies.begin();
		this.glowFlat.begin();
		this.glowHalo.begin();
		for (const b of f.bodies) {
			const R = f.radiusOf(b);
			const nearest = lights.reduce(
				(best, l) => {
					const d = (l.x - b.x) ** 2 + (l.z - b.z) ** 2;
					return d < best.d ? { d, l } : best;
				},
				{ d: Infinity, l: null as GpuBody | null }
			).l;
			this.bodies.push({
				aCenter: [b.x, b.y, b.z],
				aA: [R * 1.35, R, KIND_ID[b.kind], 0],
				aFlat: [0],
				aHue: b.hue,
				aLight: nearest ? [nearest.x, nearest.y, nearest.z] : [0, 30, 0]
			});
			const glow = (batch: QuadBatch, kind: number, ratio: number, flat: number, gain: number) =>
				batch.push({ aCenter: [b.x, b.y, b.z], aA: [R * ratio, ratio, kind, gain], aFlat: [flat] });
			if (b.kind === 'hole') glow(this.glowFlat, 3, 10, 1, 1);
			if (b.kind === 'star') glow(this.glowHalo, 0, 5, 0, 0.35);
			if (b.kind === 'hole') glow(this.glowHalo, 2, 3, 0, 1);
		}
		this.bodies.end();
		this.glowFlat.end();
		this.glowHalo.end();

		// Sheet bands, far to near.
		const rows = f.sheetOrder.axis === 'z';
		const set = rows ? this.rowBands : this.colBands;
		for (const m of this.rowBands) m.visible = rows;
		for (const m of this.colBands) m.visible = !rows;
		set.forEach((m, band) => {
			m.renderOrder = 10 + (f.sheetOrder.ascending ? band : set.length - 1 - band);
		});

		// Dust.
		this.dustAttr.array.set(f.dustData.subarray(0, DUST * 4));
		this.dustAttr.needsUpdate = true;

		// Moons and trails.
		f.moons.forEach((m, i) => {
			this.moonPoint.array.set([m.pos[0], m.pos[1], m.pos[2], 1], i * 4);
			this.moonTint.array.set(
				[m.tint[0] * m.fade, m.tint[1] * m.fade, m.tint[2] * m.fade, 0.55 * (0.4 + 0.6 * m.fade)],
				i * 4
			);
			const t = this.trails[i];
			const n = Math.min(m.trail.length, TRAIL);
			t.line.visible = n >= 2;
			if (n < 2) return;
			m.trail.slice(0, n).forEach((p, k) => {
				t.pos.array.set(p, k * 3);
				t.alpha.array[k] = (1 - k / n) ** 1.5;
			});
			t.pos.needsUpdate = t.alpha.needsUpdate = true;
			t.line.geometry.setDrawRange(0, n);
			(t.tint.value as THREE.Vector3).set(m.tint[0] * m.fade, m.tint[1] * m.fade, m.tint[2] * m.fade);
		});
		this.moonPoint.needsUpdate = this.moonTint.needsUpdate = true;

		this.pipeline.render();
	}

	dispose() {
		this.renderer.dispose();
	}
}
