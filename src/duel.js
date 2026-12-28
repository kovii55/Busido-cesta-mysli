// Bitva dvou hráčů. Každý počítá svůj tým a posílá jeho polohy, výstřely a rány; cizí tým je u něj loutka.
// Mapa je souměrná a oba ji mají stejnou, soupeř je jen otočený o 180°. Zásah vždy vyhodnotí ten, komu bojovník patří.
import { WEAPONS, setWeapon, remoteHit, remoteShot } from './sim.js';
const two = v => Math.round(v * 100) / 100, num = (v, lo, hi) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0;
const team = (sim, t) => sim.units.filter(u => u.team === t);

export const weaponsOf = sim => team(sim, 'ally').map(u => u.weapon);
export function takeWeapons(sim, list) {
  team(sim, 'enemy').forEach((u, i) => { if (Array.isArray(list) && Object.hasOwn(WEAPONS, list[i])) setWeapon(sim, u.id, list[i]); });
}
export function pack(sim) {
  const e = sim.net.out.splice(0);
  return { k: 's', t: two(sim.t), e, u: team(sim, 'ally').map(u => [two(-u.x), two(-u.z), two(u.face + Math.PI), Math.round(u.hp), u.crouch ? 1 : 0, two(Math.min(9, sim.t - u.atk)), two(u.aim), two(u.cooldown)]) };
}
export function unpack(sim, m) {
  const foes = team(sim, 'enemy'), ours = team(sim, 'ally');
  if (Array.isArray(m.u)) foes.forEach((f, i) => {
    const q = m.u[i]; if (!Array.isArray(q)) return;
    f.to = { x: num(q[0], -20, 20), z: num(q[1], -20, 20) }; f.face = num(q[2], -99, 99); f.crouch = !!q[4];
    f.atk = sim.t - num(q[5], 0, 9); f.aim = num(q[6], 0, 2); f.cooldown = num(q[7], 0, 30);
    const hp = Math.min(f.hp, num(q[3], 0, 200)); // životy jen ubývají
    if (hp < f.hp) {
      const by = sim.byId[sim.net.last[f.id]], dmg = f.hp - hp;
      f.hp = hp; f.hitT = sim.t;
      if (by) { sim.log.push({ t: sim.t, text: `${by.name} zasáhl: ${f.name} (−${dmg})${hp ? '' : ', padl'}` }); sim.events.push({ type: 'hit', t: sim.t, seg: sim.seg, src: by.id, tgt: f.id, srcName: by.name, tgtName: 'nepřítel', weapon: by.weapon, dmg, dead: !hp }); }
    }
  });
  if (sim.over === 'loss' && foes.every(f => f.hp <= 0)) sim.draw = true; // padli oba naráz
  if (Array.isArray(m.e)) for (const e of m.e.slice(0, 60)) {
    if (!Array.isArray(e)) continue;
    const src = foes[e[1]], tgt = ours[e[2]];
    if (!src) continue;
    if (e[0] === 'h' && tgt && tgt.hp > 0) remoteHit(sim, src, tgt, !!e[3]);
    if (e[0] === 's') remoteShot(sim, src, tgt ?? { x: num(e[3], -20, 20), z: num(e[4], -20, 20) }, !tgt);
  }
}
