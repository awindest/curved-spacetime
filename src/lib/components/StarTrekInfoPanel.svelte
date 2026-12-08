<script lang="ts">
	import Delta from '#lib/assets/StarTrekDelta.svg'
	// physics equations
	import Tex from './Tex.svelte'
	import { eq } from './equations'
	// audio
	import scrollToTop from '#lib/assets/scrollToTop.mp3'
	import clickBeep from '#lib/assets/click-beep.mp3'

	const fontSizes = {
		/* values are in pixels */
		Small: 14,
		Medium: 16,
		Large: 20
	} as const

	type FontSize = keyof typeof fontSizes

	let isOpen = $state(false)
	// Default base font size in pixels (16px = 1rem)
	let currentFontSize = $state<FontSize>('Medium')

	// scrolling logic

	let content = $state<HTMLElement>()
	let activeId = $state('section-1')
	const labels = [
		'Interactions',
		'Physics',
		'Dynamics',
		'Sheet',
		'Mergers',
		'Ripples',
		'Black Holes',
		'Dénouement'
	]
	// Automatically sync state changes to the root <html> element
	$effect(() => {
		document.documentElement.style.fontSize = `${fontSizes[currentFontSize]}px`
		return () => document.documentElement.style.removeProperty('font-size') // restore on unmount
	})

	/* undocumented but appropriate for default user interaction */
	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			isOpen = !isOpen
		}
	}
	function goTo(id: string) {
		const audio = new Audio(clickBeep)
		audio.volume = 0.5
		audio.play().catch((err) => console.warn('1 Playback blocked:', err))
		const audio2 = new Audio(scrollToTop)
		audio2.volume = 0.5
		audio2.play().catch((err) => console.warn('2 Playback blocked:', err))

		document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
	}
	$effect(() => {
		if (!content) return
		const el = content
		const pills = [...el.querySelectorAll<HTMLElement>('section[id] > .half-pill')]

		const update = () => {
			const mid = el.getBoundingClientRect().top + el.clientHeight / 2 // 0.5 = dead centre
			const current = pills.filter((p) => p.getBoundingClientRect().top <= mid).at(-1) ?? pills[0]
			activeId = current.closest('section')!.id
		}

		update()
		el.addEventListener('scroll', update, { passive: true })
		window.addEventListener('resize', update)
		return () => {
			el.removeEventListener('scroll', update)
			window.removeEventListener('resize', update)
		}
	})
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- Clicking the hamburger icon triggers the sliding aside element in and out -->

<!-- Information panel: LCARS frame -->
<aside id="info-panel" class="info-panel" class:open={isOpen} aria-label="Settings" inert={!isOpen}>
	<!-- Top section: elbow column + header + bar row -->
	<div class="top">
		<div class="top-column">
			<span>
				<span class="full">Curved-Spacetime Simulation</span><span class="short">Spacetime</span>
			</span>
			<!-- <span>Curved-Spacetime Simulation</span> -->
		</div>

		<div class="top-main">
			<header class="top-header">
				<button class="pill close" onclick={() => (isOpen = !isOpen)} aria-label="Close settings">
					Close
				</button>

				<h2 class="banner">
					<img class="delta" src={Delta} alt="" />
					Information
				</h2>
			</header>

			<div class="bars">
				<div class="bar b1"></div>
				<div class="bar b2"></div>
				<div class="bar b3"></div>
				<div class="bar b4"></div>
				<div class="bar b5"></div>
			</div>
		</div>
	</div>

	<!-- Bottom section: colored rail + bar row + controls -->
	<div class="bottom">
		<div class="rail left-frame">
			{#each labels as label, i}
				{@const n = i + 1}
				<button
					class={['seg', `section-${n}`, { active: activeId === `section-${n}` }]}
					onclick={() => goTo(`section-${n}`)}
				>
					{String(n).padStart(2, '0')}<span class="hop">-{label}</span>
				</button>
			{/each}
		</div>

		<div class="bottom-main">
			<div class="bars" aria-hidden="true">
				<div class="bar b6"></div>
				<div class="bar b7"></div>
				<div class="bar b8"></div>
				<div class="bar b9"></div>
				<div class="bar b10"></div>
			</div>

			<!-- Main content sections -->
			<div class="info-content" bind:this={content}>
				<section id="section-1">
					<h3 class="half-pill section-1">01 - Active Interactions</h3>
					<ul>
						<li>⚙ Drag a body to move it or throw it</li>
						<li class="for-mouse">⚙ Scroll on a body to change its mass</li>
						<li class="for-touch">⚙ Pinch on a body to change its mass</li>
						<li class="for-mouse">⚙ Double-click to add a planet or remove a body</li>
						<li class="for-touch">⚙ Double-tap to add a planet or remove a body</li>
						<li class="for-mouse">⚙ Hold or Shift double-click to add a black hole</li>
						<li class="for-touch">⚙ Hold to add a black hole</li>
						<li>⚙ Drag in space to orbit</li>
						<li class="for-mouse">⚙ Scroll to zoom in or out</li>
						<li class="for-touch">⚙ Pinch to zoom in or out</li>
						<li class="for-mouse">⚙ ESC to close or open information panel</li>
						<li>⚙ Change font size:</li>
					</ul>
					<div class="choices" role="radiogroup" aria-label="Font size">
						{#each Object.keys(fontSizes) as size}
							<label class="pill choice" class:on={currentFontSize === size}>
								<input
									class="visually-hidden"
									type="radio"
									name="font-size"
									value={size}
									bind:group={currentFontSize}
								/>
								<span>{size}</span>
							</label>
						{/each}
					</div>
				</section>

				<hr />
				<h3 class="tldr">TL;DR</h3>
				<p class="lede">
					A visual, animated &amp; interactive sketch of gravity, inspired by Einstein&apos;s theory
					of general relativity.
				</p>

				<p class="lede">
					<b>
						Attribution: Original idea and code created by <a
							href="https://github.com/Guillhermm/web-ai-experiments"
						>
							Guilherme Almeida Zeni
						</a>
					</b>
				</p>
				<hr />

				<section id="section-2">
					<h3 class="half-pill section-2">02 - Physics of the curved-spacetime simulation</h3>

					<p class="lede">
						This simulation is a physically motivated visualization, rather than a single consistent
						physical model. The orbital motion is Newtonian, the black-hole imaging borrows formulas
						from general relativity (GR), and the ripples are a heuristic because they are fun to
						look at. Lengths, times and masses are in the simulation’s own units, not SI. Each
						equation is followed by a list that defines the symbols used.
					</p>

					<h2>Conventions</h2>
					<dl>
						<dt>
							<math>
								<mi>G</mi><mo>=</mo>
							</math>
						</dt>
						<dd>Gravitational constant in simulation units: 520 (units³ per mass per s²).</dd>
						<dt>
							<math>
								<mi>m</mi><mo>=</mo>
							</math>
						</dt>
						<dd>Mass of a body, from 0.2 to 10 in code mass units.</dd>
						<dt>world unit<math><mo>=</mo></math></dt>
						<dd>Length unit of the scene. Time is in seconds of wall-clock time.</dd>
					</dl>
				</section>
				<hr />

				<section id="section-3">
					<h3 class="half-pill section-3">03. Orbital dynamics: softened Newtonian gravity</h3>
					<p>
						Bodies are point masses in the XZ plane. Each body is pulled by every other body through
						a softened (<a href="https://en.wikipedia.org/wiki/Plummer_model">Plummer</a>)
						potential, which stops the force diverging at close approach and stands in for the
						body’s finite size.
					</p>
					<div class="eq"><Tex display tex={eq.potential} /></div>

					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<mi>Φ</mi><mo>=</mo>
							</math>
						</dt>
						<dd>gravitational potential of one source body.</dd>
						<dt>
							<math>
								<mi>r</mi><mo>=</mo>
							</math>
						</dt>
						<dd>distance from the source body to the point being evaluated.</dd>
						<dt>
							<math>
								<mi>m</mi><mo>=</mo>
							</math>
						</dt>
						<dd>mass of the source body.</dd>
						<dt>
							<math>
								<mi>ε</mi><mo>=</mo>
							</math>
						</dt>
						<dd>
							softening length of the source body: 2.4 for a star, 1.6 for a planet, 1.25 for a
							black hole (world units).
						</dd>
					</dl>
					<p>The acceleration it produces on the pulled body or particle is</p>
					<div class="eq"><Tex display tex={eq.accel} /></div>
					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<mover>
									<mi>a</mi>
									<mo stretchy="false">→</mo>
								</mover>
								<mo>=</mo>
							</math>
						</dt>
						<dd>acceleration of the pulled body or particle.</dd>
						<dt>
							<math>
								<mover>
									<mi>d</mi>
									<mo stretchy="false">→</mo>
								</mover>
								<mo>=</mo>
							</math>
						</dt>
						<dd>
							displacement vector from the pulled point to the source body; its length is <math>
								<mrow>
									<mo>|</mo>
									<mover>
										<mi>d</mi>
										<mo stretchy="false">→</mo>
									</mover>
									<mo>|</mo>
								</mrow>
							</math>.
						</dd>
						<dt>
							<math>
								<mi>G</mi>
								<mo>,</mo>
								<mi>m</mi>
								<mo>,</mo>
								<mi>ε</mi>
							</math>
						</dt>
						<dd>are as above.</dd>
					</dl>
					<p>
						The dust grains and the two moons are massless test particles. They feel the bodies but
						exert no force back, so this is a restricted N-body problem. The starting binary is a
						circular orbit around the shared centre of mass, with circular speed
					</p>
					<div class="eq"><Tex display tex={eq.circular} /></div>
					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<msub>
									<mi>v</mi>
									<mi>c</mi>
								</msub><mo>=</mo>
							</math>
						</dt>
						<dd>
							circular orbital speed at radius <math>
								<mi>r</mi>
							</math>, in units per second. It comes from setting centripetal acceleration equal to
							gravity.
						</dd>
						<dt>
							<math>
								<mi>M</mi><mo>=</mo>
							</math>
						</dt>
						<dd>mass of the host body, or the total mass of the pair for the starting binary.</dd>
						<dt>
							<math>
								<mi>r</mi>
								<mo>,</mo>
								<mi>G</mi>
								<mo>,</mo>
								<mi>ε</mi>
							</math>
						</dt>
						<dd>are as above.</dd>
					</dl>
					<p>
						For the starting binary this gives about 8.9 units/s, an orbital period of roughly 7 s.
						Dust and moons are seeded at <math>
							<msub>
								<mi>v</mi>
								<mi>c</mi>
							</msub>
						</math> with a ±3% spread, which gives them slightly eccentric orbits. The motion is integrated
						with semi-implicit (symplectic) Euler, three substeps per frame:
					</p>
					<div class="eq"><Tex display tex={eq.euler} /></div>
					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<mover>
									<mi>x</mi>
									<mo stretchy="false">→</mo>
								</mover>
								<mo>=</mo>
							</math>
						</dt>
						<dd>position in the XZ plane.</dd>
						<dt>
							<math>
								<mover>
									<mi>v</mi>
									<mo stretchy="false">→</mo>
								</mover>
								<mo>=</mo>
							</math>
						</dt>
						<dd>velocity.</dd>
						<dt>
							<math>
								<mi>h</mi><mo>=</mo>
							</math>
						</dt>
						<dd>
							integration substep, one third of the frame time, at most 1/90 s. (This <math>
								<mi>h</mi>
							</math> is not the ripple height used in section 6 about the ripples.)
						</dd>
					</dl>
					<p>
						The scheme is only first-order accurate, but symplectic schemes keep energy error
						bounded instead of letting it drift. Total energy and momentum are still not exactly
						conserved. Unlike pairs, such as a star and a planet, use different softening lengths,
						so the two pairwise forces are not exactly equal and opposite. Mass changes when you
						scroll, the walls reflect bodies with restitution 0.6, and mergers are inelastic.
					</p>
				</section>
				<hr />
				<section id="section-4">
					<h3 class="half-pill section-4">04. What the sheet represents</h3>
					<p>The drawn height of the sheet is proportional to the gravitational potential:</p>
					<div class="eq"><Tex display tex={eq.sheet} /></div>
					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<msub>
									<mi>z</mi>
									<mi>s</mi>
								</msub><mo>=</mo>
							</math>
						</dt>
						<dd>
							drawn height of the sheet (vertical coordinate), per body, summed over all bodies.
						</dd>
						<dt>
							<math>
								<mi>S</mi><mo>=</mo>
							</math>
						</dt>
						<dd>
							vertical scale of the drawing, <code>WELL_SCALE</code> in the code: depth factor 6.5 × star
							softening 2.4 = 15.6.
						</dd>
						<dt>
							<math>
								<mi>m</mi>
								<mo>,</mo>
								<mi>r</mi>
								<mo>,</mo>
								<mi>ε</mi>
							</math>
						</dt>
						<dd>are as above.</dd>
					</dl>
					<p>
						The slope of the sheet is therefore proportional to the force, and the dust and bodies
						are pulled by exactly the slope you see. In the weak-field limit of GR, the time–time
						metric component is
					</p>
					<div class="eq"><Tex display tex={eq.metric} /></div>
					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<msub>
									<mi>g</mi>
									<mrow>
										<mn>0</mn>
										<mn>0</mn>
									</mrow>
								</msub>
								<mo>=</mo>
							</math>
						</dt>
						<dd>time&dash;time component of the spacetime metric.</dd>
						<dt>
							<math>
								<mi>Φ</mi><mo>=</mo>
							</math>
						</dt>
						<dd>Newtonian gravitational potential, as above.</dd>
						<dt>
							<math>
								<mi>c</mi><mo>=</mo>
							</math>
						</dt>
						<dd>speed of light.</dd>
					</dl>
					<p>
						So the surface is a picture of gravitational time dilation. It is not the spatial
						curvature shown in the classic embedding diagram (<a
							href="https://en.wikipedia.org/wiki/Schwarzschild_metric#Flamm's_paraboloid"
						>
							Flamm&apos;s paraboloid
						</a>
						for a <a href="https://en.wikipedia.org/wiki/Schwarzschild_radius"> Schwarzschild </a> black
						hole).
					</p>
				</section>
				<hr />
				<section id="section-5">
					<h3 class="half-pill section-5">05. Merger Events</h3>
					<p>
						When two bodies overlap they merge in a perfectly inelastic collision. Momentum is
						conserved and kinetic energy is lost:
					</p>
					<div class="eq"><Tex display tex={eq.mergeV} /></div>
					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<msub>
									<mi>m</mi>
									<mn>1</mn>
								</msub>
								<mo>,</mo>
								<msub>
									<mi>m</mi>
									<mn>2</mn>
								</msub>
								<mo>=</mo>
							</math>
						</dt>
						<dd>masses of the two merging bodies.</dd>
						<dt>
							<math>
								<msub>
									<mover>
										<mi>v</mi>
										<mo stretchy="false">→</mo>
									</mover>
									<mn>1</mn>
								</msub>
								<mo>,</mo>
								<msub>
									<mover>
										<mi>v</mi>
										<mo stretchy="false">→</mo>
									</mover>
									<mn>2</mn>
								</msub>
								<mo>=</mo>
							</math>
						</dt>
						<dd>their velocities before the merger.</dd>
						<dt>
							<math>
								<msub>
									<mover>
										<mi>v</mi>
										<mo stretchy="false">→</mo>
									</mover>
									<mi>f</mi>
								</msub>
								<mo>=</mo>
							</math>
						</dt>
						<dd>
							velocity of the merged body. Its position is the mass-weighted average in the same
							way.
						</dd>
					</dl>
					<p>A black-hole pair also loses 5% of its mass:</p>
					<div class="eq"><Tex display tex={eq.mergeM} /></div>
					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<msub>
									<mi>M</mi>
									<mi>f</mi>
								</msub>
								<mo>=</mo>
							</math>
						</dt>
						<dd>mass of the merged black hole.</dd>
						<dt>
							<math>
								<msub>
									<mi>m</mi>
									<mn>1</mn>
								</msub>
								<mo>,</mo>
								<msub>
									<mi>m</mi>
									<mn>2</mn>
								</msub>
							</math>
						</dt>
						<dd>are as above.</dd>
					</dl>
					<p>
						This matches observation: <a
							href="https://en.wikipedia.org/wiki/First_observation_of_gravitational_waves"
						>
							GW150914
						</a>
						radiated about 3 M<sub>☉</sub> out of roughly 65 M<sub> ☉ </sub>, around 4.6%.
					</p>
				</section>
				<hr />
				<section id="section-6">
					<h3 class="half-pill section-6">06 - Ripples: a damped wave equation</h3>
					<p>The ripples solve a 2-D damped wave equation on a 192×192 grid:</p>
					<div class="eq"><Tex display tex={eq.wave} /></div>
					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<mi>h</mi>
								<mo>(</mo>
								<mi>x</mi>
								<mo>,</mo>
								<mi>z</mi>
								<mo>,</mo>
								<mi>t</mi>
								<mo>)</mo>
								<mo>=</mo>
							</math>
						</dt>
						<dd>
							ripple height field on the grid, at position <math>
								<mo>(</mo>
								<mi>x</mi>
								<mo>,</mo>
								<mi>z</mi>
								<mo>)</mo>
							</math>
							and time
							<math>
								<mi>t</mi>
							</math>.
						</dd>
						<dt>
							<math>
								<msub>
									<mi>c</mi>
									<mi>w</mi>
								</msub>
								<mo>=</mo>
							</math>
						</dt>
						<dd>
							wave speed on the grid, about 28 units/s, roughly three times the orbital speed.
						</dd>
						<dt>
							<math>
								<msup>
									<mo>∇</mo>
									<mn>2</mn>
								</msup>
								<mo>=</mo>
							</math>
						</dt>
						<dd>
							2-D Laplacian, the sum of second derivatives in x and z (a 5-point stencil in the
							code).
						</dd>
						<dt>
							<math>
								<mi>γ</mi>
								<mo>=</mo>
							</math>
						</dt>
						<dd>
							damping rate. The code multiplies velocity by 0.993 per step, so <math>
								<mrow>
									<mi>γ</mi>
									<mo>≈</mo>
									<mo>(</mo>
									<mn>1</mn>
									<mo>−</mo>
									<mn>0.993</mn>
									<mo>)</mo>
									<mo>×</mo>
									<mn>240</mn>
									<mo>≈</mo>
									<mn>1.7</mn>
								</mrow>
							</math>
							s<sup>−1</sup>, so ripples fade over roughly a second.
						</dd>
					</dl>
					<p>
						The scheme is leapfrog on a fixed 240 Hz clock, independent of frame rate. The explicit
						2-D scheme is stable only if
					</p>
					<div class="eq"><Tex display tex={eq.cfl} /></div>
					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<mi>Δ</mi>
								<mi>t</mi>
								<mo>=</mo>
							</math>
						</dt>
						<dd>wave time step, 1/240 s.</dd>
						<dt>
							<math>
								<mi>Δ</mi>
								<mi>x</mi>
								<mo>=</mo>
							</math>
						</dt>
						<dd>grid spacing, 48 / 192 = 0.25 units.</dd>
						<dt>
							<math>
								<msub>
									<mi>c</mi>
									<mi>w</mi>
								</msub>
								<mo>=</mo>
							</math>
						</dt>
						<dd>
							wave speed, as above. The code sets the left-hand side to 0.22 (<code>WAVE_C2</code>),
							so it is stable and
							<math>
								<mrow>
									<msub>
										<mi>c</mi>
										<mi>w</mi>
									</msub>
									<mo>=</mo>
									<msqrt>
										<mn>0.22</mn>
									</msqrt>
									<mo>×</mo>
									<mn>0.25</mn>
									<mo>×</mo>
									<mn>240</mn>
									<mo>≈</mo>
									<mn>28</mn>
								</mrow>
							</math> units/s.
						</dd>
					</dl>
					<p>
						The edges are pinned to zero, which reflects waves back with inverted sign. Acceleration
						(proportional to <math>
							<mrow>
								<mi>m</mi>
								<mo>|</mo>
								<mover>
									<mi>a</mi>
									<mo stretchy="false">→</mo>
								</mover>
								<mo>|</mo>
								<mo>=</mo>
							</mrow>
						</math>), drags, mergers and bodies swallowing moons all add Gaussian impulses to the
						velocity field. This is a heuristic. Real gravitational waves come from the time-varying
						mass quadrupole:
					</p>
					<div class="eq"><Tex display tex={eq.quadrupole} /></div>
					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<mi>P</mi>
								<mo>=</mo>
							</math>
						</dt>
						<dd>power radiated as gravitational waves.</dd>
						<dt>
							<math>
								<mi>Q</mi>
								<mo>=</mo>
							</math>
						</dt>
						<dd>mass quadrupole moment of the source.</dd>
						<dt>
							<math>
								<mo>⟨</mo>
								<mo>⋯</mo>
								<mo>⟩</mo>
								<mo>=</mo>
							</math>
						</dt>
						<dd>average over an orbital period.</dd>
						<dt>
							<math>
								<mi>G</mi>
								<mo>,</mo>
								<mi>c</mi>
							</math>
						</dt>
						<dd>are as above.</dd>
					</dl>
					<p>
						The surface carries the ripples and the dust rides on it, but ripples do not feed back
						into the orbital dynamics.
					</p>
				</section>
				<hr />
				<section id="section-7">
					<h3 class="half-pill section-7">07 - Black-hole optics</h3>
					<p>
						These parts of this simulation are closest to real GR, using the non-rotating
						Schwarzschild solution with the drawn radius <math>
							<mi>R</mi>
						</math> as the horizon radius:
					</p>
					<div class="eq"><Tex display tex={eq.schwarzschild} /></div>
					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<msub>
									<mi>r</mi>
									<mi>s</mi>
								</msub>
								<mo>=</mo>
							</math>
						</dt>
						<dd>
							Schwarzschild (horizon) radius. In the simulation, the drawn radius <math>
								<mrow>
									<mi>R</mi>
									<mo>=</mo>
									<mn>0.3</mn>
									<mo>+</mo>
									<mn>0.22</mn>
									<msqrt>
										<mi>m</mi>
									</msqrt>
								</mrow>
							</math>.
						</dd>
						<dt>
							<math>
								<mi>M</mi>
								<mo>=</mo>
							</math>
						</dt>
						<dd>mass of the black hole.</dd>
						<dt>
							<math>
								<mi>G</mi>
								<mo>,</mo>
								<mi>c</mi>
							</math>
						</dt>
						<dd>are as above.</dd>
					</dl>
					<p>
						The shadow is the region where light cannot escape to the observer. Its radius is the
						critical impact parameter:
					</p>
					<div class="eq"><Tex display tex={eq.shadow} /></div>
					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<msub>
									<mi>b</mi>
									<mi>c</mi>
								</msub>
								<mo>=</mo>
							</math>
						</dt>
						<dd>
							critical impact parameter, the apparent radius of the shadow. Inside it the frame is
							black.
						</dd>
						<dt>
							<math>
								<mi>G</mi>
								<mo>,</mo>
								<mi>M</mi>
								<mo>,</mo>
								<mi>c</mi>
								<mo>,</mo>
								<msub>
									<mi>r</mi>
									<mi>s</mi>
								</msub>
							</math>
						</dt>
						<dd>are as above.</dd>
					</dl>
					<p>
						Lensing uses the point-lens equation. A pixel at distance <math>
							<msub>
								<mi>r</mi>
								<mi>img</mi>
							</msub>
						</math> from the black hole’s centre shows the sky at
					</p>
					<div class="eq"><Tex display tex={eq.lens} /></div>
					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<msub>
									<mi>r</mi>
									<mi>img</mi>
								</msub>
								<mo>=</mo>
							</math>
						</dt>
						<dd>distance of a screen pixel from the black hole’s centre, in pixels.</dd>
						<dt>
							<math>
								<msub>
									<mi>r</mi>
									<mi>src</mi>
								</msub>
								<mo>=</mo>
							</math>
						</dt>
						<dd>distance of the background point that pixel actually shows.</dd>
						<dt>
							<math>
								<mi>E</mi>
								<mo>=</mo>
							</math>
						</dt>
						<dd>
							Einstein radius of the lens, tuned so the lensed image of a body of radius <math>
								<mi>R</mi>
							</math>
							ends at 2.6
							<math>
								<mi>R</mi>
							</math>.
						</dd>
						<dt>
							<math>
								<mi>R</mi>
								<mo>=</mo>
							</math>
						</dt>
						<dd>drawn horizon radius, as above.</dd>
					</dl>
					<p>
						A real strong-field black hole bends light more than this approximation, so it is a
						stylised version. The accretion disk ends at the innermost stable circular orbit, <math>
							<mrow>
								<mn>6</mn>
								<mi>G</mi>
								<mi>M</mi>
								<mo>/</mo>
								<msup>
									<mi>c</mi>
									<mn>2</mn>
								</msup>
								<mo>=</mo>
								<mn>3</mn>
								<msub>
									<mi>r</mi>
									<mi>s</mi>
								</msub>
							</mrow>
						</math>, and rotates with
						<math>
							<mrow>
								<mi>Ω</mi>
								<mo>∝</mo>
								<msup>
									<mi>r</mi>
									<mrow>
										<mo>−</mo>
										<mn>3</mn>
										<mo>/</mo>
										<mn>2</mn>
									</mrow>
								</msup>
							</mrow>
						</math>
						(Kepler&apos;s third law), where
						<math>
							<mi>Ω</mi>
						</math>
						is the orbital angular velocity and
						<math>
							<mi>r</mi>
						</math> the orbital radius. Its brightness follows a frequency-shift factor:
					</p>
					<div class="eq"><Tex display tex={eq.shift} /></div>
					<p class="where">where</p>
					<dl>
						<dt>
							<math>
								<mi>g</mi>
								<mo>=</mo>
							</math>
						</dt>
						<dd>
							frequency shift factor. The numerator is the gravitational redshift of a circular
							orbit and the denominator is the Doppler shift.
						</dd>
						<dt>
							<math>
								<mi>q</mi>
								<mo>=</mo>
							</math>
						</dt>
						<dd>orbital radius in horizon radii.</dd>
						<dt>
							<math>
								<mi>β</mi>
								<mo>=</mo>
							</math>
						</dt>
						<dd>
							local orbital speed as a fraction of <math>
								<mi>c</mi>
							</math>.
						</dd>
						<dt>
							<math>
								<mi>φ</mi>
								<mo>=</mo>
							</math>
						</dt>
						<dd>
							angle between the disk gas&apos;s velocity and the line of sight to the observer.
						</dd>
						<dt>
							<math>
								<mi>r</mi>
								<mo>,</mo>
								<msub>
									<mi>r</mi>
									<mi>s</mi>
								</msub>
							</math>
						</dt>
						<dd>are as above.</dd>
					</dl>
					<p>
						Brightness scales as <math>
							<msup>
								<mi>g</mi>
								<mn>3</mn>
							</msup>
						</math>, so the approaching side of the disk glows and the receding side dims.
					</p>
				</section>
				<hr />
				<section id="section-8">
					<h3 class="half-pill section-8">08 - Dénouement: Where we depart from real physics</h3>
					<ul>
						<li>
							<strong>No true horizon:</strong> A
							<a href="https://en.wikipedia.org/wiki/Newtonian_limit">softened Newtonian well</a> has
							no event horizon, and the black hole is a compact attractor with a drawn “horizon”.
						</li>
						<li>
							<strong>Radii are artistic:</strong> The code uses
							<math>
								<mrow>
									<mi>R</mi>
									<mo>∝</mo>
									<msqrt>
										<mi>m</mi>
									</msqrt>
								</mrow>
							</math>
							for all three kinds, where
							<math>
								<mi>R</mi>
							</math>
							is the drawn body radius. A real Schwarzschild radius scales linearly with mass,
							<math>
								<mrow>
									<msub>
										<mi>r</mi>
										<mi>s</mi>
									</msub>
									<mo>∝</mo>
									<mi>m</mi>
								</mrow>
							</math>, and main-sequence stars scale roughly as
							<math>
								<mrow>
									<mi>R</mi>
									<mo>∝</mo>
									<msup>
										<mi>m</mi>
										<mn>0.8</mn>
									</msup>
								</mrow>
							</math>.
						</li>
						<li>
							<strong>No spin:</strong> There are no spinning black holes, frame dragging, relativistic
							precession or gravitational redshift of the stars.
						</li>
						<li>
							<strong>No collisions among dust:</strong> The grains do not interact, so there are no accretion-disk
							viscosity effects.
						</li>
						<li>
							<strong>Photographic effects:</strong> The bloom, tone mapping, vignette, grain and chromatic
							aberration are camera effects, not physics. The nebula and star field are also purely decorative
							because they are cool to look at.
						</li>
					</ul>
				</section>

				<hr />
				<img class="delta delta-footer" width="20" height="30" src={Delta} alt="" />
				<div style="text-align: center;">
					<p>Live Long and Prosper 🖖</p>
				</div>
			</div>
		</div>
	</div>
</aside>

<!-- create a button from three svg lines -->
<!-- svelte-ignore a11y_consider_explicit_label -->
<button
	title="Curved Spacetime information and the physics behind the simulation"
	class={['hamburger', { isOpen }]}
	onclick={() => (isOpen = !isOpen)}
	aria-expanded={isOpen}
	aria-controls="info-panel"
>
	<svg width="32" height="32">
		<line id="top" x1="2" y1="2" x2="30" y2="2" stroke-linecap="round" />
		<line id="middle" x1="2" y1="12" x2="30" y2="12" stroke-linecap="round" />
		<line id="bottom" x1="2" y1="22" x2="30" y2="22" stroke-linecap="round" />
	</svg>
</button>

<!-- ⚙ -->
<style>
	:root {
		/* Hamburger geometry, so the banner can line up with it */
		--hamburger-pad: 14px; /* padding around the icon */
		/* --hamburger-x-inset: 8px; 
		gap between the SVG box edge and the visible edge of the X (scale 0.7) */
	}

	/* ---------- LCARS frame ---------- */
	.info-panel {
		/* color palette  */
		--bluey: #89f;
		--african-violet: #baa4e5;
		--almond: #d29b7f;
		--butterscotch: #ea9c72;
		--dusty-mauve: #9d698a;
		--orange: #eb943a;
		--red: #cf4f4f;
		--section-1-color: var(--red);
		--section-2-color: var(--red);
		--section-3-color: var(--orange);
		--section-4-color: var(--butterscotch);
		--section-5-color: var(--bluey);
		--section-6-color: var(--dusty-mauve);
		--section-7-color: var(--orange);
		--section-8-color: var(--african-violet);

		/* geometry (mirrors --radius-*, --bar-height) */
		--rail: clamp(110px, 17vw, 150px); /* was 110px */
		--radius: 70px;
		/* --rail: 88px;
		--radius: 56px; */
		--bar: 24px;
		--corner: 28px;
		--top-height: 104px;
		--seg-border: 0.2rem solid black;
		--banner-size: clamp(1.6rem, 8vw, 2.6rem);
		--close-lift: calc(var(--banner-size) * 0.22);

		position: fixed;
		top: 0;
		right: 0;
		width: min(860px, 92vw);
		height: 100dvh;
		display: flex;
		flex-direction: column;
		padding: 10px 12px 10px 6px;
		overflow: hidden;

		/* background: black; */
		background-color: rgba(0, 0, 0, 0.85);

		color: var(--african-violet);
		font-family: 'Antonio', 'Arial Narrow', 'Avenir Next Condensed', sans-serif;
		font-size: 1.1rem;
		font-weight: 400;
		line-height: 1.2;
		text-transform: uppercase;
		/* LCARS Dual Up/Down Scroll Indicator (for scrollable panels) */
		cursor:
			url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='32' viewBox='0 0 24 32'%3E%3Cpath fill='%23FF9900' d='M12 2L5 12h14L12 2z'/%3E%3Crect x='6' y='14' width='12' height='4' rx='2' fill='%239999FF'/%3E%3Cpath fill='%23FF9900' d='M12 30l7-10H5l7 10z'/%3E%3C/svg%3E")
				12 16,
			ns-resize;
		z-index: 101;
		transform: translateX(100%);
		transition: transform 800ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.info-panel.open {
		transform: translateX(0);
	}

	/* Shared bar row */
	.bars {
		display: flex;
		height: var(--bar);
	}

	.bar {
		height: var(--bar);
		border-right: 0.3rem solid black;
		transition: filter 150ms ease;
	}

	/* .bar.b5,
	.bar.b10 {
		border-right: 0;
	} */
	.bar:last-child {
		border-right: 0;
	}
	.b1 {
		width: 40%;
		background: var(--bluey);
	}
	.b2 {
		width: 4%;
		background: var(--orange);
	}
	.b3 {
		width: 17%;
		background: var(--african-violet);
	}
	.b4 {
		flex: 1;
		background: var(--african-violet);
	}
	.b5 {
		width: 4%;
		background: var(--red);
	}

	.b6 {
		width: 40%;
		background: var(--red);
	}
	.b7 {
		width: 4%;
		background: var(--butterscotch);
	}
	.b8 {
		width: 17%;
		height: 50%;
		background: var(--red);
	}
	.b9 {
		flex: 1;
		background: var(--african-violet);
	}
	.b10 {
		width: 4%;
		background: var(--butterscotch);
	}

	/* ---------- Top section ---------- */
	.top {
		display: flex;
		flex: none;
		height: var(--top-height);
	}

	.top-column {
		display: flex;
		flex: none;
		align-items: flex-end;
		justify-content: flex-end;
		width: var(--rail);
		padding: 0.5rem;
		background: var(--bluey);
		border-radius: 0 0 0 var(--radius);
		color: black;
		font-size: 0.8rem;
		font-weight: 700;
		text-align: right;
	}

	.top-main {
		position: relative;
		display: flex;
		flex: 1;
		flex-direction: column;
		justify-content: flex-end;
		min-width: 0;
	}

	/* Concave inner corner between the column and the bar row */
	.top-main::before {
		content: '';
		position: absolute;
		left: 0;
		bottom: var(--bar);
		width: var(--corner);
		height: var(--corner);
		background: radial-gradient(
			circle at 100% 0,
			black calc(var(--corner) - 0.5px),
			var(--bluey) var(--corner)
		);
	}

	.top-header {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0 0.25rem 0.4rem calc(var(--corner) + 0.5rem);
	}

	.banner {
		margin: 0;
		/* font-size: clamp(1.6rem, 8vw, 2.6rem); */
		font-size: var(--banner-size); /* was the clamp() literal */

		font-weight: 400;
		line-height: 1;
		text-align: right;
		color: var(--orange);
	}

	/* ---------- Bottom section ---------- */
	.bottom {
		display: flex;
		flex: 1;
		min-height: 0;
		margin-top: 0.4rem;
	}

	.rail {
		display: flex;
		flex: none;
		flex-direction: column;
		width: var(--rail);
		min-height: 0;
		--total: 18;
		/* Lets the rail respond to its own height (see @container below) */
		container-type: size;
		/* Safety net for absurdly short windows: scrolls, but with no visible bar */
		overflow-y: auto;
		scrollbar-width: none;
	}
	.rail::-webkit-scrollbar {
		display: none;
	}

	.seg {
		/* --grow is the button's share of the rail; basis 0 so shares are proportional */
		flex: var(--grow, 2) 1 0;
		min-height: 2rem; /* just enough for one line of text */
		display: flex;
		align-items: flex-end;
		justify-content: flex-end;
		padding: 0.5rem 0.4rem;
		border: 0;
		border-bottom: var(--seg-border);
		background: var(--c);
		text-align: right;
		text-transform: uppercase;
		font: inherit;
		font-weight: 700;
		font-size: max(10px, min(12cqw, calc(var(--h) * 0.5)));
		line-height: 1.05;
		color: black;
		overflow: hidden;
		/* Approximate height of this button: its share of the rail (grow weights sum to 18) */

		--h: calc(100cqh * var(--grow, 2) / var(--total));
		white-space: nowrap;

		transition:
			filter 150ms ease,
			color 200ms ease;

		&.active {
			color: white;
			text-shadow: 0 0 2px rgb(0 0 0 / 0.6);
		}

		&:nth-child(1) {
			--grow: 2;
			border-radius: var(--radius) 0 0 0;
		}
		&:nth-child(2) {
			--grow: 3;
		}
		&:nth-child(3) {
			--grow: 1;
			align-items: center;
		}
		&:nth-child(4) {
			--grow: 4;
		}
		&:nth-child(n + 5) {
			--grow: 2;
		}
		&:last-child {
			border-bottom: 0;
		}
	}

	/* Tighten up when the rail itself is short */
	@container (height < 480px) {
		.seg {
			padding: 0.2rem 0.5rem;
			border-bottom-width: 2px;
		}
	}
	.short {
		display: none;
	}
	@media (width <= 480px) {
		.seg {
			font-size: max(12px, min(30cqw, calc(var(--h) * 0.5)));
		}
		.full {
			display: none;
		}
		.short {
			display: inline;
		}
	}
	.bottom-main {
		position: relative;
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}

	/* Concave inner corner under the bar row */
	.bottom-main::before {
		content: '';
		position: absolute;
		left: 0;
		top: var(--bar);
		width: var(--corner);
		height: var(--corner);
		z-index: 1;
		background: radial-gradient(
			circle at 100% 100%,
			transparent calc(var(--corner) - 0.5px),
			var(--red) var(--corner)
		);
		transition: filter 150ms ease;
	}

	.bottom:has(.seg:first-child:is(:hover, :focus-visible), .b6:hover) .bottom-main::before {
		filter: brightness(115%);
	}

	.bottom:has(.seg:first-child:hover, .b6:hover) :is(.seg:first-child, .b6) {
		filter: brightness(115%);
	}

	/* ---------- Section format: no bullets  ---------- */

	#section-1 ul {
		list-style: none;
		padding: 0;
	}

	/* ---------- Section colors  ---------- */
	.section-1,
	.section-2 {
		--c: var(--red);
	}
	.section-3,
	.section-7 {
		--c: var(--orange);
	}
	.section-4 {
		--c: var(--butterscotch);
	}
	.section-5 {
		--c: var(--bluey);
	}
	.section-6 {
		--c: var(--dusty-mauve);
	}
	.section-8 {
		--c: var(--african-violet);
	}

	/* ---------- Controls ---------- */
	.info-content {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		/* padding: 2rem 0.75rem 1.25rem 1.25rem; */
		padding: 2rem 0.75rem 70dvh 1.25rem;
		scrollbar-color: var(--african-violet) black; /* thumb, track */
		scrollbar-width: thin; /* optional: auto | thin | none */
		/* padding-bottom: 60%; */
	}

	.info-content h3 {
		margin: 0 0 0.75rem;
		font-size: 1.5rem;
		font-weight: 400;
		line-height: 1.1;
		color: black;
	}
	.info-content h3.half-pill {
		font-size: clamp(0.8rem, 3.4vw, 1.5rem);
		letter-spacing: -0.01em;
		line-height: 1.1;
		min-height: 2.5rem;
		align-items: center;
		padding: 0.35rem 1rem;

		/* padding: 0 0.9rem 0.4rem; */
		/* clamp(0.85rem, 3.6vw, 1.5rem); */
	}

	.info-content h3.tldr {
		color: var(--african-violet);
	}
	.info-content hr {
		height: 6px;
		margin: 1.25rem 0;
		border: 0;
		border-radius: 3px;
		background: var(--african-violet);
	}
	.info-content section {
		scroll-margin-top: 1.5rem;
	}

	/* Pill buttons */
	.pill,
	.half-pill {
		/* --c: var(--dusty-mauve); */

		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 0.75rem;
		min-height: 3rem;
		padding: 0 1.25rem 0.5rem;
		border: 0;
		border-radius: 100vmax;
		background: var(--c);
		color: black;
		font-weight: 700;
		text-transform: uppercase;
		user-select: none;
	}
	button,
	.pill {
		cursor: pointer;
		/* text-transform: uppercase; */
	}
	.pill:hover {
		filter: brightness(115%);
	}
	.pill:active {
		filter: brightness(85%);
	}

	.pill:has(input:focus-visible),
	.pill:focus-visible {
		outline: 3px solid white;
		outline-offset: 3px;
	}
	.half-pill {
		/* top-left | top-right | bottom-right | bottom-left */
		border-radius: 100vmax 0 0 100vmax;
	}

	/* -------- Left-frame buttons for the section navigation -------- */
	/* ------- We start with the lower frame where the content is displayed -------- */

	button:hover {
		filter: brightness(115%);
	}

	.choices {
		display: flex;
		gap: 0.5rem;
	}

	.choice {
		--c: var(--african-violet); /* inactive color */
		flex: 1;
		justify-content: flex-end;
		padding-inline: 0.9rem;
	}

	.choice.on {
		--c: var(--bluey);
	}

	.close {
		--c: var(--red);
		min-height: 2.25rem;
		padding: 0 1.1rem 0.3rem;
		font-size: 1rem;
		transform: translateY(calc(var(--close-lift) * -1));
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	/* -------- Star Trek insignia style -------- */

	.delta {
		vertical-align: middle;
		display: inline-block;
		height: 40px; /* was 30. Larger gives the tips more pixels to work with */
		width: auto; /* follows the 61:100 ratio, so nothing is letterboxed */
	}

	.delta-footer {
		display: block;
		margin: 1rem auto 0;
		width: auto; /* was 5% */
		/* height: 60px; */
		height: 3.75rem;
	}

	/* -------- Mathematical styles -------- */

	.lede {
		color: var(--african-violet);
	}
	:global(math) {
		text-transform: none;
	}
	code {
		font:
			0.9em/1.4 ui-monospace,
			'SF Mono',
			Menlo,
			Consolas,
			monospace;
		color: var(--bluey);
		background: rgb(255 255 255 / 0.07);
		border: 1px solid rgb(186 164 229 / 0.4);
		border-radius: 4px;
		padding: 0.05em 0.4em;
		text-transform: none;
		white-space: nowrap;
	}

	:global(math) {
		font-family: 'Latin Modern Math', 'STIX Two Math', 'Cambria Math', 'Noto Sans Math', math;
	}

	.eq {
		margin: 1rem 0 0.4rem;
		padding: 0.5rem 1rem;
		border-left: 3px solid var(--african-violet);
		overflow-x: auto;
	}

	.eq :global(math) {
		font-size: 1.2em;
	}

	.where {
		margin: 0 0 1.2rem;
	}

	dl {
		margin: 0.2rem 0 1.2rem;
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.3rem 1rem;
		align-items: baseline;
	}

	dt {
		text-align: right;
	}
	dt :global(math),
	dd :global(math),
	p :global(math) {
		font-size: 1em; /* inline symbols; raise to 1.1em if they look small */
	}
	dd {
		margin: 0;
		/* text-transform: none; */
	}

	/* -------- Hamburger Interactive Menu Icon -------- */

	.hamburger {
		position: fixed;
		top: 0;
		right: 0; /* 10%;*/
		display: inline-block;
		cursor: pointer;
		padding: var(--hamburger-pad); /* was 1em */
		/* outline-style: none; */
		color: var(--accent);
	}
	.hamburger:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: -4px;
	}

	/* svg line:hover { */
	.hamburger:hover {
		color: var(--bluey);
	}
	/* svg {
		min-height: 32px;
		transition: transform 0.3s ease-in-out;
	}

	svg line {
		stroke: currentColor;
		stroke-width: 3;
		stroke-linecap: 'round';
		transition: transform 0.3s ease-in-out;
	} */

	button.hamburger {
		z-index: 110;
		border: none;
		background-color: transparent;
		cursor: pointer;
	}

	.hamburger svg {
		min-height: 32px;
		transition: transform 0.3s ease-in-out;
	}

	.hamburger line {
		stroke: currentColor;
		stroke-width: 3;
		stroke-linecap: round;
		transform-box: fill-box;
		transform-origin: center;
		transition:
			transform 0.3s ease-in-out,
			opacity 0.3s ease-in-out;
	}
	.hamburger.isOpen svg {
		transform: scale(0.7);
	}
	.hamburger.isOpen #top {
		transform: translateY(10px) rotate(45deg);
	}
	.hamburger.isOpen #middle {
		opacity: 0;
	}
	.hamburger.isOpen #bottom {
		transform: translateY(-10px) rotate(-45deg);
	}
	/* ---------- end of hamburger styles ----------- */

	/* ---------- Normal screens ---------- */

	.for-touch {
		display: none;
	}

	/* ---------- Touch screens ---------- */

	@media (pointer: coarse) {
		.for-mouse {
			display: none;
		}

		.for-touch {
			display: inline;
		}
	}
	/* ---------- Small screens ---------- */

	@media (width <= 480px) {
		.info-panel {
			--rail: 56px;
			--radius: 36px;
			--bar: 16px;
			--corner: 22px;
			--seg-border: 2px solid black;
		}

		.hop,
		.banner .delta,
		.close,
		.top-column span {
			display: none;
		}
		.info-content h3.half-pill {
			font-size: 1.1rem;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.info-panel {
			transition: none;
		}
	}
</style>
