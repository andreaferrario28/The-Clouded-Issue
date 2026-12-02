// Movimento della comunità: pallini blu che rappresentano gruppi di abitanti (non uno per persona).
// Sono sempre in movimento: a casa (leggero movimento sul posto), a passeggio per le strade del paese,
// verso il data center, in piazza, in coda sulla strada del cantiere, fuori dal paese.
// Con la gravità dello scenario i pallini mettono qualche punta corta e vibrano sul posto.
//
// Le strade verso il data center sono i percorsi di Assets/3D/traffic.json;
// case, strade del paese e piazza arrivano dal modello (js/disegno.js → fx.comunita).
import { createDotMesh } from './puntini.js';

// ── Parametri (indice = tacca 0, 1, 2, 3 = scenari 1–4) ───────────────────────
export const COMUNITA = {
  color: '#00a6ff',            // azzurro elettrico
  radius: 0.0046,              // raggio del pallino (lati della tavola)
  count: [140, 170, 230, 320], // pallini per scenario
  // quota di pallini per ruolo, per scenario
  roles: [
    { home: 0.45, stroll: 0.55 },
    { home: 0.40, stroll: 0.40, stuck: 0.11, visit: 0.09 },
    { home: 0.24, stroll: 0.22, stuck: 0.07, piazza: 0.18, protest: 0.29 },
    { home: 0.07, stroll: 0.08, piazza: 0.25, protest: 0.42, leave: 0.18 },
  ],
  worried: [0, 0.18, 0.45, 0.92],     // quota di preoccupati tra chi è a casa o a passeggio
  spikeWorried: [0, 0.35, 0.55, 0.85], // punte di un preoccupato
  spikeProtest: [0, 0.5, 0.8, 1.0],    // punte di chi protesta o se ne va
  nearDC: 0.35,                        // punte in più vicino al data center (da scenario 2)
  vibration: 0.0006,                   // ampiezza massima della vibrazione (lati della tavola)
  speed: { stroll: 0.019, march: 0.032, leave: 0.04 },
  dcSpread: [0, 0.9, 1.2, 2.9],        // ampiezza (radianti) dell'arco dei manifestanti intorno al sito
  piazza: null,                        // [u, v] per spostare la piazza del Comune (null = automatica)
};

const ROLE_ORDER = ['home', 'stroll', 'stuck', 'visit', 'piazza', 'protest', 'leave'];
const MAX = 340;
const TAU = Math.PI * 2;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ── Percorsi (strade verso il data center) ────────────────────────────────────
export async function loadPaths() {
  const response = await fetch(new URL('../../Assets/3D/traffic.json', import.meta.url));
  if (!response.ok) throw new Error('Percorsi della comunità non disponibili');
  const data = await response.json();
  data.paths.forEach((p) => {
    p.cum = [0];
    for (let i = 1; i < p.points.length; i++) {
      const [x0, y0] = p.points[i - 1], [x1, y1] = p.points[i];
      p.cum.push(p.cum[i - 1] + Math.hypot(x1 - x0, y1 - y0));
    }
    p.length = p.cum[p.cum.length - 1];
  });
  return data.paths;
}

function pointAt(p, d) {
  d = Math.max(0, Math.min(p.length, d));
  let i = 1;
  while (i < p.cum.length - 1 && p.cum[i] < d) i++;
  const [x0, y0] = p.points[i - 1], [x1, y1] = p.points[i];
  const t = clamp01((d - p.cum[i - 1]) / (p.cum[i] - p.cum[i - 1] || 1e-6));
  return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
}

// punto del percorso più vicino a (x, y)
function nearestOn(paths, x, y) {
  let best = null;
  for (const p of paths) {
    for (let i = 1; i < p.points.length; i++) {
      const [x0, y0] = p.points[i - 1], [x1, y1] = p.points[i];
      const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1e-9;
      const t = clamp01(((x - x0) * dx + (y - y0) * dy) / L2);
      const px = x0 + dx * t, py = y0 + dy * t, dist = Math.hypot(x - px, y - py);
      if (!best || dist < best.dist) best = { p, d: p.cum[i - 1] + Math.sqrt(L2) * t, dist, pt: [px, py] };
    }
  }
  return best;
}

// tappe lungo il percorso da d0 a d1 (in entrambe le direzioni)
function along(p, d0, d1) {
  const out = [];
  if (d1 >= d0) { for (let i = 0; i < p.cum.length; i++) if (p.cum[i] > d0 && p.cum[i] < d1) out.push(p.points[i]); }
  else { for (let i = p.cum.length - 1; i >= 0; i--) if (p.cum[i] < d0 && p.cum[i] > d1) out.push(p.points[i]); }
  out.push(pointAt(p, d1));
  return out;
}

export function createComunitaMesh(paths, town, { plane = 'xz', scale = 1, lift = 0 } = {}) {
  const C = COMUNITA;
  const mesh = createDotMesh({ max: MAX, color: C.color, radius: C.radius, plane, scale, lift });

  // ── Luoghi ──────────────────────────────────────────────────────────────────
  const O = town.origin;
  const dcR = town.dcRadius || 0.03;
  const houses = town.houses.length ? town.houses : [town.town];
  const streets = town.streets.length ? town.streets : houses;
  const piazza = C.piazza || town.piazza || town.town;
  const dcPaths = paths.filter((p) => Math.hypot(p.points.at(-1)[0] - O[0], p.points.at(-1)[1] - O[1]) < 0.08);
  const exitPaths = paths.filter((p) => Math.hypot(p.points[0][0] - town.town[0], p.points[0][1] - town.town[1]) > 0.2);
  if (!dcPaths.length) dcPaths.push(...paths);

  // griglia delle strade del paese, per scegliere la prossima tappa di chi passeggia
  const CELL = 0.02, grid = new Map();
  const cellKey = (x, y) => Math.floor(x / CELL) * 1000 + Math.floor(y / CELL);
  streets.forEach((s) => {
    const k = cellKey(s[0], s[1]);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(s);
  });
  function nextStreet(a) {
    const cx = Math.floor(a.x / CELL), cy = Math.floor(a.y / CELL);
    let best = null, bestScore = -Infinity;
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
      for (const s of grid.get(x * 1000 + y) || []) {
        const dx = s[0] - a.x, dy = s[1] - a.y, L = Math.hypot(dx, dy);
        if (L < 0.006 || L > 0.026) continue;
        const score = (dx * a.hx + dy * a.hy) / L + Math.random() * 0.9; // preferisce andare avanti
        if (score > bestScore) { bestScore = score; best = s; }
      }
    }
    return best || pick(streets);
  }

  // ── Abitanti ────────────────────────────────────────────────────────────────
  const agents = Array.from({ length: MAX }, (_, i) => ({
    i, rank: Math.random(), worry: Math.random(), ph: Math.random() * 100, rot: Math.random() * TAU,
    speedK: rand(0.75, 1.25), home: pick(houses), x: null, y: null, hx: 1, hy: 0,
    role: null, phase: null, route: [], speed: 0, wait: 0, spike: 0, alpha: 0, active: false, group: null,
  }));
  let groups = [];
  let initialized = false;
  let time = 0;

  const go = (a, route, speed) => { a.route = route; a.speed = speed * a.speedK; };
  function move(a, dt) {
    let step = a.speed * dt;
    while (step > 0 && a.route.length) {
      const [tx, ty] = a.route[0];
      const dx = tx - a.x, dy = ty - a.y, L = Math.hypot(dx, dy);
      if (L > 1e-6) { a.hx = dx / L; a.hy = dy / L; }
      if (L <= step) { a.x = tx; a.y = ty; a.route.shift(); step -= L; } else { a.x += a.hx * step; a.y += a.hy * step; step = 0; }
    }
    return !a.route.length;
  }
  const onPath = (a, list, d1) => {
    const n = nearestOn(list, a.x, a.y);
    return { n, route: [n.pt, ...along(n.p, n.d, d1(n.p))] };
  };
  // cammina fino a target; se è lontano passa dalla strada più vicina (non attraversa i campi)
  function walkTo(a, target, speed) {
    if (Math.hypot(a.x - target[0], a.y - target[1]) < 0.08) { go(a, [target], speed); return; }
    const n = nearestOn(paths, a.x, a.y);
    if (n.dist > 0.03) { go(a, [target], speed); return; }
    const t = nearestOn([n.p], target[0], target[1]);
    go(a, [n.pt, ...along(n.p, n.d, t.d), target], speed);
  }
  const nearPiazza = () => {
    const ang = Math.random() * TAU, r = Math.sqrt(Math.random()) * 0.022;
    return [piazza[0] + Math.cos(ang) * r, piazza[1] + Math.sin(ang) * r];
  };

  function assignRoles(quotas, n, spread) {
    const limits = [];
    let total = 0;
    for (const role of ROLE_ORDER) {
      total += quotas[role];
      limits.push(total);
    }
    const marchers = [];
    const queued = [];
    const occupied = new Set();
    for (const a of agents) {
      const wasActive = a.active;
      a.active = a.i < n;
      if (!a.active) {
        a.group = null;
        a.slot = null;
        continue;
      }
      const role = ROLE_ORDER[limits.findIndex((limit) => a.rank < limit)] || 'home';
      if (!wasActive && a.alpha < 0.05) { a.x = a.home[0]; a.y = a.home[1]; }
      if (!wasActive || role !== a.role) {
        a.role = role; a.phase = null; a.route = []; a.wait = 0; a.group = null; a.slot = null;
      }
      if (role === 'protest' && !a.group) marchers.push(a);
      if (role === 'stuck') {
        if (a.slot) occupied.add(a.slot.index);
        else queued.push(a);
      }
    }
    // Chi cambia ruolo lascia il proprio gruppo, gli altri proseguono il percorso.
    groups = groups.filter((g) => {
      g.members = g.members.filter((a) => a.group === g);
      return g.members.length;
    });
    marchers.sort((a, b) => Math.hypot(a.x - O[0], a.y - O[1]) - Math.hypot(b.x - O[0], b.y - O[1]));
    for (let i = 0; i < marchers.length;) {
      const size = Math.min(marchers.length - i, 3 + Math.floor(Math.random() * 5));
      const members = marchers.slice(i, i + size);
      i += size;
      let mx = 0, my = 0;
      members.forEach((a) => { mx += a.x; my += a.y; });
      const n = nearestOn(dcPaths, mx / size, my / size);
      const end = n.p.points.at(-1);
      const base = Math.atan2(end[1] - O[1], end[0] - O[0]);
      const ang = base + (Math.random() - 0.5) * spread;
      const rad = dcR * 1.15 + rand(0.008, 0.03);
      const grp = { members, p: n.p, d: n.d, pos: [...n.pt], state: 'gather', t: 0,
        spot: [O[0] + Math.cos(ang) * rad, O[1] + Math.sin(ang) * rad] };
      members.forEach((a, k) => {
        const oa = (k / size) * TAU + Math.random(), orr = size > 1 ? rand(0.005, 0.0095) : 0;
        a.group = grp; a.off = [Math.cos(oa) * orr, Math.sin(oa) * orr];
      });
      groups.push(grp);
    }
    // coda sulla strada del cantiere: posti in fila nel tratto vicino al data center
    let index = 0;
    for (const a of queued) {
      while (occupied.has(index)) index++;
      const p = dcPaths[index % dcPaths.length];
      a.slot = { p, index, d: p.length - 0.03 - Math.floor(index / dcPaths.length) * 0.0085 - Math.random() * 0.002 };
      index++;
    }
  }

  // comportamento quando la tappa è finita
  function plan(a, dt) {
    switch (a.role) {
      case 'home': {
        if (Math.hypot(a.x - a.home[0], a.y - a.home[1]) > 0.002) walkTo(a, a.home, C.speed.stroll * 1.3);
        break;
      }
      case 'stroll': {
        if (a.wait > 0) { a.wait -= dt; break; }
        if (Math.random() < 0.12) { a.wait = rand(0.5, 3); break; } // si ferma a chiacchierare
        go(a, [nextStreet(a)], C.speed.stroll);
        break;
      }
      case 'visit': { // da solo, va a vedere cosa succede al cantiere e torna
        if (a.wait > 0) { a.wait -= dt; break; }
        if (a.phase === null || a.phase === 'stroll') {
          const { n, route } = onPath(a, dcPaths, (p) => p.length - 0.04);
          a.back = n; a.phase = 'go'; go(a, route, C.speed.stroll * 1.2);
        } else if (a.phase === 'go') {
          a.phase = 'look'; a.wait = rand(3, 7);
        } else if (a.phase === 'look') {
          a.phase = 'back';
          const p = a.back.p;
          go(a, [...along(p, p.length - 0.04, a.back.d), a.back.pt], C.speed.stroll);
        } else {
          a.phase = 'stroll'; a.wait = rand(4, 10);
          go(a, [nextStreet(a)], C.speed.stroll);
        }
        break;
      }
      case 'stuck': { // fermo in coda vicino al cantiere
        if (a.phase === null) {
          const { p, d } = a.slot;
          const n = nearestOn([p], a.x, a.y);
          a.phase = 'go'; go(a, [n.pt, ...along(p, n.d, d)], C.speed.march);
        } else if (Math.random() < dt * 0.15) { // ogni tanto avanza di poco
          go(a, [[a.x + a.hx * 0.0012, a.y + a.hy * 0.0012]], 0.006);
        }
        break;
      }
      case 'piazza': { // protesta sotto il Comune
        if (a.phase === null) { a.phase = 'go'; walkTo(a, nearPiazza(), C.speed.march); break; }
        if (a.wait > 0) { a.wait -= dt; break; }
        a.wait = rand(0.3, 2.5);
        go(a, [nearPiazza()], 0.007);
        break;
      }
      case 'leave': { // lascia il paese lungo una strada che esce dal comune
        if (a.wait > 0) { a.wait -= dt; break; }
        if (a.phase === null) {
          if (!exitPaths.length) { a.phase = 'out'; go(a, [[a.x + (a.x - town.town[0]) * 3, a.y + (a.y - town.town[1]) * 3]], C.speed.leave); break; }
          const { route } = onPath(a, exitPaths, () => 0);
          a.phase = 'out'; go(a, route, C.speed.leave);
        } else if (a.phase === 'out') {
          a.phase = 'gone';
        } else if (a.alpha < 0.02) { // se n'è andato: un'altra famiglia parte da casa
          a.home = pick(houses); a.x = a.home[0]; a.y = a.home[1]; a.phase = null; a.wait = rand(0, 3);
        }
        break;
      }
    }
  }

  function updateGroups(dt) {
    for (const g of groups) {
      g.t += dt;
      if (g.state === 'gather') {
        const ready = g.members.every((a) => Math.hypot(a.x - g.pos[0] - a.off[0], a.y - g.pos[1] - a.off[1]) < 0.006);
        if (ready || g.t > 7) g.state = 'march';
      } else if (g.state === 'march') {
        g.d += C.speed.march * dt;
        const stop = g.p.length - 0.02;
        if (g.d >= stop) { g.d = stop; g.state = 'approach'; }
        g.pos = pointAt(g.p, g.d);
      } else if (g.state === 'approach') {
        const dx = g.spot[0] - g.pos[0], dy = g.spot[1] - g.pos[1], L = Math.hypot(dx, dy), st = C.speed.march * dt;
        if (L <= st) { g.pos = [...g.spot]; g.state = 'rally'; } else { g.pos[0] += dx / L * st; g.pos[1] += dy / L * st; }
      }
    }
  }

  function moveMember(a, dt) {
    const g = a.group;
    let tx = g.pos[0] + a.off[0], ty = g.pos[1] + a.off[1];
    if (g.state === 'rally') { // davanti al sito: si muovono sul posto
      tx += Math.sin(time * 0.6 + a.ph) * 0.0025;
      ty += Math.cos(time * 0.45 + a.ph * 1.3) * 0.0025;
    }
    const dx = tx - a.x, dy = ty - a.y, L = Math.hypot(dx, dy);
    const st = C.speed.march * (L > 0.004 ? 1.5 : 1.05) * dt;
    if (L > 1e-6) { a.hx = dx / L; a.hy = dy / L; }
    if (L <= st) { a.x = tx; a.y = ty; } else { a.x += a.hx * st; a.y += a.hy * st; }
  }

  function targetSpike(a, profile) {
    let s = 0;
    const worried = clamp01((profile.worried - a.worry) / 0.04);
    if (a.role === 'home') s = worried * profile.spikeWorried * 0.7;
    else if (a.role === 'stroll') s = worried * profile.spikeWorried;
    else if (a.role === 'visit' || a.role === 'stuck') s = profile.spikeWorried;
    else s = profile.spikeProtest;
    s += profile.nearDC * clamp01(1 - (Math.hypot(a.x - O[0], a.y - O[1]) - dcR) / 0.12);
    return Math.min(1, s);
  }

  // s = posizione continua (0–3) · vis = visibilità dell'ambito (0–1)
  mesh.userData.update = (dt, s, vis) => {
    mesh.visible = vis > 0.001;
    if (!mesh.visible) return;
    const still = dt === 0;
    time += dt;
    const lo = Math.floor(s);
    const hi = Math.min(lo + 1, 3);
    const t = s - lo;
    const blend = (a, b) => a + (b - a) * t;
    const value = (values) => blend(values[lo], values[hi]);
    const count = value(C.count);
    const quotas = Object.fromEntries(ROLE_ORDER.map((role) =>
      [role, blend(C.roles[lo][role] || 0, C.roles[hi][role] || 0)]));
    assignRoles(quotas, count, value(C.dcSpread));
    if (!initialized) {
      initialized = true;
      agents.forEach((a) => {
        if (a.role === 'stroll') { const st = pick(streets); a.x = st[0]; a.y = st[1]; }
      });
    }
    const profile = {
      worried: value(C.worried), spikeWorried: value(C.spikeWorried),
      spikeProtest: value(C.spikeProtest), nearDC: C.nearDC * clamp01(s),
    };
    updateGroups(dt);
    const shown = count * clamp01(vis);
    let k = 0;
    for (const a of agents) {
      if (!a.active && a.alpha <= 0.001) continue;
      if (!still) {
        if (a.group) moveMember(a, dt);
        else if (move(a, dt) && a.active) plan(a, dt);
      }

      // opacità: compare/scompare; chi lascia il paese svanisce verso la fine della strada
      let goal = clamp01(shown - a.i);
      if (a.role === 'leave' && a.active) {
        if (a.phase === 'gone') goal = 0;
        else if (a.phase === 'out' && a.route.length === 1) goal = Math.min(goal, clamp01(Math.hypot(a.x - a.route[0][0], a.y - a.route[0][1]) / 0.06));
        else if (a.wait > 0) goal = 0;
      }
      a.alpha += (goal - a.alpha) * (still ? 1 : Math.min(1, dt * 2.5));
      a.spike += (targetSpike(a, profile) - a.spike) * (still ? 1 : Math.min(1, dt * 1.2));
      if (a.alpha < 0.01) continue;

      // vibrazione (cresce con le punte) e leggero movimento sul posto per chi è in casa
      const amp = C.vibration * a.spike ** 2;
      let u = a.x + amp * Math.sin(time * 47 + a.ph);
      let v = a.y + amp * Math.cos(time * 43 + a.ph * 1.7);
      if (a.role === 'home' && !a.route.length) {
        u += Math.sin(time * 0.9 + a.ph) * 0.0011;
        v += Math.cos(time * 0.7 + a.ph * 1.4) * 0.0011;
      }
      mesh.userData.put(k++, u, v, a.spike, a.alpha, a.rot);
    }
    mesh.userData.commit(k);
  };
  return mesh;
}
