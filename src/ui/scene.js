// The paper diorama. render() rebuilds the shop when something visible changes; tick() moves the customers.
import { clamp } from '../engine/util.js';
import { person, REASON, blend } from './art.js';
import { units, slotCounts, slotCapacity } from '../engine/shop.js';

const W = 1200, H = 600, FLOOR = 440;
export function place(shop, pos) {
  if (shop.maxShelves <= 8) {
    if (pos < 2) return { x: 158 + pos * 132, y: 316, w: 118, h: 128 };
    if (pos < 6) return { x: 448 + (pos - 2) * 122, y: 196, w: 112, h: 248 };
    return { x: 950 + (pos - 6) * 112, y: 176, w: 102, h: 168 };
  }
  if (pos < 3) return { x: 152 + pos * 92, y: 316, w: 84, h: 128 };
  if (pos < 13) { const i = pos - 3; return { x: 440 + (i % 5) * 100, y: i < 5 ? 278 : 104, w: 92, h: 164 }; }
  return { x: 948 + (pos - 13) * 78, y: 176, w: 72, h: 168 };
}
const rect = (x, y, w, h, f, r = 0, e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" rx="${r}" ${e}/>`;
const seeded = n => { const x = Math.sin(n * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };

function shelfArt(C, shop, sh, i, worn) {
  const b = place(shop, sh.pos), row = b.h / 3, wood = blend('#a9713f', '#7d6a55', worn), dark = blend('#7b4d29', '#5d5145', worn);
  let s = `<g transform="translate(${b.x} ${b.y})">${rect(4, 6, b.w, b.h, 'rgba(20,16,30,.22)', 3)}${rect(0, 0, b.w, b.h, dark, 3)}${rect(5, 5, b.w - 10, b.h - 8, blend('#5a3820', '#463c33', worn), 1)}`;
  const counts = slotCounts(shop);
  sh.slots.forEach((p, j) => {
    const y = j * row + row;
    if (p) {
      const have = shop.open ? shop.open.shelf[p] ?? 0 : Math.min(units(shop, p), counts[p] * slotCapacity(C, p)), full = clamp(have / (counts[p] * slotCapacity(C, p)), 0, 1);
      const size = Math.min(row - 12, b.w / 2.7), n = have ? Math.max(1, Math.round(full * 4)) : 0, gap = (b.w - 16 - size) / 3;
      for (let k = 0; k < n; k++) s += `<use href="#i-${p}" x="${(8 + k * gap).toFixed(1)}" y="${(y - size - 5).toFixed(1)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}"/>`;
      if (!n) s += `<g transform="translate(${b.w / 2} ${y - row / 2 + 2})" class="sold-out">${rect(-27, -10, 54, 20, '#fbf6e9', 2)}<text y="5" text-anchor="middle" font-size="13" fill="#9a3324" font-weight="700">sold out</text></g>`;
      if (shop.promos[p]) s += `<g transform="translate(${b.w - 14} ${y - row + 15}) rotate(9)"><circle r="13" fill="#b8442f"/><text y="4" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">-${shop.promos[p]}%</text></g>`;
    }
    s += rect(0, y - 6, b.w, 7, wood, 1) + (p ? rect(b.w / 2 - 9, y - 6, 18, 8, '#fbf6e9', 1) : '');
    s += `<rect data-slot="${i}.${j}" x="0" y="${y - row}" width="${b.w}" height="${row}" fill="transparent" class="slot-hit"/>`;
  });
  return s + '</g>';
}

function decor(shop) {
  const has = id => shop.owned.includes(id); let s = '';
  if (has('rug')) s += '<g transform="translate(600 548)"><ellipse rx="210" ry="26" fill="#7b3240"/><ellipse rx="188" ry="21" fill="none" stroke="#f2b441" stroke-width="4" stroke-dasharray="14 9"/><ellipse rx="110" ry="11" fill="#2f6b5a"/></g>';
  if (has('plants')) s += [168, 398].map(x => `<g transform="translate(${x} 292)">${rect(-13, -4, 26, 20, '#b8633c', 2)}<path d="M0 -4 Q-24 -20 -18 -40 Q-4 -28 0 -4 Q-4 -40 4 -50 Q14 -30 0 -4 Q22 -14 24 -34 Q8 -26 0 -4" fill="#3f7a4c"/></g>`).join('');
  if (has('chalkboard')) s += `<g transform="translate(${shop.maxShelves > 8 ? '452 -8' : '448 70'}) rotate(-1.500)">` + '<rect width="122" height="72" rx="3" fill="#7b4d29"/><rect x="6" y="6" width="110" height="60" fill="#26342f"/><path d="M18 22h60M18 36h84M18 50h44" stroke="#e8efe0" stroke-width="3" stroke-linecap="round"/><path d="M80 48l8 6 14-18" stroke="#f2b441" stroke-width="3" fill="none"/></g>';
  if (has('noticeboard')) s += '<g transform="translate(40 96) rotate(1)"><rect width="74" height="60" rx="2" fill="#a97a47"/><rect x="7" y="8" width="24" height="18" fill="#fffaf0"/><rect x="37" y="7" width="28" height="22" fill="#f3d0c6"/><rect x="12" y="32" width="30" height="20" fill="#cfe4dc"/><rect x="48" y="35" width="17" height="17" fill="#f2e2a0"/></g>';
  if (has('bench')) s += '<g transform="translate(800 484)"><rect x="0" y="0" width="118" height="10" rx="3" fill="#8b5a30"/><rect x="0" y="-26" width="118" height="8" rx="3" fill="#a9713f"/><path d="M10 10v26M108 10v26M10 -20v22M108 -20v22" stroke="#5d3b20" stroke-width="6"/></g>';
  if (has('radio')) s += '<g transform="translate(1118 392)"><rect width="50" height="32" rx="7" fill="#7b4d29"/><circle cx="16" cy="16" r="9" fill="#e8d5a8"/><path d="M31 10h12M31 16h12M31 22h12" stroke="#f2b441" stroke-width="2"/></g>';
  if (has('bell')) s += '<g transform="translate(74 182)"><path d="M0 -16v6" stroke="#7b5a16" stroke-width="3"/><path d="M-13 9 Q-11 -11 0 -11 Q11 -11 13 9 Z" fill="#dda62b"/><circle cy="12" r="4" fill="#8d6a1c"/></g>';
  return s;
}

function lamps(shop) {
  const lit = shop.owned.includes('lighting'), grand = shop.owned.includes('chandelier'); let s = '';
  for (const x of lit ? [290, 520, 700, 880, 1060] : [600]) s += `<g transform="translate(${x} 0)"><path d="M0 -400V38" stroke="#2b2f38" stroke-width="3"/>${lit ? '<path d="M-26 62 Q-20 36 0 36 Q20 36 26 62 Z" fill="#245c4f"/><ellipse cy="62" rx="26" ry="5" fill="#ffe9ad"/>' : '<circle cy="48" r="10" fill="#ffe9ad"/>'}</g>`;
  if (grand) s += '<g transform="translate(610 0)"><path d="M0 -400v452" stroke="#a67f2d" stroke-width="4"/><path d="M-58 62 Q0 100 58 62" stroke="#dda62b" stroke-width="6" fill="none"/>' + [-58, -30, 0, 30, 58].map(x => `<path d="M${x - 9} ${x ? 64 : 82} l9 -24 l9 24z" fill="#fff3cf"/><circle cx="${x}" cy="${x ? 70 : 88}" r="5" fill="#ffd66b"/>`).join('') + '</g>';
  return s;
}

function till(shop) {
  const two = shop.owned.includes('checkout2'), quick = shop.owned.includes('checkout1');
  const reg = x => `<g transform="translate(${x} 424)">${rect(0, 0, 54, 34, quick ? '#2f6b5a' : '#6b6358', 4)}${rect(8, -20, 38, 20, quick ? '#16282a' : '#4b453d', 3)}${rect(12, -16, 30, 11, quick ? '#a9e0c2' : '#9fb08a', 1)}${rect(8, 9, 38, 5, '#e9d9ae', 1)}${rect(8, 19, 38, 5, '#e9d9ae', 1)}</g>`;
  return `<g>${rect(946, 462, 246, 96, 'rgba(20,16,30,.24)', 4)}${rect(940, 454, 250, 98, '#8b5330', 4)}${rect(932, 446, 264, 15, '#b67b45', 3)}<path d="M962 474h62v62h-62zM1034 474h62v62h-62zM1106 474h62v62h-62z" fill="none" stroke="#6f3f22" stroke-width="4"/>${reg(958)}${two ? reg(1020) : ''}${shop.owned.includes('sweetjars') ? ['#cf4a5c', '#f2b441', '#5b8f8a'].map((c, i) => `<g transform="translate(${1078 + i * 26} 420)">${rect(0, 4, 21, 27, 'rgba(255,255,255,.75)', 4)}${rect(3, 14, 15, 15, c, 3)}${rect(3, 0, 15, 5, '#7b4d29', 1)}</g>`).join('') : ''}</g>`;
}

function outside(C, S, shop) {
  const L = C.location[shop.loc].look, w = S.weather, storm = w === 'rain' || w === 'snow', sky = storm ? '#8d9ba5' : w === 'cloudy' ? '#b9c6c6' : w === 'heat' ? '#f7c873' : L.sky;
  let s = `<rect x="150" y="86" width="276" height="206" fill="${sky}" class="sky"/>`;
  if (w === 'sunny' || w === 'heat') s += `<circle cx="370" cy="124" r="${w === 'heat' ? 27 : 20}" fill="#fff0b5" class="sun"/>`;
  if (w !== 'sunny' && w !== 'heat') s += '<g fill="#f3f1ea" opacity=".85" class="cloud"><ellipse cx="220" cy="116" rx="44" ry="13"/><ellipse cx="246" cy="107" rx="27" ry="13"/><ellipse cx="356" cy="130" rx="40" ry="11"/></g>';
  [[150, 62, 118], [212, 78, 150], [290, 58, 108], [348, 78, 138]].forEach(([x, bw, bh], i) => {
    s += `<g><rect x="${x}" y="${292 - bh}" width="${bw}" height="${bh}" fill="${i % 2 ? L.wall : blend(L.wall, '#f6e3c5', 0.25)}"/><path d="M${x - 4} ${292 - bh} L${x + bw / 2} ${270 - bh} L${x + bw + 4} ${292 - bh}Z" fill="${L.roof}"/>`;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) s += `<rect x="${x + 10 + a * (bw / 2)}" y="${304 - bh + b * 32}" width="13" height="17" fill="#ffe2a0" opacity=".9" class="house-light"/>`;
    s += '</g>';
  });
  if (S.flags.mural) s += '<g opacity=".92" transform="translate(150 248)">' + ['#b8442f', '#2f6b5a', '#f2b441', '#33587a', '#8a3f74', '#d0783c', '#2f6b5a'].map((c, i) => `<path d="M${i * 39 + 6} 42 Q${i * 39 + 6} 8 ${i * 39 + 20} 8 Q${i * 39 + 34} 8 ${i * 39 + 34} 42Z" fill="${c}"/><circle cx="${i * 39 + 20}" cy="3" r="8" fill="${['#f0c9a4', '#a8703f', '#d9a06f', '#7a4a2b'][i % 4]}"/>`).join('') + '</g>';
  if (S.day >= 28 && S.mode === 'campaign') s += '<path d="M150 100 Q288 146 426 100" stroke="#7b5a3a" fill="none" stroke-width="2"/>' + [180, 225, 270, 315, 360, 400].map((x, i) => `<ellipse cx="${x}" cy="${120 + (i % 3) * 6}" rx="10" ry="12" fill="${['#e4573d', '#f2b441', '#5b8f8a'][i % 3]}" class="glow"/>`).join('');
  if (w === 'rain') s += '<g class="rain" stroke="#dfeaf0" stroke-width="2" opacity=".8">' + Array.from({ length: 26 }, (_, i) => `<path d="M${156 + seeded(i) * 262} ${60 + seeded(i + 40) * 210} l-5 17"/>`).join('') + '</g>';
  if (w === 'snow') s += '<g class="snow" fill="#fff">' + Array.from({ length: 28 }, (_, i) => `<circle cx="${156 + seeded(i) * 262}" cy="${60 + seeded(i + 40) * 210}" r="${2 + seeded(i + 9) * 2.5}"/>`).join('') + '</g>';
  if (w === 'heat') s += '<g class="haze" stroke="#fff3cf" stroke-width="3" fill="none" opacity=".55"><path d="M160 268q17-9 34 0t34 0 34 0 34 0 34 0 34 0 34 0"/><path d="M160 254q17-9 34 0t34 0 34 0 34 0 34 0 34 0 34 0"/></g>';
  return s;
}

// 0 = cared for, 1 = worn out
export const wornness = S => { const shop = S.shops[S.active]; return clamp(1.12 - (S.rep - 20) / 75 - shop.clean / 260 - shop.owned.length * 0.05, 0, 1); };

export function sceneSVG(C, S) {
  const shop = S.shops[S.active], worn = wornness(S), wall = blend('#d9b26f', '#9a9a80', worn), wall2 = blend('#cfa25c', '#8d8d75', worn), dirt = clamp((72 - shop.clean) / 60, 0, 1);
  let s = `<defs><clipPath id="glass"><rect x="150" y="86" width="276" height="206"/></clipPath><radialGradient id="warm"><stop offset="0" stop-color="#ffe9ad" stop-opacity=".75"/><stop offset="1" stop-color="#ffe9ad" stop-opacity="0"/></radialGradient></defs>`;
  s += rect(0, -400, W, FLOOR + 400, wall); for (let x = 0; x < W; x += 60) s += rect(x, -400, 30, FLOOR + 400, wall2);
  s += rect(0, FLOOR - 62, W, 62, blend('#8b5330', '#6f6455', worn)) + rect(0, FLOOR - 66, W, 7, blend('#b67b45', '#857866', worn));
  s += rect(0, FLOOR, W, 640, blend('#b8854f', '#857664', worn)); for (let i = 0; i < 9; i++) s += `<path d="M${i * 175 - 100} 1000 L${i * 135 + 60} ${FLOOR}" stroke="${blend('#9a6b3a', '#6d6152', worn)}" stroke-width="3"/>`; s += `<path d="M0 492H1200M0 556H1200M0 640H1200M0 750H1200" stroke="${blend('#a5743f', '#766957', worn)}" stroke-width="2"/>`;
  // wear and tear, in proportion
  const patches = Math.round(worn * 7);
  for (let i = 0; i < patches; i++) { const x = [470, 860, 560, 1010, 700, 120, 930][i], y = [40, 70, 130, 40, 60, 60, 120][i]; s += `<path d="M${x} ${y} l44 6 l10 28 l-20 24 l-32 -8 l-12 -24z" fill="#b9ab93"/><path d="M${x + 44} ${y + 6} l10 28 l-20 24 q12 -26 10 -52" fill="${wall2}"/>`; }
  if (worn > 0.45) s += '<path d="M690 -90 l14 40 l-16 26 l2 24 l-12 30 l16 22 l-10 34 l18 26 M1130 80 l-14 26 l12 20 l-8 24" stroke="#5d5547" stroke-width="3" fill="none"/>';
  if (dirt > 0.35) s += '<g stroke="#ece8dc" stroke-width="1.500" fill="none" opacity=".85"><path d="M1200 0L1110 70M1200 0L1080 26M1200 0L1160 92M1172 7q-2 22 16 24M1143 13q-2 38 38 48M1112 20q2 60 62 66"/></g>';
  for (let i = 0; i < Math.round(dirt * 26); i++) s += `<ellipse cx="${60 + seeded(i) * 1080}" cy="${460 + seeded(i + 60) * 125}" rx="${5 + seeded(i + 5) * 13}" ry="${2 + seeded(i + 8) * 3}" fill="#4b4033" opacity=".42"/>`;
  // door and window
  s += `<g>${rect(18, 158, 114, 284, '#5d3b20', 3)}${rect(27, 167, 96, 275, blend('#2f6b5a', '#5d7068', worn), 2)}${rect(38, 180, 74, 128, '#cfe0dc', 2)}<path d="M75 180v128M38 244h74" stroke="#5d3b20" stroke-width="5"/><circle cx="110" cy="338" r="6" fill="#dda62b"/><g transform="translate(75 214) rotate(-3)">${rect(-31, -13, 62, 26, S.phase === 'open' ? '#fbf6e9' : '#b8442f', 2)}<text y="6" text-anchor="middle" font-size="16" font-weight="700" fill="${S.phase === 'open' ? '#245c4f' : '#fff'}">${S.phase === 'open' ? 'OPEN' : 'SHUT'}</text></g></g>`;
  s += `${rect(140, 76, 296, 226, '#5d3b20', 4)}<g clip-path="url(#glass)">${outside(C, S, shop)}${dirt > 0.2 ? `<rect x="150" y="86" width="276" height="206" fill="#8d8468" opacity="${(dirt * 0.34).toFixed(2)}"/>` : ''}</g><path d="M288 86v206M150 188h276" stroke="#5d3b20" stroke-width="7"/>${rect(132, 296, 312, 12, '#8b5330', 2)}`;
  const awning = S.flags.new_name ? ['#33587a', '#fbf6e9'] : ['#b8442f', '#fbf6e9'];
  s += `<g>${Array.from({ length: 9 }, (_, i) => `<path d="M${140 + i * 33} 58 h33 v22 q-16.500 15 -33 0z" fill="${awning[i % 2]}"/>`).join('')}${rect(136, 50, 304, 11, '#5d3b20', 2)}</g>`;
  if (S.flags.parcels) s += '<g transform="translate(20 408)"><rect width="38" height="30" y="4" fill="#c79a5b"/><path d="M19 4v30M0 18h38" stroke="#8d6f33" stroke-width="3"/><rect x="42" y="12" width="30" height="22" fill="#d9b25a"/><path d="M57 12v22" stroke="#8d6f33" stroke-width="3"/></g>';
  s += decor(shop);
  shop.shelves.forEach((sh, i) => { s += shelfArt(C, shop, sh, i, worn); });
  s += `<g transform="translate(1168 470) scale(1.250)">${person({ body: '#245c4f', shape: 'jumper', hat: 'none', skin: '#d9a06f', hair: '#3b2a20' }, 'happy')}</g>${till(shop)}`;
  shop.staff.forEach((e, i) => { const x = { cashier: 1090, stock: 640, marketing: 118, supervisor: 880 }[e.role] + (i % 2) * 14; s += `<g transform="translate(${x} ${e.role === 'cashier' ? 470 : 476}) scale(1.150)">${person({ body: { cashier: '#a8572e', stock: '#5b6f91', marketing: '#8a3f74', supervisor: '#33343f' }[e.role], shape: 'jumper', hat: ['none', 'bun', 'curl', 'cap'][i % 4] }, e.morale > 55 ? 'happy' : e.morale > 30 ? 'flat' : 'sad', e.name.length)}</g>`; });
  if (shop.staff.some(e => e.role === 'cashier')) s += till(shop);
  s += lamps(shop);
  return s;
}

export function describe(C, S) {
  const shop = S.shops[S.active], worn = wornness(S), counts = slotCounts(shop), bare = Object.keys(counts).filter(p => units(shop, p) === 0).map(p => C.product[p].name.toLowerCase());
  const look = worn > 0.66 ? 'looks tired: peeling wallpaper and a cracked wall' : worn > 0.33 ? 'looks lived in, with a few worn patches' : 'looks warm and well cared for';
  return `Your shop on ${C.location[shop.loc].name} ${look}. The floor is ${shop.clean > 70 ? 'clean' : shop.clean > 45 ? 'a little dusty' : 'dirty'}. ${shop.shelves.length} shelves${bare.length ? `; sold out of ${bare.join(', ')}` : ''}. Outside it is ${C.weather[S.weather].name.toLowerCase()}.`;
}

export class Scene {
  constructor(root, C) {
    this.C = C; this.root = root; this.people = []; this.floats = [];
    root.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" class="shop-svg" aria-hidden="true"><g class="set"></g><g class="people"></g><rect class="daylight" y="-400" width="${W}" height="1500" fill="#2a2348" opacity="0" pointer-events="none"/><g class="lampglow" pointer-events="none"></g><g class="floats" pointer-events="none"></g></svg><p class="sr-only" id="scene-text"></p>`;
    this.set = root.querySelector('.set'); this.crowd = root.querySelector('.people'); this.up = root.querySelector('.floats'); this.dim = root.querySelector('.daylight'); this.glow = root.querySelector('.lampglow'); this.text = root.querySelector('#scene-text');
    // The room grows upwards and downwards to fill whatever space the page gives it.
    const fit = () => { const w = root.clientWidth, h = root.clientHeight; if (!w || !h) return; const tall = clamp(W * h / w, 420, 1100), extra = tall - H; root.firstElementChild.setAttribute('viewBox', extra > 0 ? `0 ${-Math.round(extra * 0.42)} ${W} ${Math.round(tall)}` : `0 0 ${W} ${H}`); };
    fit(); this.watch = new ResizeObserver(fit); this.watch.observe(root);
  }
  render(S) {
    const shop = S.shops[S.active], key = JSON.stringify([shop.shelves, Object.keys(shop.stock).map(p => (shop.open ? shop.open.shelf[p] : units(shop, p))), shop.promos, shop.owned, shop.staff.map(e => [e.name, Math.round(e.morale / 25)]), Math.round(shop.clean / 4), Math.round(S.rep / 3), S.weather, S.phase === 'open', S.flags.mural, S.flags.parcels, S.flags.new_name, S.day >= 28, S.active]);
    if (key !== this.key) { this.key = key; this.set.innerHTML = sceneSVG(this.C, S); this.text.textContent = describe(this.C, S); }
    if (S.phase !== 'open' && this.people.length) this.clear();
    this.light(S, S.phase === 'close' || S.phase === 'ended' ? 1 : S.phase === 'open' ? this.clock ?? 0 : 0);
  }
  light(S, p) { // morning gold, plain noon, blue evening with the lamps on
    const lit = S.shops[S.active].owned.includes('lighting'), eve = clamp((p - 0.62) / 0.38, 0, 1), morn = clamp(1 - p / 0.25, 0, 1), k = `${eve.toFixed(2)}${morn.toFixed(2)}${lit}`;
    this.clock = p; if (k === this.lk) return; this.lk = k;
    this.dim.setAttribute('fill', eve > 0 ? '#1a1746' : '#ff9d4d'); this.dim.setAttribute('opacity', (eve > 0 ? eve * 0.2 : morn * 0.12).toFixed(3));
    this.glow.innerHTML = eve > 0 ? (lit ? [290, 520, 700, 880, 1060] : [600]).map(x => `<ellipse cx="${x}" cy="${lit ? 230 : 130}" rx="${lit ? 210 : 330}" ry="${lit ? 330 : 260}" fill="url(#warm)" opacity="${(eve * (lit ? 0.5 : 0.7)).toFixed(2)}"/>`).join('') : '';
  }
  clear() { this.people = []; this.crowd.innerHTML = ''; this.up.innerHTML = ''; this.floats = []; }
  visitor(S, rec, line, still) {
    const shop = S.shops[S.active], type = this.C.type[rec.type], first = rec.items.find(i => i.res !== 'notstocked')?.p, at = shop.shelves.find(s => s.slots.includes(first)), b = at ? place(shop, at.pos) : { x: 470 + (rec.look % 5) * 80, w: 100 };
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'), mood = rec.left || rec.sat < 45 ? 'sad' : rec.sat > 68 ? 'happy' : 'flat';
    g.innerHTML = `<g class="body">${person(type.look, 'flat', rec.look)}</g>`; this.crowd.append(g);
    const lane = 520 + (rec.look % 4) * 17, me = { g, rec, mood, t: 0, type, shelf: Math.min(b.x + b.w / 2, 905), lane, queue: 900 - Math.min(line, 6) * 46, done: false };
    g.setAttribute('transform', `translate(70 ${lane})`); g.setAttribute('opacity', '0'); if (still) { me.t = 2.6; }
    this.people.push(me); if (this.people.length > 26) { this.people.shift().g.remove(); }
  }
  // Seconds on stage: in 0–1.1, browse to 2.2, queue and pay to 3.6, out by 5.
  tick(dt, animate) {
    for (const p of this.people) {
      p.t += dt; const t = p.t, pays = p.rec.spent > 0 || p.rec.left, ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
      let x, walking = true;
      if (t < 1.1) x = 70 + (p.shelf - 70) * ease(t / 1.1);
      else if (t < 2.2) { x = p.shelf; walking = false; }
      else if (t < 3.6 && pays) { x = p.shelf + (p.queue - p.shelf) * ease((t - 2.2) / 0.6); walking = t < 2.8; }
      else { const from = pays ? p.queue : p.shelf, t0 = pays ? 3.6 : 2.2; x = from + (40 - from) * ease((t - t0) / 1.5); if (t > t0 + 1.5) p.gone = true; if (!p.done) { p.done = true; this.finish(p, x); } }
      const y = p.lane, flip = p.done ? -1 : 1, bob = animate && walking ? Math.abs(Math.sin(t * 13)) * 4 : 0;
      p.g.setAttribute('transform', `translate(${x.toFixed(1)} ${(y - bob).toFixed(1)}) scale(${(1.12 * flip).toFixed(2)} 1.12)`);
      if (t < 0.25) p.g.setAttribute('opacity', (t * 4).toFixed(2)); else if (p.done && t > 4.6) p.g.setAttribute('opacity', '.6'); else p.g.removeAttribute('opacity');
    }
    for (const p of this.people.filter(p => p.gone)) p.g.remove();
    this.people = this.people.filter(p => !p.gone);
    for (const f of this.floats) { f.t += dt; if (animate) f.g.setAttribute('transform', `translate(${f.x} ${f.y - f.t * 30})`); f.g.setAttribute('opacity', clamp(2.2 - f.t * 1.4, 0, 1).toFixed(2)); }
    for (const f of this.floats.filter(f => f.t > 1.6)) f.g.remove();
    this.floats = this.floats.filter(f => f.t <= 1.6);
  }
  finish(p, x) {
    p.g.querySelector('.body').innerHTML = person(p.type.look, p.mood, p.rec.look);
    if (p.rec.spent) this.float(x, p.lane - 140, `<rect x="-42" y="-19" width="84" height="27" rx="4" fill="#245c4f"/><text text-anchor="middle" y="2" font-size="18" font-weight="700" fill="#fff">+$${(p.rec.spent / 100).toFixed(2)}</text>`);
    const bad = p.rec.items.find(i => i.res !== 'buy'); if (bad) this.float(p.rec.spent ? x + 62 : x, p.lane - 142, `<circle r="17" fill="${REASON[bad.res].col}" stroke="#fbf6e9" stroke-width="3"/><g transform="scale(1.35)">${REASON[bad.res].sign}</g><use href="#i-${bad.p}" x="17" y="-15" width="30" height="30"/>`);
  }
  float(x, y, html) { const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.innerHTML = html; g.setAttribute('transform', `translate(${x} ${y})`); this.up.append(g); this.floats.push({ g, x, y, t: 0 }); }
}
