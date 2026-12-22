import { test } from './predicates.js';
export function checkProgress(C, S, fx) {
  if (S.features.unlocks) for (const u of C.progression.unlocks) if (!S.unlocked.includes(u.id) && test(C, S, u.when)) { S.unlocked.push(u.id); fx.push({ type: 'unlock', id: u.id }); }
  if (!S.features.achievements) return;
  for (const a of C.progression.achievements) if (!S.achieved.includes(a.id) && test(C, S, a.when)) { S.achieved.push(a.id); fx.push({ type: 'achievement', id: a.id }); }
  let r = S.rankTitle; const R = C.progression.ranks;
  while (r + 1 < R.length && test(C, S, R[r + 1].when)) r++;
  if (r !== S.rankTitle) { S.rankTitle = r; fx.push({ type: 'rank', name: R[r].name }); }
}
