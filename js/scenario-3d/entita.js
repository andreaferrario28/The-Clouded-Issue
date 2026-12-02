// Posti di lavoro e flora/fauna: pallini come quelli della comunità.
//   · posti di lavoro: contorno blu, si muovono dentro e attorno al data center; se il lavoro cala se ne vanno
//   · flora e fauna: verdi pieni; le piante stanno ferme, gli animali si muovono un poco.
//     Quando l'ambiente peggiora alcuni animali se ne vanno, piante e altri animali muoiono (spariscono).
//
// Tempi come gli altri effetti: P = visibilità × (tacca + 1); un elemento compare quando P supera
// k + 0.9·r e scompare quando supera kd + 0.9·rd (r, rd: ordine dal data center, 0–1).
import { createDotMesh } from './puntini.js';
import { COMUNITA } from './comunita.js';

export const ENTITA = {
  lavoro: { color: COMUNITA.color, radius: 0.0046, speed: 0.014, leaveSpeed: 0.03 },
  flora: { color: '#138a52', radius: 0.0046, wander: 0.006, speed: 0.004, leaveSpeed: 0.022, dieShare: 0.3 },
};

const TAU = Math.PI * 2;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const on = (P, k, r) => k != null && P > k + 0.9 * r;

function stepTo(a, tx, ty, speed, dt) {
  const dx = tx - a.x, dy = ty - a.y, L = Math.hypot(dx, dy), st = speed * dt;
  if (L <= st) { a.x = tx; a.y = ty; return true; }
  a.x += dx / L * st; a.y += dy / L * st;
  return false;
}

// ── Posti di lavoro ───────────────────────────────────────────────────────────
// data: { jobs: [{u, v, r, kd, rd}], spots: [[u, v], ...] (punti dentro e attorno al data center), origin }
export function createJobsMesh(data, opts = {}) {
  const C = ENTITA.lavoro;
  const jobs = data.jobs.map((j) => ({ ...j, x: j.u, y: j.v, alpha: 0, state: 'out', tx: j.u, ty: j.v, wait: rand(0, 2) }));
  const spots = data.spots.length ? data.spots : jobs.map((j) => [j.u, j.v]);
  const O = data.origin;
  const mesh = createDotMesh({ max: Math.max(1, jobs.length), color: C.color, stroke: C.color, radius: C.radius, order: 99, ...opts });
  const near = (a) => {
    const list = spots.filter((s) => Math.hypot(s[0] - a.x, s[1] - a.y) < 0.022);
    return list.length ? pick(list) : pick(spots);
  };
  mesh.userData.update = (dt, s, vis) => {
    vis = +vis;
    mesh.visible = vis > 0.001;
    if (!mesh.visible) return;
    const P = vis * (s + 1);
    let k = 0;
    for (const a of jobs) {
      const want = on(P, 0, a.r) && !on(P, a.kd, a.rd);
      if (dt === 0) {
        if (want) mesh.userData.put(k++, a.u, a.v, 0, 1);
        continue;
      }
      if (want && a.state !== 'in') {
        if (a.state === 'out' || a.alpha < 0.05) { a.x = a.u; a.y = a.v; }
        a.state = 'in'; a.tx = a.x; a.ty = a.y;
      } else if (!want && a.state === 'in') {
        // se ne va: si allontana dal data center
        const dx = a.x - O[0], dy = a.y - O[1], L = Math.hypot(dx, dy) || 1;
        a.state = 'leaving'; a.tx = a.x + dx / L * 0.12; a.ty = a.y + dy / L * 0.12;
      }
      if (a.state === 'in') {
        if (a.wait > 0) a.wait -= dt;
        else if (stepTo(a, a.tx, a.ty, C.speed, dt)) { [a.tx, a.ty] = near(a); a.wait = rand(0.3, 2.5); }
        a.alpha += (1 - a.alpha) * Math.min(1, dt * 3);
      } else if (a.state === 'leaving') {
        const done = stepTo(a, a.tx, a.ty, C.leaveSpeed, dt);
        const left = Math.hypot(a.tx - a.x, a.ty - a.y);
        a.alpha = Math.min(a.alpha, clamp01(left / 0.08));
        if (done) a.state = 'out';
      } else {
        a.alpha += (0 - a.alpha) * Math.min(1, dt * 3);
      }
      if (a.alpha < 0.01) continue;
      mesh.userData.put(k++, a.x, a.y, 0, a.alpha);
    }
    mesh.userData.commit(k);
  };
  return mesh;
}

// ── Flora e fauna ─────────────────────────────────────────────────────────────
// data: { items: [{u, v, k, r, kd, rd, animal}], origin }
export function createFloraMesh(data, opts = {}) {
  const C = ENTITA.flora;
  const O = data.origin;
  const items = data.items.map((it) => ({
    ...it, x: it.u, y: it.v, alpha: 0, state: 'out', tx: it.u, ty: it.v, wait: rand(0, 3),
    dies: !it.animal || Math.random() < C.dieShare, ph: Math.random() * 100,
  }));
  const mesh = createDotMesh({ max: Math.max(1, items.length), color: C.color, radius: C.radius, order: 98, ...opts });
  let time = 0;
  mesh.userData.update = (dt, s, vis) => {
    vis = +vis;
    mesh.visible = vis > 0.001;
    if (!mesh.visible) return;
    time += dt;
    const P = vis * (s + 1);
    let k = 0;
    for (const a of items) {
      const want = on(P, a.k, a.r) && !on(P, a.kd, a.rd);
      if (dt === 0) {
        if (want) mesh.userData.put(k++, a.u, a.v, 0, 1);
        continue;
      }
      if (want && a.state !== 'in') {
        if (a.state === 'out' || a.alpha < 0.05) {
          a.x = a.u; a.y = a.v;
          // gli animali che arrivano "poco più in là" entrano camminando dal lato del data center
          if (a.animal && a.k > 0) {
            const dx = a.u - O[0], dy = a.v - O[1], L = Math.hypot(dx, dy) || 1;
            a.x -= dx / L * 0.04; a.y -= dy / L * 0.04;
          }
        }
        a.state = 'in'; a.tx = a.u; a.ty = a.v;
      } else if (!want && a.state === 'in') {
        if (a.dies) a.state = 'dying';
        else {
          const dx = a.x - O[0], dy = a.y - O[1], L = Math.hypot(dx, dy) || 1, ang = Math.atan2(dy, dx) + rand(-0.5, 0.5);
          a.state = 'leaving'; a.tx = a.x + Math.cos(ang) * 0.1; a.ty = a.y + Math.sin(ang) * 0.1;
        }
      }
      if (a.state === 'in') {
        if (a.animal) {
          if (a.wait > 0) a.wait -= dt;
          else if (stepTo(a, a.tx, a.ty, C.speed, dt)) {
            const ang = Math.random() * TAU, r = Math.random() * C.wander;
            a.tx = a.u + Math.cos(ang) * r; a.ty = a.v + Math.sin(ang) * r; a.wait = rand(0.5, 3);
          }
        }
        a.alpha += (1 - a.alpha) * Math.min(1, dt * 2.5);
      } else if (a.state === 'leaving') {
        const done = stepTo(a, a.tx, a.ty, C.leaveSpeed, dt);
        a.alpha = Math.min(a.alpha, clamp01(Math.hypot(a.tx - a.x, a.ty - a.y) / 0.06));
        if (done) a.state = 'out';
      } else {
        // muore: si spegne lentamente dove si trova
        a.alpha += (0 - a.alpha) * Math.min(1, dt * (a.state === 'dying' ? 1.2 : 3));
        if (a.alpha < 0.01) a.state = 'out';
      }
      if (a.alpha < 0.01) continue;
      mesh.userData.put(k++, a.x, a.y, 0, a.alpha);
    }
    mesh.userData.commit(k);
  };
  return mesh;
}
