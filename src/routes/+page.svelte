<script lang="ts">
	/**
	 * Original idea and code created by Guilherme Almeida Zeni
	 * https://github.com/Guillhermm/web-ai-experiments
	 * Translated to Threejs Shader Language and upgraded to use the WebGPU capabilities of
	 * Threejs. This effort was done solely to understand the physics behind the simulation and
	 * how one would go about visualizing the physics.
	 * Added information page using Star Trek LCARs dashboard theme.
	 * As you will see on the informational page, Guilherme was quite clever in depicting
	 * the simulation using Threejs.
	 */

	import { SpacetimeGpu } from '#lib/components/spacetime-gpu.ts'
	import StarTrekInfoPanel from '#lib/components/StarTrekInfoPanel.svelte'

	// World units: bodies live in the square from -HALF to HALF in the XZ plane, height is Y.
	// The drawn sheet reaches EXTENT and fades from FADE_START to FADE_END, tuned so the grid
	// is nearly gone where the play area ends: whatever looks clickable is clickable.
	// See the information page for more information.
	const HALF = 24
	const WALL = HALF - 1
	const EXTENT = 36
	const FADE_START = 6
	const FADE_END = 34
	const DEPTH = 6.5
	const G = 520
	const MAX_BODIES = 8
	const MASS_MIN = 0.2
	const SHEET_BAND = 8
	const WAVE_N = 192
	const WAVE_CELL = (2 * HALF) / WAVE_N
	const WAVE_C2 = 0.22
	// Steps per second. Ripples travel sqrt(WAVE_C2) cells per step, about 28 world units/s,
	// faster than stars and planets orbit. Anything orbiting close to a heavy black hole, and
	// thrown bodies, can still outrun them.
	const WAVE_RATE = 240
	const WAVE_DAMP = 0.993
	// Faster ripples spread over a wider ring, so disturbances push harder to stay as visible.
	const KICK_GAIN = 1.6
	const SHADE_REF = DEPTH * 1.9
	const DUST = 1800
	const DUST_SPREAD = [2.2, 12]
	// Grains and moons flung farther than this from the heaviest body go back into orbit around it,
	// so the disk keeps being stirred by the planets but never drains away.
	const DUST_LEASH = 14
	const MOON_LEASH = 10
	const TRAIL = 220
	const SUBSTEPS = 3
	const FOV = 0.8

	const KINDS = {
		star: { soften: 2.4, maxMass: 6, radius: (m) => 0.75 + 0.35 * Math.sqrt(m) },
		planet: { soften: 1.6, maxMass: 3, radius: (m) => 0.35 + 0.33 * Math.sqrt(m) },
		hole: { soften: 1.25, maxMass: 10, radius: (m) => 0.3 + 0.22 * Math.sqrt(m) }
	}

	// The sheet is the softened Newtonian potential -G m / sqrt(r^2 + s^2) drawn at one scale for
	// every kind, so everything that orbits is pulled by exactly the slope that is drawn, and a
	// compact body (smaller s) digs a deeper well than a star of the same mass. A star's well is
	// DEPTH * mass deep.
	const WELL_SCALE = DEPTH * KINDS.star.soften

	const wellHeight = (bodies, x, z) => {
		let h = 0
		for (const b of bodies) {
			const dx = x - b.x
			const dz = z - b.z
			h -= (WELL_SCALE * b.mass) / Math.sqrt(dx * dx + dz * dz + b.soften * b.soften)
		}
		return h
	}

	const gravityAt = (bodies, x, z, skip) => {
		let ax = 0
		let az = 0
		for (const b of bodies) {
			if (b === skip) continue
			const dx = b.x - x
			const dz = b.z - z
			const d2 = dx * dx + dz * dz + b.soften * b.soften
			const f = (G * b.mass) / (d2 * Math.sqrt(d2))
			ax += f * dx
			az += f * dz
		}
		return [ax, az]
	}

	const circularSpeed = (mass, soften, r) =>
		Math.sqrt((G * mass * r * r) / (r * r + soften * soften) ** 1.5)

	// Keeps a body inside the square sheet, bouncing it off the edge with some loss.
	const bounceInSquare = (b, wall) => {
		for (const [p, v] of [
			['x', 'vx'],
			['z', 'vz']
		]) {
			if (Math.abs(b[p]) <= wall) continue
			const side = Math.sign(b[p])
			b[p] = side * wall
			if (b[v] * side > 0) b[v] *= -0.6
		}
	}

	// Height of a sphere's center when it rests in the sheet without cutting through it: the
	// highest point, over a disc under the sphere, of the surface plus the sphere's cap there.
	const restingHeight = (heightAt, x, z, radius) => {
		let top = heightAt(x, z) + radius
		for (let ring = 1; ring <= 6; ring++) {
			const r = (radius * ring) / 6
			const cap = Math.sqrt(Math.max(0, radius * radius - r * r))
			for (let k = 0; k < 12; k++) {
				const a = (k / 12) * Math.PI * 2
				top = Math.max(top, heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r) + cap)
			}
		}
		return top
	}

	// Which way to walk the sheet so the bands farthest from the eye are drawn first. Walking
	// along the axis the camera mostly looks down is the classic painter's order for a height field.
	const sheetDrawOrder = (eye, target) => {
		const dx = eye[0] - target[0]
		const dz = eye[2] - target[2]
		return Math.abs(dz) >= Math.abs(dx)
			? { axis: 'z', ascending: dz > 0 }
			: { axis: 'x', ascending: dx > 0 }
	}

	// Heavy bodies drag the whole sheet down, since the potential fades slowly. Measuring how far
	// the edge of the play area has sunk lets the sheet be lifted back, so flat space stays at zero.
	const farFieldLevel = (bodies) => {
		let sum = 0
		for (let k = 0; k < 16; k++) {
			const a = (k / 16) * Math.PI * 2
			sum += wellHeight(bodies, Math.cos(a) * HALF, Math.sin(a) * HALF)
		}
		return sum / 16
	}

	// Render quality, from full down. Phones with weak GPUs step down one tier at a time while
	// frames stay slow. Tier 0 is what every capable device gets.
	const QUALITY_TIERS = [
		{ dpr: 1.75, msaa: 4, mesh: 400 },
		{ dpr: 1.75, msaa: 0, mesh: 400 },
		{ dpr: 1.4, msaa: 0, mesh: 280 },
		{ dpr: 1.1, msaa: 0, mesh: 200 },
		{ dpr: 0.85, msaa: 0, mesh: 160 }
	]
	const SLOW_FRAME_MS = 1000 / 45

	// Fed the median frame time of each sampling window. Steps down while frames are slow. If a
	// step brings no real gain, the display is capping the frame rate (a phone in power saving,
	// say), so it goes back up and stops for good: that device was never short of GPU.
	const adaptQuality = (state, medianMs) => {
		if (state.settled) return state
		if (state.before !== undefined && medianMs > state.before * 0.9)
			return { tier: state.tier - 1, settled: true }
		if (medianMs > SLOW_FRAME_MS && state.tier < QUALITY_TIERS.length - 1)
			return { tier: state.tier + 1, before: medianMs }
		return { tier: state.tier }
	}

	const MOON_FADE_IN = 1.2
	const MOON_FADE_OUT = 0.6

	// Opacity of a moon over time: down while it is leaving, up otherwise, in seconds.
	const stepFade = (fade, leaving, dt) =>
		leaving ? Math.max(0, fade - dt / MOON_FADE_OUT) : Math.min(1, fade + dt / MOON_FADE_IN)

	const clampMass = (kind, mass) => Math.min(KINDS[kind].maxMass, Math.max(MASS_MIN, mass))

	// Two black holes radiate about 5% of their mass away as gravitational waves when they merge.
	const HOLE_MERGER_LOSS = 0.05

	const mergeBodies = (a, b) => {
		const sum = a.mass + b.mass
		const mass = a.kind === 'hole' && b.kind === 'hole' ? sum * (1 - HOLE_MERGER_LOSS) : sum
		const heavy = a.mass >= b.mass ? a : b
		const kind =
			a.kind === 'hole' || b.kind === 'hole'
				? 'hole'
				: a.kind === 'star' || b.kind === 'star'
					? 'star'
					: 'planet'
		return {
			x: (a.x * a.mass + b.x * b.mass) / sum,
			z: (a.z * a.mass + b.z * b.mass) / sum,
			vx: (a.vx * a.mass + b.vx * b.mass) / sum,
			vz: (a.vz * a.mass + b.vz * b.mass) / sum,
			mass,
			kind,
			hue: heavy.hue
		}
	}

	// Damped wave equation on a square grid, edges pinned. Returns the peak amplitude.
	const stepWaves = (h, v, n) => {
		let peak = 0
		for (let j = 1; j < n - 1; j++) {
			for (let i = 1; i < n - 1; i++) {
				const k = j * n + i
				const lap = h[k - 1] + h[k + 1] + h[k - n] + h[k + n] - 4 * h[k]
				v[k] = (v[k] + WAVE_C2 * lap) * WAVE_DAMP
			}
		}
		for (let k = 0; k < h.length; k++) {
			h[k] += v[k]
			const a = Math.abs(h[k]) + Math.abs(v[k])
			if (a > peak) peak = a
		}
		return peak
	}

	// Wave nodes sit at texel centers, matching LINEAR sampling of the wave texture on the GPU.
	const sampleWave = (h, x, z) => {
		const n = WAVE_N
		const gx = Math.min(n - 1.001, Math.max(0, (x + HALF) / WAVE_CELL - 0.5))
		const gz = Math.min(n - 1.001, Math.max(0, (z + HALF) / WAVE_CELL - 0.5))
		const i = Math.floor(gx)
		const j = Math.floor(gz)
		const fx = gx - i
		const fz = gz - j
		const k = j * n + i
		const a = h[k] * (1 - fx) + h[k + 1] * fx
		const b = h[k + n] * (1 - fx) + h[k + n + 1] * fx
		return a * (1 - fz) + b * fz
	}

	const TAP_SLOP = 10
	const TAP_MS = 300
	const DOUBLE_TAP_MS = 350
	const DOUBLE_TAP_REACH = 32
	const LONG_PRESS_MS = 550

	// down carries a moved flag set while the pointer was held, so a finger that
	// wanders off and comes back is not a tap.
	const isTap = (down, up) =>
		!down.moved && up.t - down.t < TAP_MS && Math.hypot(up.x - down.x, up.y - down.y) < TAP_SLOP

	const isDoubleTap = (prev, tap) =>
		!!prev &&
		tap.t - prev.t < DOUBLE_TAP_MS &&
		Math.hypot(tap.x - prev.x, tap.y - prev.y) < DOUBLE_TAP_REACH

	const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
	const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
	const cross = (a, b) => [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0]
	]
	const normalize = (a) => {
		const l = Math.hypot(a[0], a[1], a[2]) || 1
		return [a[0] / l, a[1] / l, a[2] / l]
	}

	// Column-major 4x4 matrices, the layout WebGL expects.
	const perspective = (fovy, aspect, near, far) => {
		const f = 1 / Math.tan(fovy / 2)
		const nf = 1 / (near - far)
		return new Float32Array([
			f / aspect,
			0,
			0,
			0,
			0,
			f,
			0,
			0,
			0,
			0,
			(far + near) * nf,
			-1,
			0,
			0,
			2 * far * near * nf,
			0
		])
	}

	const lookAt = (eye, target, up) => {
		const z = normalize(sub(eye, target))
		const x = normalize(cross(up, z))
		const y = cross(z, x)
		return new Float32Array([
			x[0],
			y[0],
			z[0],
			0,
			x[1],
			y[1],
			z[1],
			0,
			x[2],
			y[2],
			z[2],
			0,
			-dot(x, eye),
			-dot(y, eye),
			-dot(z, eye),
			1
		])
	}

	const multiply = (a, b) => {
		const out = new Float32Array(16)
		for (let c = 0; c < 4; c++) {
			for (let r = 0; r < 4; r++) {
				let s = 0
				for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]
				out[c * 4 + r] = s
			}
		}
		return out
	}

	const invert = (a) => {
		const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a
		const b00 = a00 * a11 - a01 * a10
		const b01 = a00 * a12 - a02 * a10
		const b02 = a00 * a13 - a03 * a10
		const b03 = a01 * a12 - a02 * a11
		const b04 = a01 * a13 - a03 * a11
		const b05 = a02 * a13 - a03 * a12
		const b06 = a20 * a31 - a21 * a30
		const b07 = a20 * a32 - a22 * a30
		const b08 = a20 * a33 - a23 * a30
		const b09 = a21 * a32 - a22 * a31
		const b10 = a21 * a33 - a23 * a31
		const b11 = a22 * a33 - a23 * a32
		const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06
		if (!det) return null
		const d = 1 / det
		return new Float32Array([
			(a11 * b11 - a12 * b10 + a13 * b09) * d,
			(a02 * b10 - a01 * b11 - a03 * b09) * d,
			(a31 * b05 - a32 * b04 + a33 * b03) * d,
			(a22 * b04 - a21 * b05 - a23 * b03) * d,
			(a12 * b08 - a10 * b11 - a13 * b07) * d,
			(a00 * b11 - a02 * b08 + a03 * b07) * d,
			(a32 * b02 - a30 * b05 - a33 * b01) * d,
			(a20 * b05 - a22 * b02 + a23 * b01) * d,
			(a10 * b10 - a11 * b08 + a13 * b06) * d,
			(a01 * b08 - a00 * b10 - a03 * b06) * d,
			(a30 * b04 - a31 * b02 + a33 * b00) * d,
			(a21 * b02 - a20 * b04 - a23 * b00) * d,
			(a11 * b07 - a10 * b09 - a12 * b06) * d,
			(a00 * b09 - a01 * b07 + a02 * b06) * d,
			(a31 * b01 - a30 * b03 - a32 * b00) * d,
			(a20 * b03 - a21 * b01 + a22 * b00) * d
		])
	}

	const transform = (m, p) => [
		m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
		m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
		m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
		m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]
	]

	const rayFromNdc = (invViewProj, nx, ny) => {
		const a = transform(invViewProj, [nx, ny, -1])
		const b = transform(invViewProj, [nx, ny, 1])
		const origin = [a[0] / a[3], a[1] / a[3], a[2] / a[3]]
		return { origin, dir: normalize(sub([b[0] / b[3], b[1] / b[3], b[2] / b[3]], origin)) }
	}

	const raySphere = (origin, dir, center, radius) => {
		const oc = sub(origin, center)
		const b = dot(oc, dir)
		const disc = b * b - (dot(oc, oc) - radius * radius)
		if (disc < 0) return null
		const t = -b - Math.sqrt(disc)
		return t > 0 ? t : null
	}

	const rayPlaneY = (origin, dir, y) => {
		if (Math.abs(dir[1]) < 1e-6) return null
		const t = (y - origin[1]) / dir[1]
		return t > 0 ? [origin[0] + dir[0] * t, y, origin[2] + dir[2] * t] : null
	}

	// March along the ray until it dips under the height field, then bisect.
	const pickSurface = (origin, dir, heightAt, maxT = 300, step = 0.2) => {
		const at = (t) => [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t]
		const gap = (p) => p[1] - heightAt(p[0], p[2])
		if (gap(origin) < 0) return null
		let prev = 0
		for (let t = step; t < maxT; t += step) {
			if (gap(at(t)) < 0) {
				let lo = prev
				let hi = t
				for (let i = 0; i < 30; i++) {
					const mid = (lo + hi) / 2
					if (gap(at(mid)) < 0) hi = mid
					else lo = mid
				}
				return at(hi)
			}
			prev = t
		}
		return null
	}

	const GPU_CFG = {
		HALF,
		EXTENT,
		FADE_START,
		FADE_END,
		WELL_SCALE,
		SHADE_REF,
		WAVE_N,
		MAX_BODIES,
		DUST,
		TRAIL,
		SHEET_BAND,
		FOV
	}

	const boot = async () => {
		const canvas = document.getElementById('scene') as HTMLCanvasElement
		const hints = document.getElementById('hints')
		let gpu: SpacetimeGpu
		try {
			// WebGPU where available, three's WebGL 2 backend otherwise.
			gpu = await SpacetimeGpu.create(canvas, GPU_CFG)
		} catch {
			document.getElementById('fallback').hidden = false
			hints.hidden = true
			return
		}
		const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

		let quality = { tier: 0 }
		gpu.setSamples(QUALITY_TIERS[0].msaa)
		gpu.buildSheet(QUALITY_TIERS[0].mesh)

		// Plain CPU arrays; the renderer copies from them every frame.
		const dustData = new Float32Array(DUST * 4)
		const moonData = new Float32Array(8)
		const waveH = new Float32Array(WAVE_N * WAVE_N)
		const waveV = new Float32Array(WAVE_N * WAVE_N)

		const cam = { yaw: 0.6, pitch: 0.62, dist: 28, target: [0, -2.5, 0] }
		const view = {
			eye: [0, 0, 0],
			viewProj: null,
			invViewProj: null,
			right: [1, 0, 0],
			up: [0, 1, 0],
			pixels: 1
		}

		// Drawing-buffer size in pixels; replaces targets.w / targets.h.
		let drawW = 1
		let drawH = 1

		const resize = (force = false) => {
			const dpr = Math.min(window.devicePixelRatio || 1, QUALITY_TIERS[quality.tier].dpr)
			const cw = canvas.clientWidth
			const ch = canvas.clientHeight
			const w = Math.max(1, Math.floor(cw * dpr))
			const h = Math.max(1, Math.floor(ch * dpr))
			if (!force && w === drawW && h === drawH) return
			;({ w: drawW, h: drawH } = gpu.resize(cw, ch, dpr))
		}

		const updateCamera = () => {
			// The field of view is vertical, so portrait screens need to back off to fit the sheet's width.
			const dist = cam.dist * Math.max(1, 1.3 / (drawW / drawH))
			const cp = Math.cos(cam.pitch)
			const eye = [
				cam.target[0] + dist * cp * Math.sin(cam.yaw),
				cam.target[1] + dist * Math.sin(cam.pitch),
				cam.target[2] + dist * cp * Math.cos(cam.yaw)
			]
			// Never let a low, close camera slip under the sheet.
			eye[1] = Math.max(eye[1], surfaceAt(eye[0], eye[2]) + 1.2)
			const v = lookAt(eye, cam.target, [0, 1, 0])
			const p = perspective(FOV, drawW / drawH, 0.1, 400)
			view.eye = eye
			view.viewProj = multiply(p, v)
			view.invViewProj = invert(view.viewProj)
			view.right = [v[0], v[4], v[8]]
			view.up = [v[1], v[5], v[9]]
			view.pixels = drawH / 2 / Math.tan(FOV / 2)
		}

		const bodies = []
		// Only planets show a hue, so only planets take one from the cycle.
		const HUES = [
			[0.75, 0.45, 1.0],
			[0.3, 1.0, 0.65],
			[0.25, 0.75, 1.0],
			[1.0, 0.55, 0.35],
			[1.0, 0.4, 0.7]
		]
		let hueIndex = 0

		const radiusOf = (b) => KINDS[b.kind].radius(b.mass)
		let sheetLift = 0
		const surfaceAt = (x, z) => wellHeight(bodies, x, z) + sampleWave(waveH, x, z) - sheetLift

		const addBody = (props) => {
			if (bodies.length >= MAX_BODIES) return null
			const b = {
				vx: 0,
				vz: 0,
				hue: props.kind === 'planet' ? HUES[hueIndex++ % HUES.length] : HUES[0],
				...props,
				target: props.mass,
				soften: KINDS[props.kind].soften,
				y: 0,
				ax: 0,
				az: 0
			}
			bodies.push(b)
			return b
		}

		const removeBody = (b) => {
			if (bodies.length > 1) bodies.splice(bodies.indexOf(b), 1)
		}

		const kick = (x, z, amount) => {
			const ci = Math.round((x + HALF) / WAVE_CELL - 0.5)
			const cj = Math.round((z + HALF) / WAVE_CELL - 0.5)
			const reach = 4
			for (let j = cj - reach; j <= cj + reach; j++) {
				for (let i = ci - reach; i <= ci + reach; i++) {
					if (i < 1 || j < 1 || i >= WAVE_N - 1 || j >= WAVE_N - 1) continue
					const wx = -HALF + (i + 0.5) * WAVE_CELL - x
					const wz = -HALF + (j + 0.5) * WAVE_CELL - z
					waveV[j * WAVE_N + i] += amount * KICK_GAIN * Math.exp(-(wx * wx + wz * wz) / 0.35)
				}
			}
		}

		const heaviest = () => bodies.reduce((a, b) => (b.mass > a.mass ? b : a))

		// Orbit the body that pulls hardest at this point, so new things settle into orbits.
		const orbitVelocity = (x, z, skip) => {
			let host = null
			let best = 0
			for (const b of bodies) {
				if (b === skip) continue
				const d2 = (b.x - x) ** 2 + (b.z - z) ** 2 + b.soften ** 2
				const pull = b.mass / d2
				if (pull > best) {
					best = pull
					host = b
				}
			}
			if (!host) return [0, 0]
			const dx = x - host.x
			const dz = z - host.z
			const r = Math.hypot(dx, dz) || 1
			const v = circularSpeed(host.mass, host.soften, r)
			return [host.vx - (dz / r) * v, host.vz + (dx / r) * v]
		}

		const dust = new Float32Array(DUST * 4)
		const placeOrbiter = (arr, k, rMin, rMax) => {
			const host = heaviest()
			const R = radiusOf(host)
			const r = Math.max(R * 1.8, rMin) + (rMax - rMin) * Math.random() ** 0.8
			const a = Math.random() * Math.PI * 2
			const v = circularSpeed(host.mass, host.soften, r) * (0.97 + Math.random() * 0.06)
			arr[k] = host.x + Math.cos(a) * r
			arr[k + 1] = host.z + Math.sin(a) * r
			arr[k + 2] = host.vx - Math.sin(a) * v
			arr[k + 3] = host.vz + Math.cos(a) * v
		}

		const MOON_TINTS = [
			[0.6, 1.4, 1.6],
			[1.6, 0.8, 1.4]
		]
		const moons = MOON_TINTS.map((tint) => ({
			s: new Float32Array(4),
			tint,
			trail: [],
			fade: 1,
			leaving: false
		}))

		const stepOrbiter = (s, k, h) => {
			const [ax, az] = gravityAt(bodies, s[k], s[k + 1])
			s[k + 2] += ax * h
			s[k + 3] += az * h
			s[k] += s[k + 2] * h
			s[k + 1] += s[k + 3] * h
		}

		const swallowed = (x, z) => {
			for (const b of bodies) {
				const R = radiusOf(b)
				if ((x - b.x) ** 2 + (z - b.z) ** 2 < R * R) return true
			}
			return Math.max(Math.abs(x), Math.abs(z)) > HALF + 1
		}

		let drag = null
		let waveClock = 0

		const simulate = (dt) => {
			for (const b of bodies) {
				if (Math.abs(b.target - b.mass) > 1e-3) b.mass += (b.target - b.mass) * 0.12
			}

			const h = dt / SUBSTEPS
			for (let s = 0; s < SUBSTEPS; s++) {
				for (const b of bodies) [b.ax, b.az] = gravityAt(bodies, b.x, b.z, b)
				for (const b of bodies) {
					if (drag?.body === b) continue
					b.vx += b.ax * h
					b.vz += b.az * h
					b.x += b.vx * h
					b.z += b.vz * h
					bounceInSquare(b, WALL)
				}
				for (let k = 0; k < DUST * 4; k += 4) stepOrbiter(dust, k, h)
				for (const m of moons) stepOrbiter(m.s, 0, h)
			}

			if (drag?.body) {
				const b = drag.body
				const px = b.x
				const pz = b.z
				b.x += (drag.tx - b.x) * 0.4
				b.z += (drag.tz - b.z) * 0.4
				const vx = (b.x - px) / dt
				const vz = (b.z - pz) / dt
				b.vx += (vx - b.vx) * 0.5
				b.vz += (vz - b.vz) * 0.5
				const speed = Math.hypot(vx, vz)
				if (speed > 1) kick(b.x, b.z, -0.21 * dt * Math.min(speed, 40) * b.mass)
			}

			for (let i = 0; i < bodies.length; i++) {
				for (let j = i + 1; j < bodies.length; j++) {
					const a = bodies[i]
					const b = bodies[j]
					const reach = (radiusOf(a) + radiusOf(b)) * 0.75
					if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > reach * reach) continue
					const merged = mergeBodies(a, b)
					const keep = a.mass >= b.mass ? a : b
					Object.assign(keep, merged, {
						target: clampMass(merged.kind, merged.mass),
						soften: KINDS[merged.kind].soften
					})
					keep.mass = clampMass(keep.kind, keep.mass)
					if (drag?.body === a || drag?.body === b) drag = null
					bodies.splice(bodies.indexOf(keep === a ? b : a), 1)
					kick(keep.x, keep.z, -2.2)
					j = bodies.length
					i = bodies.length
				}
			}

			for (const b of bodies) {
				const a = Math.hypot(b.ax, b.az)
				if (a > 0.5) kick(b.x, b.z, -0.0168 * dt * b.mass * Math.min(a, 60))
			}
			waveClock += dt
			for (; waveClock >= 1 / WAVE_RATE; waveClock -= 1 / WAVE_RATE) stepWaves(waveH, waveV, WAVE_N)

			const host = heaviest()
			const lost = (x, z, leash) =>
				swallowed(x, z) || (x - host.x) ** 2 + (z - host.z) ** 2 > leash * leash
			for (let k = 0; k < DUST * 4; k += 4) {
				if (lost(dust[k], dust[k + 1], DUST_LEASH)) placeOrbiter(dust, k, ...DUST_SPREAD)
			}
			// A moon that hits a body falls in with a ripple; one flung too far fades out first.
			// Either way the new moon fades in, so it reads as a new moon and not a jump.
			for (const m of moons) {
				const hit = swallowed(m.s[0], m.s[1])
				if (hit) kick(m.s[0], m.s[1], -0.6)
				if (!hit && !m.leaving && lost(m.s[0], m.s[1], MOON_LEASH)) m.leaving = true
				m.fade = stepFade(m.fade, m.leaving, dt)
				if (hit || (m.leaving && m.fade === 0)) {
					placeOrbiter(m.s, 0, 4, 7)
					m.trail.length = 0
					m.fade = 0
					m.leaving = false
				}
			}
		}

		const draw = (time) => {
			sheetLift = farFieldLevel(bodies)
			updateCamera()
			const vp = view.viewProj

			for (const b of bodies) b.y = restingHeight(surfaceAt, b.x, b.z, radiusOf(b))
			for (let k = 0, o = 0; k < DUST * 4; k += 4, o += 4) {
				const x = dust[k]
				const z = dust[k + 1]
				dustData[o] = x
				dustData[o + 1] = surfaceAt(x, z) + 0.05
				dustData[o + 2] = z
				dustData[o + 3] = Math.hypot(dust[k + 2], dust[k + 3]) / 16
			}
			moons.forEach((m, i) => {
				const y = surfaceAt(m.s[0], m.s[1]) + 0.18
				moonData.set([m.s[0], y, m.s[1], 1], i * 4)
				m.trail.unshift([m.s[0], y, m.s[1]])
				if (m.trail.length > TRAIL) m.trail.pop()
			})

			const lens = new Float32Array(16)
			let lensCount = 0
			for (const b of bodies) {
				if (b.kind !== 'hole' || lensCount >= 4) continue
				const c = transform(vp, [b.x, b.y, b.z])
				if (c[3] <= 0.1) continue
				const R = radiusOf(b)
				const sx = ((c[0] / c[3]) * 0.5 + 0.5) * drawW
				const sy = ((c[1] / c[3]) * 0.5 + 0.5) * drawH
				const rPx = (R * view.pixels) / c[3]
				// With E = 2.04 R the lensed image of the black sphere ends at 2.6 R, the shadow edge,
				// and the photon ring glow lands just outside it, at 2.89 R.
				const einstein = rPx * 2.04
				lens.set([sx, sy, einstein * einstein, rPx], lensCount++ * 4)
			}

			gpu.render({
				time,
				eye: view.eye,
				target: cam.target,
				sheetLift,
				waveH,
				bodies,
				radiusOf,
				sheetOrder: sheetDrawOrder(view.eye, cam.target),
				dustData,
				moons: moons.map((m, i) => ({
					pos: [moonData[i * 4], moonData[i * 4 + 1], moonData[i * 4 + 2]],
					tint: m.tint,
					fade: m.fade,
					trail: m.trail
				})),
				lens,
				lensCount
			})
		}

		const rayAt = (e) => {
			const r = canvas.getBoundingClientRect()
			const nx = ((e.clientX - r.left) / r.width) * 2 - 1
			const ny = 1 - ((e.clientY - r.top) / r.height) * 2
			return rayFromNdc(view.invViewProj, nx, ny)
		}

		const bodyUnder = (ray) => {
			let hit = null
			let best = Infinity
			for (const b of bodies) {
				const t = raySphere(ray.origin, ray.dir, [b.x, b.y, b.z], radiusOf(b) * 1.4 + 0.3)
				if (t !== null && t < best) {
					best = t
					hit = b
				}
			}
			return hit
		}

		let lastInput = -Infinity
		const touched = () => {
			lastInput = performance.now()
			// hints.classList.add('is-quiet') Indest change
		}

		const addAt = (point, kind) => {
			const ray = rayAt(point)
			const p = pickSurface(ray.origin, ray.dir, surfaceAt)
			if (!p || Math.max(Math.abs(p[0]), Math.abs(p[2])) > WALL) return
			const [vx, vz] = orbitVelocity(p[0], p[2])
			const added = addBody({ x: p[0], z: p[2], vx, vz, mass: kind === 'hole' ? 1.5 : 0.5, kind })
			if (added) {
				kick(added.x, added.z, -1.6)
				navigator.vibrate?.(12)
			}
		}

		const doubleTap = (point) => {
			const b = bodyUnder(rayAt(point))
			if (b) removeBody(b)
			else addAt(point, point.shiftKey ? 'hole' : 'planet')
		}

		const aim = (e) => {
			const ray = rayAt(e)
			const p = rayPlaneY(ray.origin, ray.dir, drag.body.y)
			if (!p) return
			const max = WALL
			drag.tx = Math.min(max, Math.max(-max, p[0] + drag.ox))
			drag.tz = Math.min(max, Math.max(-max, p[2] + drag.oz))
		}

		const endDrag = (throwIt) => {
			if (drag?.body && throwIt) {
				const b = drag.body
				const speed = Math.hypot(b.vx, b.vz)
				if (speed > 30) {
					b.vx *= 30 / speed
					b.vz *= 30 / speed
				}
				kick(b.x, b.z, -0.4 * b.mass)
			}
			drag = null
			canvas.classList.remove('is-dragging', 'is-orbiting')
		}

		// Pointer events cover mouse, pen and touch alike. dblclick and wheel do not
		// exist on most phones, so taps, long presses and pinches are built here.
		const pointers = new Map()
		let pinch = null
		let lastTap = null
		let press = null

		const pinchState = () => {
			const [a, b] = [...pointers.values()]
			return {
				mid: { clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 },
				span: Math.hypot(a.x - b.x, a.y - b.y) || 1
			}
		}

		canvas.addEventListener('contextmenu', (e) => e.preventDefault())

		canvas.addEventListener('pointerdown', (e) => {
			if (e.pointerType === 'mouse' && e.button !== 0) return
			touched()
			canvas.setPointerCapture(e.pointerId)
			pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp, moved: false })

			if (pointers.size === 2) {
				clearTimeout(press?.timer)
				press = null
				endDrag(false)
				const { mid, span } = pinchState()
				const body = bodyUnder(rayAt(mid))
				pinch = { span, body, mass: body?.target, dist: cam.dist }
				return
			}
			if (pointers.size > 2) return

			const ray = rayAt(e)
			const b = bodyUnder(ray)
			if (b) {
				const p = rayPlaneY(ray.origin, ray.dir, b.y)
				drag = { body: b, ox: p ? b.x - p[0] : 0, oz: p ? b.z - p[2] : 0, tx: b.x, tz: b.z }
				canvas.classList.add('is-dragging')
				return
			}
			drag = { body: null, x: e.clientX, y: e.clientY }
			canvas.classList.add('is-orbiting')
			const point = { clientX: e.clientX, clientY: e.clientY }
			press = {
				id: e.pointerId,
				timer: setTimeout(() => {
					press.fired = true
					endDrag(false)
					addAt(point, 'hole')
				}, LONG_PRESS_MS)
			}
		})

		canvas.addEventListener('pointermove', (e) => {
			const ptr = pointers.get(e.pointerId)
			if (!ptr) {
				if (e.pointerType === 'mouse')
					canvas.classList.toggle('is-over-body', !!bodyUnder(rayAt(e)))
				return
			}
			if (Math.hypot(e.clientX - ptr.x, e.clientY - ptr.y) > TAP_SLOP) ptr.moved = true
			touched()

			if (pinch) {
				ptr.x = e.clientX
				ptr.y = e.clientY
				const ratio = pinchState().span / pinch.span
				if (pinch.body) pinch.body.target = clampMass(pinch.body.kind, pinch.mass * ratio)
				else cam.dist = Math.min(80, Math.max(10, pinch.dist / ratio))
				return
			}
			if (ptr.moved && press?.id === e.pointerId && !press.fired) {
				clearTimeout(press.timer)
				press = null
			}
			if (!drag) return
			if (drag.body) {
				aim(e)
				return
			}
			cam.yaw -= (e.clientX - drag.x) * 0.005
			cam.pitch = Math.min(1.45, Math.max(0.08, cam.pitch + (e.clientY - drag.y) * 0.004))
			drag.x = e.clientX
			drag.y = e.clientY
		})

		const lift = (e) => {
			const down = pointers.get(e.pointerId)
			if (!down) return
			pointers.delete(e.pointerId)
			if (pinch) {
				// The finger left on screen should not start orbiting from a stale position.
				if (pointers.size < 2) pinch = null
				pointers.clear()
				return
			}
			const longPressed = press?.fired
			clearTimeout(press?.timer)
			press = null
			endDrag(e.type === 'pointerup')
			if (e.type !== 'pointerup' || longPressed) return

			const tap = { x: e.clientX, y: e.clientY, t: e.timeStamp }
			if (!isTap(down, tap)) {
				lastTap = null
				return
			}
			if (isDoubleTap(lastTap, tap)) {
				lastTap = null
				doubleTap({ clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey })
			} else {
				lastTap = tap
			}
		}
		canvas.addEventListener('pointerup', lift)
		canvas.addEventListener('pointercancel', lift)

		canvas.addEventListener(
			'wheel',
			(e) => {
				e.preventDefault()
				touched()
				const b = bodyUnder(rayAt(e))
				if (b) {
					b.target = clampMass(b.kind, b.target * Math.exp(-e.deltaY * 0.0015))
					return
				}
				cam.dist = Math.min(80, Math.max(10, cam.dist * Math.exp(e.deltaY * 0.001)))
			},
			{ passive: false }
		)

		addEventListener('resize', () => resize())
		resize()
		// Pointer handlers ray-cast through the camera, and the pointer can move before the first frame.
		updateCamera()

		// Two-body start: star and planet around their shared center of mass.
		const starMass = 1.2
		const planetMass = 0.4
		const sep = 9.5
		const vRel = circularSpeed(starMass + planetMass, KINDS.star.soften, sep)
		const total = starMass + planetMass
		addBody({
			x: (-planetMass / total) * sep,
			z: 0,
			vx: 0,
			vz: (-planetMass / total) * vRel,
			mass: starMass,
			kind: 'star'
		})
		addBody({
			x: (starMass / total) * sep,
			z: 0,
			vx: 0,
			vz: (starMass / total) * vRel,
			mass: planetMass,
			kind: 'planet'
		})
		for (let k = 0; k < DUST * 4; k += 4) placeOrbiter(dust, k, ...DUST_SPREAD)
		moons.forEach((m) => placeOrbiter(m.s, 0, 4, 7))

		// Frame times are sampled after a short settling period, about two seconds' worth at a time,
		// skipping gaps such as a hidden tab.
		const frameTimes = []
		let sampledMs = 0
		let sampleFrom = performance.now() + 1500
		const watchFrameRate = (now, interval) => {
			if (quality.settled || now < sampleFrom || interval > 1000) return
			frameTimes.push(interval)
			sampledMs += interval
			if (frameTimes.length < 90 && (sampledMs < 2000 || frameTimes.length < 8)) return
			const median = frameTimes.sort((a, b) => a - b)[frameTimes.length >> 1]
			sampledMs = 0
			frameTimes.length = 0
			const next = adaptQuality(quality, median)
			const changed = next.tier !== quality.tier
			quality = next
			if (!changed) return
			gpu.buildSheet(QUALITY_TIERS[quality.tier].mesh)
			gpu.setSamples(QUALITY_TIERS[quality.tier].msaa)
			resize(true)
			sampleFrom = now + 1500
		}

		let last = performance.now()
		let time = 0
		const frame = (now) => {
			const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000))
			watchFrameRate(now, now - last)
			last = now
			time += dt
			if (!calm && !drag && now - lastInput > 4000) cam.yaw += dt * 0.035
			resize()
			simulate(dt)
			draw(time)
			requestAnimationFrame(frame)
		}
		requestAnimationFrame(frame)
	}

	if (typeof document !== 'undefined') boot()
</script>

<!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
<canvas
	id="scene"
	class="scene"
	role="img"
	aria-label="A glowing grid of spacetime bending around stars, planets and black holes, with dust and moons orbiting along the curvature"
></canvas>

<header class="caption">
	<h1>Curved spacetime</h1>
	<p id="fallback" class="fallback" hidden>This needs a browser with WebGPU or WebGL 2.</p>
</header>

<StarTrekInfoPanel />
