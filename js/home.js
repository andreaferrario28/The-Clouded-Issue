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

// Reticolo invisibile: ogni micro-geometria occupa una cella, centrata e dritta.
const gridCell = 11;                 // lato della cella (px)
const particleSize = 8;              // lato della micro-geometria (px)
const trailLifetime = 850;           // durata di un elemento della scia (ms)
const trailLength = gridCell * 26;   // lunghezza della scia fino alla punta (px)
const trailRadius = gridCell * 1.6;  // metà della larghezza della scia (px)
const waveCells = 180;               // ampiezza dell'onda al clic (celle)
const waveDuration = 750;            // tempo per espandersi del tutto (ms); prima ~1400
const waveLifetime = 480;            // durata di un elemento dell'onda (ms)
const waveNeighbors = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
  [-1, -1], [-1, 1], [1, -1], [1, 1],
];
const maxParticles = 1000;

const particles = new Map();
let effects = [];
let lastSample = null;
let activeTouch = null;
let lastPressType = null;
let waves = [];
let waveFrame = 0;

function resetTrail() {
  lastSample = null;
  trail.replaceChildren();
  particles.clear();
  waves = [];
  cancelAnimationFrame(waveFrame);
  waveFrame = 0;

  if (canAnimate.matches && effects.length === 0) {
    effects = microgeometryFiles.map((file) => {
      const image = new Image();
      image.alt = '';
      image.src = `Assets/micro-geometry/${encodeURIComponent(file)}`;
      return image;
    });
  }
}

function removeParticle(cell) {
  const particle = particles.get(cell);
  if (!particle) return;
  particle.element.remove();
  particles.delete(cell);
}

function addParticle(column, row, { lifetime, scale = 1, wave = false, edge = 0 }) {
  const cell = `${column},${row}`;
  if (particles.has(cell)) {
    // L'onda rinnova la cella; la scia non sovrascrive.
    if (!wave) return;
    removeParticle(cell);
  }

  const effect = effects[Math.floor(Math.random() * effects.length)];
  if (!effect?.naturalWidth) return;
  if (particles.size >= maxParticles) removeParticle(particles.keys().next().value);

  const element = effect.cloneNode();
  const particle = { element, x: (column + 0.5) * gridCell, y: (row + 0.5) * gridCell, wave, edge };
  element.className = 'home-particle';
  element.style.left = `${particle.x}px`;
  element.style.top = `${particle.y}px`;
  element.style.setProperty('--particle-size', `${particleSize * scale}px`);
  element.style.setProperty('--particle-lifetime', `${lifetime}ms`);
  element.addEventListener('animationend', () => {
    element.remove();
    if (particles.get(cell) === particle) particles.delete(cell);
  }, { once: true });

  particles.set(cell, particle);
  trail.append(element);
}

// Pennello largo qualche cella: al centro pieno, sui bordi più rado.
// I bordi vivono meno del centro, così la coda si assottiglia a punta.
function emitTrailSample(x, y) {
  const firstColumn = Math.floor((x - trailRadius) / gridCell);
  const lastColumn = Math.floor((x + trailRadius) / gridCell);
  const firstRow = Math.floor((y - trailRadius) / gridCell);
  const lastRow = Math.floor((y + trailRadius) / gridCell);
  for (let row = firstRow; row <= lastRow; row++) {
    for (let column = firstColumn; column <= lastColumn; column++) {
      const edge = Math.hypot((column + 0.5) * gridCell - x, (row + 0.5) * gridCell - y) / trailRadius;
      if (edge > 1 || (edge > 0.6 && Math.random() < 0.45)) continue;
      addParticle(column, row, { edge, lifetime: trailLifetime * (1 - edge * 0.8) });
    }
  }
}

function samplePointer(event) {
  const { left, top } = trail.getBoundingClientRect();
  const x = event.clientX - left;
  const y = event.clientY - top;
  if (!lastSample) {
    lastSample = { x, y };
    emitTrailSample(x, y);
  } else {
    // Passo più corto della cella, così la scia non salta caselle.
    const step = gridCell * 0.7;
    const dx = x - lastSample.x;
    const dy = y - lastSample.y;
    const distance = Math.hypot(dx, dy);
    const steps = Math.floor(distance / step);
    if (steps) {
      const stepX = (dx / distance) * step;
      const stepY = (dy / distance) * step;
      for (let i = Math.max(1, steps - 60); i <= steps; i++) {
        emitTrailSample(lastSample.x + stepX * i, lastSample.y + stepY * i);
      }
      lastSample = { x: lastSample.x + stepX * steps, y: lastSample.y + stepY * steps };
    }
  }

  // Coda a serpente: più ci si allontana dal cursore, più la scia si stringe
  // (restano solo le celle vicine alla linea centrale) fino alla punta.
  for (const [cell, particle] of particles) {
    if (particle.wave) continue;
    const along = Math.hypot(particle.x - x, particle.y - y) / trailLength;
    if (particle.edge > 1 - along) removeParticle(cell);
  }
}

// Onda d'urto: una macchia irregolare che cresce tra celle adiacenti,
// con zone veloci e zone più dense.
function spreadWave(column, row, maxColumn, maxRow) {
  const pending = [{ column, row, time: 0 }];
  const visited = new Set([`${column},${row}`]);
  const cells = [];
  const direction = Math.random() * Math.PI * 2;
  const phase = Math.random() * Math.PI * 2;

  while (pending.length && cells.length < waveCells) {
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
      const texture = Math.sin((x - column) * 0.6 + phase) * Math.cos((y - row) * 0.54);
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
      const distance = Math.min(3, Math.hypot(cell.column - wave.column, cell.row - wave.row) / 4);
      addParticle(cell.column, cell.row, {
        wave: true,
        scale: 1 - distance * 0.12,
        lifetime: waveLifetime + Math.random() * 100 - distance * 35,
      });
    }
  }
  waves = waves.filter(wave => wave.next < wave.cells.length);
  waveFrame = waves.length ? requestAnimationFrame(drawWaves) : 0;
}

homePage.addEventListener('click', (event) => {
  if (!canAnimate.matches || !event.detail || (lastPressType || event.pointerType) !== 'mouse' ||
      event.target.closest('.home-preview, a, button')) return;
  const { left, top, width, height } = trail.getBoundingClientRect();
  const column = Math.floor((event.clientX - left) / gridCell);
  const row = Math.floor((event.clientY - top) / gridCell);
  const cells = spreadWave(column, row, Math.ceil(width / gridCell), Math.ceil(height / gridCell));
  const duration = waveDuration + Math.random() * waveDuration * 0.25;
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

// Logo animato: i video "logo intro" sono l'animazione originale tagliata da
// 3,9 s a 6,6 s, cioè partono con le outlines già costruite (primo fotogramma)
// e mostrano solo il riempimento rosso. Il video si ferma a logo completo.
const logoVideo = homePage.querySelector('.home-logo');
const logoHoldTime = 2.5;
// Velocità di riproduzione del logo (1 = velocità originale del video).
const logoPlaybackRate = 1.6;
// Le finestrelle compaiono a intermittenza, sfasate tra loro, mentre nel logo
// lampeggiano i triangolini (da ~0,4 s a ~2,2 s del video).
const previewRevealTime = 0.4;
const previewRevealSpread = 600;     // ritardo massimo tra la prima e l'ultima finestrella (ms)
let previewsRevealed = false;

function revealPreviews() {
  if (previewsRevealed) return;
  previewsRevealed = true;
  for (const card of previewCards) {
    if (!canAnimate.matches) {
      card.classList.remove('is-hidden');
      continue;
    }
    setTimeout(() => {
      card.addEventListener('animationend', function done(event) {
        if (event.target !== card) return;
        card.classList.remove('is-flickering');
        card.removeEventListener('animationend', done);
      });
      card.classList.add('is-flickering');
      card.classList.remove('is-hidden');
    }, Math.random() * previewRevealSpread);
  }
}

if (canAnimate.matches) {
  for (const card of previewCards) card.classList.add('is-hidden');
  // Se il video tarda a caricarsi, le finestrelle non restano nascoste.
  setTimeout(revealPreviews, 4000);
}
const logoSources = {
  // Safari (e tutti i browser su iOS) mostra la trasparenza solo nell'HEVC.
  hevc: { src: 'Assets/logo/logo%20intro.mov', type: 'video/mp4; codecs="hvc1"' },
  // Chrome, Firefox, Edge: VP9 con alfa. 4K su schermi grandi, 720p su quelli piccoli.
  webm: { src: 'Assets/logo/logo%20intro.webm', type: 'video/webm; codecs="vp9"' },
  webmSmall: { src: 'Assets/logo/logo%20intro%20leggera.webm', type: 'video/webm; codecs="vp9"' },
};

function chooseLogoSource() {
  if (navigator.vendor.startsWith('Apple')) return logoSources.hevc;
  const smallScreen = window.matchMedia('(max-width: 720px), (max-height: 580px)').matches;
  return smallScreen ? logoSources.webmSmall : logoSources.webm;
}

function showStaticLogo() {
  logoVideo?.remove();
  homeTitle.classList.add('is-static');
  setTimeout(revealPreviews, 300);
}

// Se il browser riproduce il video ma ignora il canale alfa, il primo
// fotogramma (vuoto) risulta opaco: in quel caso si usa l'immagine statica.
function videoHasAlpha(video) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(video, 0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[3] < 255;
  } catch {
    // Canvas non leggibile (es. pagina aperta da file://): ci si fida della scelta del formato.
    return true;
  }
}

function stopAtLogo() {
  if (logoVideo.currentTime >= previewRevealTime) revealPreviews();
  if (logoVideo.currentTime < logoHoldTime && !logoVideo.ended) return false;
  logoVideo.pause();
  if (Math.abs(logoVideo.currentTime - logoHoldTime) > 0.05) logoVideo.currentTime = logoHoldTime;
  return true;
}

function holdLogo() {
  if (stopAtLogo()) return;
  if (logoVideo.requestVideoFrameCallback) logoVideo.requestVideoFrameCallback(holdLogo);
  else requestAnimationFrame(holdLogo);
}

const logoSource = logoVideo && chooseLogoSource();

if (!logoVideo || !canAnimate.matches || !logoVideo.canPlayType(logoSource.type)) {
  showStaticLogo();
} else {
  logoVideo.addEventListener('error', showStaticLogo);
  // Rete di sicurezza se i frame non vengono notificati (es. scheda in background).
  logoVideo.addEventListener('timeupdate', stopAtLogo);
  logoVideo.addEventListener('ended', stopAtLogo);
  logoVideo.addEventListener('loadeddata', () => {
    if (!videoHasAlpha(logoVideo)) {
      showStaticLogo();
      return;
    }
    // Il primo fotogramma (outlines complete) compare subito, poi parte il rosso.
    logoVideo.classList.add('is-ready');
    logoVideo.defaultPlaybackRate = logoVideo.playbackRate = logoPlaybackRate;
    logoVideo.play().then(holdLogo).catch(showStaticLogo);
  }, { once: true });
  logoVideo.src = logoSource.src;
}
