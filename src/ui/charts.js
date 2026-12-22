// Small line charts with a crosshair, keyboard reading and a table behind each one.
import { money } from '../engine/util.js';
export const SERIES = { player: '#1d6fb8', hutch: '#c2410c', verrell: '#8a4f9e', okonjo: '#0f7f63' };
const nice = (lo, hi) => { const span = hi - lo || 1, raw = span / 3, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= raw); const a = Math.floor(lo / step) * step, out = []; for (let v = a; v <= hi + step * 0.999; v += step) out.push(v); return out; };
const W = 420, H = 170, L = 52, R = 76, T = 12, B = 24;
export function lineChart(id, title, days, series, fmt) {
  const all = series.flatMap(s => s.values), ticks = nice(Math.min(0, ...all), Math.max(...all, 1)), lo = ticks[0], hi = ticks.at(-1), n = days.length;
  const x = i => L + (n < 2 ? (W - L - R) / 2 : i / (n - 1) * (W - L - R)), y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ends = series.map(s => ({ s, y: y(s.values.at(-1)) })).sort((a, b) => a.y - b.y); ends.forEach((e, i) => { if (i && e.y - ends[i - 1].y < 13) e.y = ends[i - 1].y + 13; });
  const every = Math.max(1, Math.ceil(n / 6));
  const svg = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${title}, day ${days[0]} to ${days.at(-1)}. Latest: ${series.map(s => `${s.name} ${fmt(s.values.at(-1))}`).join(', ')}. A table follows." data-chart="${id}">
${ticks.map(t => `<path d="M${L} ${y(t).toFixed(1)}H${W - R}" class="${t === 0 ? 'axis' : 'grid'}"/><text x="${L - 7}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${fmt(t, true)}</text>`).join('')}
${days.map((d, i) => (i % every === 0 ? `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${d}</text>` : '')).join('')}
${series.map(s => `<path d="${s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/><circle cx="${x(n - 1).toFixed(1)}" cy="${y(s.values.at(-1)).toFixed(1)}" r="4" fill="${s.color}" class="dot"/>`).join('')}
${ends.map(e => `<text x="${W - R + 9}" y="${(e.y + 4).toFixed(1)}" class="end">${series.length > 1 ? e.s.short : fmt(e.s.values.at(-1))}</text>`).join('')}
<path class="cross" d="M0 ${T}V${H - B}" hidden/></svg>`;
  const legend = series.length > 1 ? `<ul class="legend">${series.map(s => `<li><i style="background:${s.color}"></i>${s.name}</li>`).join('')}</ul>` : '';
  const table = `<details class="chart-table"><summary>Show as a table</summary><div class="scroll-x"><table><thead><tr><th scope="col">Day</th>${series.map(s => `<th scope="col">${s.name}</th>`).join('')}</tr></thead><tbody>${days.map((d, i) => `<tr><th scope="row">${d}</th>${series.map(s => `<td>${fmt(s.values[i])}</td>`).join('')}</tr>`).reverse().join('')}</tbody></table></div></details>`;
  return { html: `<figure class="chart-box"><figcaption>${title}</figcaption>${legend}<div class="plot">${svg}<output class="tip" hidden></output></div>${table}</figure>`, data: { days, series, fmt, n } };
}
export function wireCharts(root, data) {
  for (const svg of root.querySelectorAll('[data-chart]')) {
    const d = data[svg.dataset.chart]; if (!d) continue; const tip = svg.parentElement.querySelector('.tip'), cross = svg.querySelector('.cross');
    const show = e => { const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * W, i = Math.max(0, Math.min(d.n - 1, Math.round((px - L) / (W - L - R) * (d.n - 1)))), x = d.n < 2 ? L + (W - L - R) / 2 : L + i / (d.n - 1) * (W - L - R);
      cross.removeAttribute('hidden'); cross.setAttribute('transform', `translate(${x} 0)`); tip.hidden = false; tip.innerHTML = `<b>Day ${d.days[i]}</b>${d.series.map(s => `<span><i style="background:${s.color}"></i>${s.short ?? s.name} ${d.fmt(s.values[i])}</span>`).join('')}`; tip.style.left = `${Math.min(68, x / W * 100)}%`; };
    svg.addEventListener('pointermove', show); svg.addEventListener('pointerdown', show); svg.addEventListener('pointerleave', () => { cross.setAttribute('hidden', ''); tip.hidden = true; });
  }
}
export const dollars = (v, short) => (short && Math.abs(v) >= 100000 ? `${v < 0 ? '-' : ''}$${(Math.abs(v) / 100000).toFixed(1).replace('.0', '')}k` : money(Math.round(v / (short ? 100 : 1)) * (short ? 100 : 1)));
