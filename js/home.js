const homePage = document.querySelector('.home-page');
const trail = homePage.querySelector('.home-trail');
const canAnimate = window.matchMedia('(prefers-reduced-motion: no-preference)');
const stage = homePage.querySelector('.home-stage');
const scenarioPreview = stage.querySelector('[data-scenario-preview]');
const scenarioFrame = scenarioPreview.querySelector('iframe');
let movingPreview = null;

const microgeometryFiles = [
  'brownfield.svg',
  'calore.svg',
  'civili incazzati.svg',
  'civili preoccuapati.svg',
  'civili.svg',
  'edificio1.svg',
  'edificio2.svg',
  'edificio3.svg',
  'emissione.svg',
  'falda.svg',
  'fauna e flora.svg',
  'greenfield.svg',
  'lavoro.svg',
  'rumore.svg',
  'traliccio.svg',
  'valore immobiliare.svg',
];

const particles = new Map();
const maxParticles = 180;
const waveNeighbors = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
  [-1, -1], [-1, 1], [1, -1], [1, 1],
];
let effects = [];
let lastSample = null;
let activeTouch = null;
let lastPressType = null;
let cellSize = 12;
let trailCellSize = 8;
let waves = [];
let waveFrame = 0;

function resetTrail() {
  lastSample = null;
  trail.replaceChildren();
  particles.clear();
  waves = [];
  cancelAnimationFrame(waveFrame);
  waveFrame = 0;
  cellSize = 12 * Math.min(1.2, Math.max(0.7, trail.clientWidth / 974));
  trailCellSize = cellSize * 2 / 3;

  if (canAnimate.matches && effects.length === 0) {
    effects = microgeometryFiles.map((file) => {
      const image = new Image();
      image.alt = '';
      image.src = `Assets/micro-geometry/${encodeURIComponent(file)}`;
      return image;
    });
  }
}

function addParticle(column, row, distanceFromCenter, extraLifetime = 0) {
  const wave = extraLifetime > 0;
  const cell = `${wave ? 'wave' : 'trail'}:${column},${row}`;
  if (particles.has(cell)) return;

  const effect = effects[Math.floor(Math.random() * effects.length)];
  if (!effect?.naturalWidth) return;

  if (particles.size >= maxParticles) {
    const [oldestCell, oldestParticle] = particles.entries().next().value;
    oldestParticle.element.remove();
    particles.delete(oldestCell);
  }

  const element = effect.cloneNode();
  const spacing = wave ? cellSize : trailCellSize;
  const particle = { element, x: column * spacing, y: row * spacing, wave };
  const size = cellSize * (wave ? 1 : 0.88) * (0.75 + Math.random() * 0.25 - distanceFromCenter * 0.12);
  const lifetime = (wave ? 240 + extraLifetime : 740) + Math.random() * 100 - distanceFromCenter * 35;

  element.className = 'home-particle';
  element.style.left = `${particle.x}px`;
  element.style.top = `${particle.y}px`;
  element.style.setProperty('--particle-size', `${size}px`);
  element.style.setProperty('--particle-lifetime', `${lifetime}ms`);
  element.addEventListener('animationend', () => {
    element.remove();
    if (particles.get(cell) === particle) particles.delete(cell);
  }, { once: true });

  particles.set(cell, particle);
  trail.append(element);
}

function emitTrailSample(x, y, horizontal, atPointer = false) {
  const column = Math.round(x / trailCellSize);
  const row = Math.round(y / trailCellSize);
  addParticle(column, row, 0);
  if (!atPointer || Math.random() > 0.65) return;
  const side = Math.random() < 0.5 ? -1 : 1;
  addParticle(column + (horizontal ? 0 : side), row + (horizontal ? side : 0), 1);
}

function samplePointer(event) {
  const { left, top } = trail.getBoundingClientRect();
  const x = event.clientX - left;
  const y = event.clientY - top;
  if (!lastSample) {
    lastSample = { x, y };
    emitTrailSample(x, y, true);
  } else {
    const dx = x - lastSample.x;
    const dy = y - lastSample.y;
    const distance = Math.hypot(dx, dy);
    const steps = Math.floor(distance / trailCellSize);
    if (steps) {
      const horizontal = Math.abs(dx) >= Math.abs(dy);
      const stepX = (dx / distance) * trailCellSize;
      const stepY = (dy / distance) * trailCellSize;

      for (let step = Math.max(1, steps - 5); step <= steps; step++) {
        emitTrailSample(lastSample.x + stepX * step, lastSample.y + stepY * step, horizontal, step === steps);
      }
      lastSample = { x: lastSample.x + stepX * steps, y: lastSample.y + stepY * steps };
    }
  }

  for (const [cell, particle] of particles) {
    if (particle.wave || Math.hypot(particle.x - x, particle.y - y) <= cellSize * 3.35) continue;
    particle.element.remove();
    particles.delete(cell);
  }
}

function spreadWave(column, row, maxColumn, maxRow) {
  const pending = [{ column, row, time: 0 }];
  const visited = new Set([`${column},${row}`]);
  const cells = [];
  const direction = Math.random() * Math.PI * 2;
  const phase = Math.random() * Math.PI * 2;

  // La macchia cresce tra celle adiacenti, con zone veloci e zone più dense.
  while (pending.length && cells.length < 135) {
    pending.sort((a, b) => a.time - b.time);
    const cell = pending.shift();
    cells.push(cell);

    for (const [dx, dy] of waveNeighbors) {
      const x = cell.column + dx;
      const y = cell.row + dy;
      if (x < 0 || y < 0 || x > maxColumn || y > maxRow) continue;
      const key = `${x},${y}`;
      if (visited.has(key)) continue;
      visited.add(key);

      const angle = Math.atan2(y - row, x - column);
      const lobes = Math.cos(angle - direction) * 0.26 + Math.cos(3 * (angle - direction)) * 0.3;
      const texture = Math.sin((x - column) * 0.8 + phase) * Math.cos((y - row) * 0.72);
      const delay = Math.hypot(dx, dy) * Math.max(30, 150 - lobes * 160 + texture * 62 + Math.random() * 120);
      pending.push({ column: x, row: y, time: cell.time + delay });
    }
  }
  return cells;
}

function drawWaves(now) {
  for (const wave of waves) {
    while (wave.next < wave.cells.length && wave.cells[wave.next].time * wave.scale <= now - wave.start) {
      const cell = wave.cells[wave.next++];
      const distance = Math.hypot(cell.column - wave.column, cell.row - wave.row);
      addParticle(cell.column, cell.row, Math.min(3, distance / 3), 450);
    }
  }
  waves = waves.filter(wave => wave.next < wave.cells.length);
  waveFrame = waves.length ? requestAnimationFrame(drawWaves) : 0;
}

homePage.addEventListener('click', (event) => {
  if (!canAnimate.matches || !event.detail || (lastPressType || event.pointerType) !== 'mouse' ||
      event.target.closest('.home-preview, a, button')) return;
  const { left, top, width, height } = trail.getBoundingClientRect();
  const column = Math.round((event.clientX - left) / cellSize);
  const row = Math.round((event.clientY - top) / cellSize);
  const cells = spreadWave(column, row, Math.ceil(width / cellSize), Math.ceil(height / cellSize));
  const duration = 1400 + Math.random() * 350;
  const scale = duration / Math.max(1, cells.at(-1).time);
  if (waves.length === 2) waves.shift();
  waves.push({ cells, column, row, scale, start: performance.now(), next: 0 });
  if (!waveFrame) waveFrame = requestAnimationFrame(drawWaves);
});

homePage.addEventListener('pointerdown', (event) => {
  if (event.isPrimary) lastPressType = event.pointerType;
  if (!canAnimate.matches || event.pointerType !== 'touch' || !event.isPrimary ||
      event.target.closest('a, button')) return;
  activeTouch = event.pointerId;
  lastSample = null;
  homePage.setPointerCapture(event.pointerId);
  samplePointer(event);
});

homePage.addEventListener('pointermove', (event) => {
  if (movingPreview || !canAnimate.matches) return;
  const movingTouch = event.pointerId === activeTouch;
  const movingMouse = activeTouch === null && event.pointerType === 'mouse';
  if (movingTouch || movingMouse) samplePointer(event);
});

function endTouch(event) {
  if (event.pointerId !== activeTouch) return;
  activeTouch = null;
  lastSample = null;
}

homePage.addEventListener('pointerup', endTouch);
homePage.addEventListener('pointercancel', endTouch);
homePage.addEventListener('lostpointercapture', endTouch);

homePage.addEventListener('pointerleave', () => {
  if (activeTouch === null) lastSample = null;
});
window.addEventListener('resize', resetTrail);
canAnimate.addEventListener('change', resetTrail);
resetTrail();

let scenarioHovered = false;
let scenarioFocused = false;
function syncScenarioPreview() {
  scenarioFrame.contentDocument?.dispatchEvent(new CustomEvent('scenario-preview-spread', {
    detail: scenarioHovered || scenarioFocused,
  }));
}

scenarioFrame.addEventListener('load', syncScenarioPreview);
scenarioPreview.addEventListener('pointerenter', event => {
  if (event.pointerType === 'touch') return;
  scenarioHovered = true;
  syncScenarioPreview();
});
scenarioPreview.addEventListener('pointerleave', () => {
  scenarioHovered = false;
  syncScenarioPreview();
});
scenarioPreview.addEventListener('focusin', event => {
  scenarioFocused = event.target.matches(':focus-visible');
  syncScenarioPreview();
});
scenarioPreview.addEventListener('focusout', () => {
  scenarioFocused = false;
  syncScenarioPreview();
});

let topPreview = 0;
const previewCards = [...stage.querySelectorAll('.home-preview')];
const homeTitle = stage.querySelector('.home-title');
const previewObserver = new ResizeObserver(entries => {
  for (const { target } of entries) {
    const frame = target.querySelector('.home-preview-frame');
    const scale = target.clientWidth / frame.offsetWidth;
    frame.style.setProperty('--preview-scale', scale);
  }
});

for (const [index, card] of previewCards.entries()) {
  const link = card.querySelector('.home-preview-label');
  const box = card.querySelector('.home-preview-window');
  const obstacles = [homeTitle, ...previewCards.filter(other => other !== card)];
  let offsetX = 0;
  let offsetY = 0;
  let press = null;
  let ignoreClick = false;
  let pauseUntil = 0;

  function moveCard(x, y, keepClear = false) {
    const bounds = stage.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const left = cardRect.left - offsetX;
    const top = cardRect.top - offsetY;
    const nextX = Math.max(bounds.left - left, Math.min(bounds.right - left - cardRect.width, x));
    const nextY = Math.max(bounds.top - top, Math.min(bounds.bottom - top - cardRect.height, y));
    if (keepClear && Math.hypot(nextX - offsetX, nextY - offsetY) < 12) return false;
    const nextLeft = left + nextX;
    const nextTop = top + nextY;
    if (keepClear && obstacles.some(element => {
      const rect = element.getBoundingClientRect();
      const insetX = element === homeTitle ? rect.width * 0.28 : 0;
      const insetY = element === homeTitle ? rect.height * 0.16 : 0;
      return nextLeft < rect.right - insetX + 6 && nextLeft + cardRect.width > rect.left + insetX - 6 &&
        nextTop < rect.bottom - insetY + 6 && nextTop + cardRect.height > rect.top + insetY - 6;
    })) return false;

    offsetX = nextX;
    offsetY = nextY;
    card.style.translate = `${offsetX}px ${offsetY}px`;
    return true;
  }

  function hop() {
    if (canAnimate.matches && !document.hidden && !movingPreview && !press &&
        performance.now() >= pauseUntil && !card.matches(':hover, :focus-within')) {
      const distance = (1 + Math.floor(Math.random() * 3)) * 24;
      const step = Math.random() < 0.5 ? -distance : distance;
      const horizontal = Math.random() < 0.5;
      const dx = horizontal ? step : 0;
      const dy = horizontal ? 0 : step;
      for (const [x, y] of [[dx, dy], [dy, dx], [-dx, -dy], [-dy, -dx]]) {
        if (moveCard(offsetX + x, offsetY + y, true)) break;
      }
    }
    setTimeout(hop, 950 + Math.random() * 1900);
  }

  card.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    ignoreClick = false;
    const bounds = stage.getBoundingClientRect();
    press = { id: event.pointerId, x: event.clientX - bounds.left, y: event.clientY - bounds.top, offsetX, offsetY };
    link.setPointerCapture(event.pointerId);
  });

  card.addEventListener('pointermove', event => {
    if (press?.id !== event.pointerId || !event.buttons) return;
    const bounds = stage.getBoundingClientRect();
    const dx = event.clientX - bounds.left - press.x;
    const dy = event.clientY - bounds.top - press.y;
    if (movingPreview !== card) {
      if (Math.hypot(dx, dy) < 5) return;
      card.setPointerCapture(event.pointerId);
      movingPreview = card;
      ignoreClick = true;
      lastSample = null;
      card.style.zIndex = ++topPreview;
      card.classList.add('is-dragging');
    }
    moveCard(press.offsetX + dx, press.offsetY + dy);
  });

  function stopMoving(event) {
    if (press?.id !== event.pointerId) return;
    if (event.type === 'lostpointercapture' && event.target !== card) return;
    press = null;
    if (movingPreview === card) {
      movingPreview = null;
      pauseUntil = performance.now() + 4500;
    }
    card.classList.remove('is-dragging');
  }

  card.addEventListener('pointerup', stopMoving);
  card.addEventListener('pointercancel', stopMoving);
  card.addEventListener('lostpointercapture', stopMoving);
  link.addEventListener('click', event => {
    if (ignoreClick && event.detail) event.preventDefault();
    ignoreClick = false;
  });
  link.addEventListener('keydown', event => {
    const arrows = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] };
    if (!event.shiftKey || !Object.hasOwn(arrows, event.key)) return;
    event.preventDefault();
    const [dx, dy] = arrows[event.key];
    card.style.zIndex = ++topPreview;
    moveCard(offsetX + dx, offsetY + dy);
  });
  window.addEventListener('resize', () => moveCard(offsetX, offsetY));
  previewObserver.observe(box);
  const initialX = (14 + Math.random() * 22) * (Math.random() < 0.5 ? -1 : 1);
  const initialY = (12 + Math.random() * 24) * (Math.random() < 0.5 ? -1 : 1);
  const outwardX = (36 + Math.random() * 9) * (index % 2 ? 1 : -1);
  for (const [x, y] of [[initialX, initialY], [initialX, 0], [-initialX, 0],
    [0, initialY], [0, -initialY], [outwardX, 0]]) {
    if (moveCard(x, y, true)) break;
  }
  setTimeout(hop, 1100 + Math.random() * 2100);
}
