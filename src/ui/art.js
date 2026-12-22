// Paper cut-outs drawn as SVG strings: people, products and small signs.
import { clamp } from '../engine/util.js';
export const SKIN = ['#f0c9a4', '#d9a06f', '#a8703f', '#7a4a2b', '#f6d9bd', '#c4875a'];
export const HAIR = ['#3b2a20', '#1f1a1c', '#8a5a2f', '#c9c3bb', '#b0562c', '#5a4632'];
const BODY = {
  coat: 'M-19 -6 L-15 -62 Q0 -72 15 -62 L19 -6 Z', jumper: 'M-17 -24 Q-20 -58 -12 -65 Q0 -71 12 -65 Q20 -58 17 -24 Z',
  dress: 'M-22 -8 L-11 -62 Q0 -71 11 -62 L22 -8 Z', suit: 'M-16 -22 L-16 -60 Q0 -72 16 -60 L16 -22 Z',
};
function hat(kind, hair) {
  switch (kind) {
    case 'beanie': return `<path d="M-12 -86 Q0 -108 12 -86 Z" fill="#b8442f"/><rect x="-13" y="-88" width="26" height="5" rx="2" fill="#8f3222"/>`;
    case 'cap': return `<path d="M-12 -88 Q0 -106 12 -88 Z" fill="#2f6b5a"/><rect x="4" y="-90" width="17" height="4" rx="2" fill="#234f43"/>`;
    case 'wide': return `<ellipse cx="0" cy="-91" rx="23" ry="4.500" fill="#2a2030"/><path d="M-11 -92 Q0 -112 11 -92 Z" fill="#2a2030"/><rect x="-11" y="-95" width="22" height="3.500" fill="#f2b441"/>`;
    case 'flat': return `<path d="M-14 -88 Q-6 -103 13 -95 L17 -88 Z" fill="#565048"/>`;
    case 'bun': return `<path d="M-12 -83 Q-13 -101 0 -101 Q13 -101 12 -83 Q0 -94 -12 -83 Z" fill="${hair}"/><circle cx="0" cy="-103" r="6" fill="${hair}"/>`;
    case 'curl': return [[-9, -92], [-3, -99], [5, -98], [11, -91], [-13, -84], [13, -83]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6.500" fill="${hair}"/>`).join('');
    default: return `<path d="M-12 -80 Q-14 -101 0 -101 Q14 -101 12 -80 Q8 -93 0 -93 Q-8 -93 -12 -80 Z" fill="${hair}"/>`;
  }
}
function prop(kind) {
  switch (kind) {
    case 'tote': return '<path d="M14 -34 q6 -10 12 0" fill="none" stroke="#8d6f33" stroke-width="2"/><rect x="11" y="-34" width="18" height="20" rx="1" fill="#e9d9ae"/>';
    case 'basket': return '<path d="M12 -30 q9 -14 18 0" fill="none" stroke="#7b5a3a" stroke-width="2"/><path d="M10 -30 h22 l-3 14 h-16z" fill="#b98546"/>';
    case 'headphones': return '<path d="M-13 -84 a13 14 0 0126 0" fill="none" stroke="#23272b" stroke-width="3"/><rect x="-16" y="-87" width="6" height="10" rx="3" fill="#23272b"/><rect x="10" y="-87" width="6" height="10" rx="3" fill="#23272b"/>';
    case 'list': return '<rect x="13" y="-48" width="12" height="17" fill="#fffaf0"/><path d="M15 -44h8M15 -40h8M15 -36h5" stroke="#8b8f94" stroke-width="1.200"/>';
    case 'bag': return '<path d="M14 -36 q6 -12 12 0" fill="none" stroke="#d8b24a" stroke-width="2"/><path d="M12 -36 h17 l2 15 h-21z" fill="#8a3f74"/>';
    case 'phone': return '<rect x="13" y="-54" width="8" height="14" rx="2" fill="#16191c"/><rect x="14.500" y="-52" width="5" height="9" fill="#a9d6cc"/>';
    case 'umbrella': return '<path d="M17 -52 L20 -6" stroke="#23272b" stroke-width="2.500"/><path d="M14 -46 L17 -10 L23 -12 L20 -48Z" fill="#33587a"/>';
    default: return '';
  }
}
const MOUTH = {
  happy: '<path d="M-5 -78 Q0 -72 5 -78" fill="none" stroke="#4b2a20" stroke-width="1.800" stroke-linecap="round"/>',
  flat: '<path d="M-4 -76 H4" stroke="#4b2a20" stroke-width="1.800" stroke-linecap="round"/>',
  sad: '<path d="M-5 -74 Q0 -80 5 -74" fill="none" stroke="#4b2a20" stroke-width="1.800" stroke-linecap="round"/><path d="M-7 -88 L-3 -86M7 -88 L3 -86" stroke="#4b2a20" stroke-width="1.400"/>',
};
// Feet at (0,0), about 105 units tall.
export function person(look = {}, mood = 'flat', n = 0) {
  const skin = look.skin ?? SKIN[n % SKIN.length], hair = look.hair ?? HAIR[(n * 7 + 3) % HAIR.length], shape = look.shape ?? 'coat', long = shape === 'coat' || shape === 'dress';
  return `<ellipse cx="0" cy="1" rx="20" ry="4" fill="rgba(20,16,30,.25)"/><g class="legs"><rect class="leg-a" x="-9" y="-26" width="7" height="26" rx="2" fill="#2b2f38"/><rect class="leg-b" x="2" y="-26" width="7" height="26" rx="2" fill="#23272f"/></g>
<path d="${BODY[shape]}" fill="${look.body ?? '#4f7290'}"/><path d="M2 -66 L${shape === 'dress' ? 22 : 17} -${long ? 8 : 24} L4 -${long ? 7 : 24} Z" fill="rgba(20,16,30,.18)"/>${shape === 'suit' ? '<path d="M-6 -65 L0 -50 L6 -65 Z" fill="#fffaf0"/><path d="M-1.500 -61 h3 l1.500 11 -3 4 -3 -4z" fill="#b8442f"/>' : ''}
<rect x="-4" y="-72" width="8" height="9" fill="${skin}"/><ellipse cx="0" cy="-82" rx="11.500" ry="12.500" fill="${skin}"/><circle cx="-4" cy="-83" r="1.500" fill="#23272b"/><circle cx="4" cy="-83" r="1.500" fill="#23272b"/>${MOUTH[mood]}${hat(look.hat, hair)}${prop(look.prop)}`;
}
export const portrait = (look, mood = 'flat', n = 0) => `<svg viewBox="-26 -112 52 62" aria-hidden="true" class="portrait">${person(look, mood, n)}</svg>`;
export const icon = (p, cls = 'pic') => `<svg viewBox="0 0 32 32" class="${cls}" aria-hidden="true"><use href="#i-${p}"/></svg>`;
export const sprite = products => `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${products.map(p => `<symbol id="i-${p.id}" viewBox="0 0 32 32">${p.icon}</symbol>`).join('')}</svg>`;

export const REASON = {
  stockout: { label: 'Out of stock', sign: '<path d="M-5 -5 L5 5 M5 -5 L-5 5" stroke="#fff" stroke-width="3" stroke-linecap="round"/>', col: '#9a3324' },
  expensive: { label: 'Too expensive', sign: '<text y="5" text-anchor="middle" font-size="15" font-weight="700" fill="#fff">$</text>', col: '#8a5a12' },
  budget: { label: 'Over budget', sign: '<path d="M-6 3 h12 M-6 -3 h12" stroke="#fff" stroke-width="2.500"/>', col: '#5d4a86' },
  queue: { label: 'Queue too long', sign: '<circle r="6.500" fill="none" stroke="#fff" stroke-width="2"/><path d="M0 -4 V0 L3 2" stroke="#fff" stroke-width="2" fill="none"/>', col: '#33587a' },
  notstocked: { label: 'Not stocked', sign: '<text y="5" text-anchor="middle" font-size="15" font-weight="700" fill="#fff">?</text>', col: '#4b5157' },
};
export const reasonBadge = k => `<svg viewBox="-11 -11 22 22" class="reason" aria-hidden="true"><circle r="11" fill="${REASON[k].col}"/>${REASON[k].sign}</svg>`;
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
export function blend(a, b, t) { t = clamp(t, 0, 1); const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); }
