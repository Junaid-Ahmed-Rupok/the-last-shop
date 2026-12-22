// Active effects: {k, target, v, left, title}. They act on the simulation, never on results directly.
export function mul(S, k, match = () => true) { let m = 1; for (const e of S.effects) if (e.k === k && match(e.target)) m *= e.v; return m; }
export function add(S, k, match = () => true) { let m = 0; for (const e of S.effects) if (e.k === k && match(e.target)) m += e.v; return m; }
export const forProduct = p => t => t === 'all' || t === p.id || t === p.category;
export const forId = id => t => t === 'all' || t === id;
