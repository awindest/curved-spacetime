// equations.ts (or in the component's <script>)
export const eq = {
	potential: String.raw`\Phi(r) = -\frac{G m}{\sqrt{r^2+\epsilon^2}}`,
	accel: String.raw`\vec a = \frac{G m\,\vec d}{\left(|\vec d|^2+\epsilon^2\right)^{3/2}}`,
	circular: String.raw`v_c = \sqrt{\frac{G M r^2}{\left(r^2+\epsilon^2\right)^{3/2}}}`,
	euler: String.raw`\vec v \leftarrow \vec v + \vec a\,h, \qquad \vec x \leftarrow \vec x + \vec v\,h`,
	sheet: String.raw`z_s = -\frac{S m}{\sqrt{r^2+\epsilon^2}}`,
	metric: String.raw`g_{00} \approx -\left(1+\frac{2\Phi}{c^2}\right)`,
	mergeV: String.raw`\vec v_f = \frac{m_1\vec v_1 + m_2\vec v_2}{m_1+m_2}`,
	mergeM: String.raw`M_f = 0.95\,(m_1+m_2)`,
	wave: String.raw`\frac{\partial^2 h}{\partial t^2} = c_w^2\,\nabla^2 h - \gamma\,\frac{\partial h}{\partial t}`,
	cfl: String.raw`\frac{c_w^2\,\Delta t^2}{\Delta x^2} \le \frac{1}{2}`,
	quadrupole: String.raw`P \propto \frac{G}{5c^5}\left\langle \left(\frac{d^3 Q}{dt^3}\right)^2 \right\rangle`,
	schwarzschild: String.raw`r_s = \frac{2GM}{c^2}`,
	shadow: String.raw`b_c = 3\sqrt{3}\,\frac{GM}{c^2} = \frac{3\sqrt{3}}{2}\,r_s \approx 2.6\,r_s`,
	lens: String.raw`r_{\text{src}} = r_{\text{img}} - \frac{E^2}{r_{\text{img}}}, \qquad E = 2.04\,R`,
	shift: String.raw`g = \frac{\sqrt{1-\frac{1.5}{q}}}{1-\beta\cos\varphi}, \qquad q = \frac{r}{r_s}, \qquad \beta = \sqrt{\frac{0.5}{q-1}}`
}
