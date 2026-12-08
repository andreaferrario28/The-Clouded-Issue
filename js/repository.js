document.addEventListener('DOMContentLoaded', () => {
  const cloud = document.getElementById('repoCloud');
  if (!cloud) return;
  const isPreview = document.documentElement.classList.contains('is-home-preview');

  const form = document.getElementById('repoFilters');
  const search = document.getElementById('repoSearch');
  const filterKind = document.getElementById('repoFilterKind');
  const filterValue = document.getElementById('repoFilterValue');
  const filterChoice = document.getElementById('repoFilterChoice');
  const filterLabel = document.getElementById('repoFilterLabel');
  const reset = document.getElementById('repoReset');
  const legendButtons = [...document.querySelectorAll('#repoLegend button')];
  const kindLabels = new Map(legendButtons.map(button => [button.dataset.kind, button.textContent.trim()]));
  const mutedKinds = new Set();
  const count = document.getElementById('repoCount');
  const message = document.getElementById('repoMessage');
  const viewport = document.getElementById('repoViewport');
  const tools = form.closest('.repo-tools');
  const toolbar = tools.parentElement;
  const extent = document.getElementById('repoExtent');
  const world = document.getElementById('repoWorld');
  const branch = document.getElementById('repoBranch');
  const closeButton = document.getElementById('repoBranchClose');
  const title = document.getElementById('repoBranchTitle');
  const documents = document.getElementById('repoDocuments');
  const mapControls = document.getElementById('repoMapControls');
  const zoomOut = document.getElementById('repoZoomOut');
  const zoomIn = document.getElementById('repoZoomIn');
  const zoomValue = document.getElementById('repoZoomValue');
  const fit = document.getElementById('repoFit');
  const canvas = world.querySelector('.repo-connections');
  const context = canvas.getContext('2d');
  const accent = getComputedStyle(world).getPropertyValue('--accent').trim();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const traceDuration = 650;

  const keywords = [
    { key: 'calore', cluster: 'health', label: 'Isole di calore', effect: 'Calore' },
    { key: 'territorio', cluster: 'territory', label: 'Territorio' },
    { key: 'trasparenza', cluster: 'territory', label: 'Trasparenza' },
    { key: 'falda', cluster: 'environment', label: 'Falda', effect: 'Acqua e falde' },
    { key: 'via', cluster: 'territory', label: 'Valutazione ambientale' },
    { key: 'emissioni', cluster: 'health', label: 'Emissioni', effect: 'Emissioni' },
    { key: 'lavoro', cluster: 'infrastructure', label: 'Posti di lavoro', effect: 'Lavoro ed economia' },
    { key: 'areeverdi', cluster: 'environment', label: 'Aree verdi', effect: 'Flora e fauna' },
    { key: 'suolo', cluster: 'environment', label: 'Suolo agricolo', effect: 'Uso del suolo' },
    { key: 'salute', cluster: 'health', label: 'Salute', effect: 'Salute e vivibilità' },
    { key: 'comitati', cluster: 'territory', label: 'Comitati locali' },
    { key: 'compensazioni', cluster: 'environment', label: 'Compensazioni', effect: 'Uso del suolo' },
    { key: 'acqua', cluster: 'environment', label: 'Risorse idriche', effect: 'Acqua e falde' },
    { key: 'energia', cluster: 'infrastructure', label: 'Energia', effect: 'Energia e rete elettrica' },
    { key: 'cloud', cluster: 'infrastructure', label: 'Infrastrutture digitali' },
    { key: 'rumore', cluster: 'health', label: 'Rumore', effect: 'Rumore' },
    { key: 'brownfield', cluster: 'environment', label: 'Riuso delle aree dismesse', effect: 'Uso del suolo' },
  ].map(word => ({ ...word, kind: word.effect ? 'effect' : 'topic' }));

  const normalize = value => value.toLocaleLowerCase('it').normalize('NFD').replace(/\p{Diacritic}/gu, '');
  const categories = {
    documento_apto_mase: 'Documenti di progetto e atti ambientali',
    normativa: 'Normativa',
    mappa_dati: 'Mappe, portali e dati',
    youtube: 'Video',
    giornale: 'Giornali e approfondimenti',
    ricerca_report: 'Ricerche e report',
    comitato_social: 'Comitati e mobilitazione',
    libro_saggio: 'Libri e saggi',
  };
  const accessLabels = {
    link_diretto: 'Link diretto',
    portale_ricerca: 'Ricerca tramite portale',
    solo_riferimento_locale: 'Solo riferimento locale',
  };
  const keywordClusters = new Map([
    ...keywords.map(word => [word.label, word.cluster]),
    ['Data center', 'infrastructure'],
  ]);
  const archive = window.CLOUDED_SOURCES.map(record => ({
    ...record,
    index: normalize([
      record.titolo, record.sintesi, record.fonte, record.divulgatore, record.formato,
      record.territorio, categories[record.categoria], ...record.parametri, record.nota_accesso,
    ].join(' ')),
  }));

  const filters = {
    effect: { label: 'Parametro ambientale', values: keywords.flatMap(word => word.effect ? [word.effect] : []) },
    category: { label: 'Categoria', field: 'categoria' },
    territory: { label: 'Territorio', field: 'territorio' },
    content: { label: 'Tipo di contenuto', field: 'formato' },
    publisher: { label: 'Autore, ente o testata', field: 'divulgatore' },
  };
  const optionLabel = (filter, value) => filter.field === 'categoria' ? categories[value] : value;
  for (const filter of Object.values(filters)) {
    const values = filter.values ?? archive.map(record => record[filter.field]);
    filter.values = [...new Set(values)].sort((a, b) => optionLabel(filter, a).localeCompare(optionLabel(filter, b), 'it'));
  }

  const featuredPublishers = new Map([
    ['Regione Lombardia', 'territory'],
    ['Rete Stop Data Center', 'territory'],
    ['ARPA Lombardia', 'environment'],
    ['Politecnico di Milano', 'infrastructure'],
    ['Il Giorno', 'health'],
    ['La Provincia Pavese', 'infrastructure'],
  ]);

  function recordCluster(record) {
    return keywordClusters.get(record.parametri[0]) ?? 'territory';
  }

  function updateFilterOptions() {
    const filter = filters[filterKind.value];
    filterChoice.hidden = !filter;
    filterLabel.textContent = filter?.label ?? '';
    const options = filter ? filter.values.map(value => new Option(optionLabel(filter, value), value)) : [];
    filterValue.replaceChildren(new Option('Tutti', ''), ...options);
  }

  let cloudNodes = [];
  let connections = [];
  let opener = null;
  let traceStart = null;
  let activeSource = null;
  let zoom = 1;
  let drag = null;
  let animationFrame = 0;
  let settlingFrames = 0;
  let mapWidth = 0;
  let mapHeight = 0;
  const movedNodes = new Map();

  function makeSourceNode(record, expanded) {
    const row = document.createElement('li');
    const button = document.createElement('button');
    const heading = document.createElement('h3');
    const summary = document.createElement('div');
    const description = document.createElement('p');
    const facts = document.createElement('dl');

    button.type = 'button';
    button.className = 'repo-source-node';
    button.textContent = record.titolo;
    button.setAttribute('aria-expanded', String(expanded));
    summary.id = `repo-source-${record.id}`;
    summary.hidden = !expanded;
    summary.className = 'repo-source-summary';
    button.setAttribute('aria-controls', summary.id);
    heading.append(button);

    description.textContent = record.sintesi;
    facts.className = 'record-facts';
    const metadata = [
      ['Categoria', categories[record.categoria]],
      ['Formato', record.formato],
      ['Territorio', record.territorio],
      ['Autore, ente o testata', record.divulgatore],
      ['Fonte', record.fonte !== record.divulgatore ? record.fonte : null],
      ['Accesso', accessLabels[record.stato_accesso]],
    ];
    for (const [label, text] of metadata) {
      if (!text) continue;
      const pair = document.createElement('div');
      const term = document.createElement('dt');
      const value = document.createElement('dd');
      term.textContent = label;
      value.textContent = text;
      pair.append(term, value);
      facts.append(pair);
    }
    summary.append(description, facts);
    if (record.nota_accesso) {
      const note = document.createElement('p');
      note.className = 'repo-access-note';
      note.textContent = record.nota_accesso;
      summary.append(note);
    }
    const url = record.url ?? record.url_portale;
    if (url) {
      const link = document.createElement('a');
      link.className = 'repo-link btn btn-outline';
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = record.stato_accesso === 'portale_ricerca' ? 'Apri portale ↗' : 'Apri fonte ↗';
      summary.append(link);
    }
    if (expanded) activeSource = { button, summary };

    button.addEventListener('click', () => {
      const wasOpen = activeSource?.button === button;
      closeSource();
      if (!wasOpen) {
        activeSource = { button, summary };
        button.setAttribute('aria-expanded', 'true');
        summary.hidden = false;
      }
      if (!wasOpen) revealInToolbar(button, summary);
    });
    row.append(heading, summary);
    return row;
  }

  function closeSource() {
    if (!activeSource) return;
    activeSource.button.setAttribute('aria-expanded', 'false');
    activeSource.summary.hidden = true;
    activeSource = null;
  }

  function revealInset(area) {
    const panel = toolbar.getBoundingClientRect();
    return panel.width > area.width - 80 ? Math.max(24, panel.bottom - area.top + 12) : 24;
  }

  function revealInToolbar(element, end = element) {
    const scroller = getComputedStyle(branch).overflowY === 'auto' ? branch : toolbar;
    const panel = scroller.getBoundingClientRect();
    const start = element.getBoundingClientRect();
    const inset = scroller === branch && documents.contains(element) ? title.parentElement.offsetHeight : 0;
    if (start.top < panel.top + inset || end.getBoundingClientRect().bottom > panel.bottom) {
      scroller.scrollTop += start.top - panel.top - inset - 8;
    }
  }

  function reveal(element) {
    const area = viewport.getBoundingClientRect();
    const item = element.getBoundingClientRect();
    const margin = 24;
    const topInset = revealInset(area);
    if (item.left < area.left + margin || item.right > area.right - margin) {
      viewport.scrollLeft += (item.left + item.right - area.left - area.right) / 2;
    }
    if (item.top < area.top + topInset || item.bottom > area.bottom - margin) {
      viewport.scrollTop += item.top - area.top - topInset;
    }
  }

  function openDocuments(word, records, button) {
    if (opener === button) {
      closeDocuments(true);
      return;
    }
    opener?.setAttribute('aria-expanded', 'false');
    closeSource();
    opener = button;
    opener.setAttribute('aria-expanded', 'true');
    const showDetails = word.kind === 'source';
    title.textContent = showDetails ? 'Dettagli della fonte' : word.label;
    documents.replaceChildren(...records.map(record => makeSourceNode(record, showDetails)));
    branch.hidden = false;
    branch.scrollTop = 0;
    updateHighlight();
    title.focus({ preventScroll: true });
    revealInToolbar(title);
  }

  function closeDocuments(restoreFocus = false) {
    if (!opener) return;
    const button = opener;
    opener = null;
    closeSource();
    branch.hidden = true;
    documents.replaceChildren();
    button.setAttribute('aria-expanded', 'false');
    updateHighlight();
    if (restoreFocus) {
      button.focus({ preventScroll: true });
    }
  }

  function updateHighlight() {
    const visible = new Set([opener]);
    for (const [source, related] of connections) {
      if (source.button === opener) visible.add(related.button);
      if (related.button === opener) visible.add(source.button);
    }
    for (const { button } of cloudNodes) {
      button.toggleAttribute('data-unrelated', Boolean(opener && !visible.has(button)));
      button.toggleAttribute('data-related', Boolean(opener && button !== opener && visible.has(button)));
    }
    traceStart = opener && !reducedMotion.matches ? performance.now() : null;
    drawConnections();
    if (traceStart !== null && !animationFrame) animationFrame = requestAnimationFrame(advanceLayout);
  }

  function updateExtent() {
    const width = Math.ceil(world.offsetWidth * zoom);
    const height = Math.ceil(world.offsetHeight * zoom);
    extent.style.width = `${Math.max(viewport.clientWidth, width)}px`;
    extent.style.height = `${Math.max(viewport.clientHeight, height)}px`;
    world.style.left = `${Math.max(0, (viewport.clientWidth - width) / 2)}px`;
    world.style.top = `${Math.max(0, (viewport.clientHeight - height) / 2)}px`;
    world.style.transform = `scale(${zoom})`;
    if (isPreview) {
      world.style.setProperty('--repo-pan-x', `${Math.min(0, viewport.clientWidth - width)}px`);
      world.style.setProperty('--repo-pan-y', `${Math.min(0, viewport.clientHeight - height)}px`);
    }
    zoomValue.value = `${Math.round(zoom * 100)}%`;
    zoomOut.disabled = zoom <= 0.1;
    zoomIn.disabled = zoom >= 2.5;
  }

  function setZoom(value, anchor) {
    const next = Math.max(0.1, Math.min(2.5, value));
    if (next === zoom) return;
    const point = anchor ?? { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 };
    const x = (viewport.scrollLeft + point.x - world.offsetLeft) / zoom;
    const y = (viewport.scrollTop + point.y - world.offsetTop) / zoom;
    zoom = next;
    updateExtent();
    viewport.scrollTo(world.offsetLeft + x * zoom - point.x,
      world.offsetTop + y * zoom - point.y);
  }

  function placeNodes() {
    if (!cloudNodes.length) return;
    const width = cloud.offsetWidth;
    if (!width) return;
    const sizes = new Map(cloudNodes.map(node => [node, [node.button.offsetWidth, node.button.offsetHeight]]));
    const clusters = new Map();
    for (const node of cloudNodes) {
      if (!clusters.has(node.cluster)) clusters.set(node.cluster, []);
      clusters.get(node.cluster).push(node);
    }

    const narrow = width < 600 && !isPreview;
    const centers = {
      1: [[0.5, 0.5]],
      2: [[0.27, 0.43], [0.72, 0.56]],
      3: [[0.28, 0.31], [0.73, 0.33], [0.48, 0.73]],
      4: [[0.28, 0.26], [0.74, 0.34], [0.58, 0.76], [0.19, 0.69]],
    };
    const occupied = [];
    const rowGap = 6;
    const groupsHeight = cloudNodes.reduce((total, node) => total + sizes.get(node)[1], 0)
      + (cloudNodes.length - clusters.size) * rowGap;
    const footprint = [...sizes.values()].reduce((area, [w, h]) => area + (w + 10) * (h + rowGap), 0);
    const availableHeight = Math.max(300, viewport.clientHeight - cloud.offsetTop);
    const height = Math.max(availableHeight,
      narrow ? groupsHeight + 20 * (clusters.size + 1) : Math.ceil(footprint * 1.35 / width));
    const clusterGap = (height - groupsHeight) / (clusters.size + 1);
    let mobileTop = clusterGap;
    let bottom = height;
    for (const [index, nodes] of [...clusters.values()].entries()) {
      const sorted = [...nodes].sort((a, b) => Number(a.kind === 'source') - Number(b.kind === 'source')
        || b.records.length - a.records.length);
      if (narrow) {
        const mixed = sorted.filter(node => node.kind !== 'source');
        sorted.filter(node => node.kind === 'source').forEach((node, index) => {
          mixed.splice(index * 2 + 1, 0, node);
        });
        for (const [slot, node] of mixed.entries()) {
          const [w, h] = sizes.get(node);
          const drift = slot === 0 ? 0 : (slot % 2 ? -1 : 1) * width * 0.18;
          const left = Math.max(0, Math.min((width - w) / 2 + drift, width - w));
          node.entry.style.left = `${left}px`;
          node.entry.style.top = `${mobileTop}px`;
          mobileTop += h + rowGap;
        }
        mobileTop += clusterGap - rowGap;
        continue;
      }
      const [x, y] = centers[clusters.size][index];
      for (const [slot, node] of sorted.entries()) {
        const [w, h] = sizes.get(node);
        const baseAngle = (slot - 1) * 2.4 + index * 0.7;
        const orbit = slot === 0 ? 0 : 1;
        const centerX = x * width + orbit * Math.min(87, width * 0.21) * Math.cos(baseAngle);
        const centerY = y * height + orbit * 54 * Math.sin(baseAngle);
        const free = (left, top) => !occupied.some(rect =>
          rect.left < left + w + 4 && rect.right > left - 4 &&
          rect.top < top + h + 3 && rect.bottom > top - 3
        );
        let candidate;
        for (let attempt = 0; attempt < 320 && !candidate; attempt++) {
          const angle = attempt * 2.4;
          const radius = 13 * Math.sqrt(attempt);
          const left = Math.max(0, Math.min(centerX - w / 2 + radius * Math.cos(angle), width - w));
          const top = Math.max(0, Math.min(centerY - h / 2 + radius * Math.sin(angle), height - h));
          if (free(left, top)) candidate = { left, top };
        }
        for (let top = 0; top <= bottom - h && !candidate; top += 16) {
          for (let left = 0; left <= width - w && !candidate; left += 16) {
            if (free(left, top)) candidate = { left, top };
          }
        }
        candidate ??= { left: Math.max(0, Math.min(centerX - w / 2, width - w)), top: bottom + rowGap };
        candidate.right = candidate.left + w;
        candidate.bottom = candidate.top + h;
        bottom = Math.max(bottom, candidate.bottom);
        occupied.push(candidate);
        node.entry.style.left = `${candidate.left}px`;
        node.entry.style.top = `${candidate.top}px`;
      }
    }
    cloud.style.height = `${bottom}px`;
  }

  function layoutCloud() {
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    settlingFrames = 0;
    const inset = toolbar.offsetTop + Math.min(toolbar.clientHeight, tools.offsetHeight) + 12;
    world.style.setProperty('--repo-hud-space', `${inset}px`);
    world.style.width = `${viewport.clientWidth * (isPreview ? 1.6 : 1)}px`;
    placeNodes();
    mapWidth = cloud.offsetWidth;
    mapHeight = cloud.offsetHeight;
    for (const node of cloudNodes) {
      const button = node.button.getBoundingClientRect();
      const dot = node.dot.getBoundingClientRect();
      node.width = node.button.offsetWidth;
      node.height = node.button.offsetHeight;
      node.dotX = (dot.left + dot.width / 2 - button.left) / zoom;
      node.dotY = (dot.top + dot.height / 2 - button.top) / zoom;
      const saved = movedNodes.get(node.key);
      node.fixed = Boolean(saved);
      const x = saved ? saved.x * mapWidth : node.entry.offsetLeft;
      const y = saved ? saved.y * mapHeight : node.entry.offsetTop;
      node.entry.style.left = node.entry.style.top = '0px';
      moveNode(node, x, y);
      node.homeX = node.x;
      node.homeY = node.y;
    }
    if (isPreview && mapWidth && mapHeight) {
      zoom = 1.22 * Math.max(viewport.clientWidth / world.offsetWidth,
        viewport.clientHeight / world.offsetHeight);
    }
    updateExtent();
    drawConnections();
    animateLayout();
  }

  function moveNode(node, x, y) {
    node.x = Math.max(0, Math.min(mapWidth - node.width, x));
    node.y = Math.max(0, Math.min(mapHeight - node.height, y));
    node.entry.style.translate = `${node.x}px ${node.y}px`;
  }

  function rememberNode(node) {
    const pinned = cloudNodes.filter(other => other !== node && other.fixed);
    const free = (x, y) => pinned.every(other => x + node.width + 4 <= other.x ||
      x >= other.x + other.width + 4 || y + node.height + 4 <= other.y || y >= other.y + other.height + 4);
    for (let attempt = 1; attempt <= 150 && !free(node.x, node.y); attempt++) {
      const angle = attempt * 2.4;
      const distance = 12 * Math.sqrt(attempt);
      const x = Math.max(0, Math.min(mapWidth - node.width, node.x + Math.cos(angle) * distance));
      const y = Math.max(0, Math.min(mapHeight - node.height, node.y + Math.sin(angle) * distance));
      if (free(x, y)) moveNode(node, x, y);
    }
    node.fixed = true;
    node.homeX = node.x;
    node.homeY = node.y;
    movedNodes.set(node.key, { x: node.x / mapWidth, y: node.y / mapHeight });
  }

  function settleLayout() {
    const held = drag?.moving ? drag.node : null;
    const locked = node => node.fixed || node === held;
    const narrow = mapWidth < 600 && !isPreview;
    for (const node of cloudNodes) {
      node.nextX = node.x + (node.homeX - node.x) * 0.075;
      node.nextY = node.y + (node.homeY - node.y) * (narrow ? 0.2 : 0.075);
    }
    for (const [source, related] of connections) {
      const dx = related.x + related.width / 2 - source.x - source.width / 2;
      const dy = related.y + related.height / 2 - source.y - source.height / 2;
      const distance = Math.hypot(dx, dy);
      const preferred = Math.max(85, (source.width + related.width) * 0.42);
      if (distance <= preferred) continue;
      const followingDrag = held === source || held === related;
      const pull = Math.min(followingDrag ? 7 : 2.2, (distance - preferred) * 0.018) / distance;
      source.nextX += dx * pull / source.linkWeight;
      source.nextY += dy * pull / source.linkWeight;
      related.nextX -= dx * pull / related.linkWeight;
      related.nextY -= dy * pull / related.linkWeight;
    }

    for (const node of cloudNodes) {
      if (locked(node)) {
        node.nextX = node.x;
        node.nextY = node.y;
      }
    }
    const boundPosition = node => {
      node.nextX = Math.max(0, Math.min(mapWidth - node.width, node.nextX));
      node.nextY = Math.max(0, Math.min(mapHeight - node.height, node.nextY));
    };
    for (let pass = 0; pass < 4; pass++) {
      cloudNodes.forEach(boundPosition);
      cloudNodes.forEach((a, index) => {
        for (let j = index + 1; j < cloudNodes.length; j++) {
          const b = cloudNodes[j];
          const dx = a.nextX + a.width / 2 - b.nextX - b.width / 2;
          const dy = a.nextY + a.height / 2 - b.nextY - b.height / 2;
          const overlapX = (a.width + b.width) / 2 + 5 - Math.abs(dx);
          const overlapY = (a.height + b.height) / 2 + 4 - Math.abs(dy);
          if (overlapX <= 0 || overlapY <= 0) continue;
          const horizontal = !narrow && overlapX < overlapY;
          const axis = horizontal ? 'nextX' : 'nextY';
          const separation = horizontal ? overlapX * (dx < 0 ? -1 : 1) : overlapY * (dy < 0 ? -1 : 1);
          if (!locked(a)) a[axis] += separation * (locked(b) ? 0.85 : 0.45);
          if (!locked(b)) b[axis] -= separation * (locked(a) ? 0.85 : 0.45);
        }
      });
    }
    for (const node of cloudNodes) {
      if (!locked(node)) moveNode(node, node.nextX, node.nextY);
    }
  }

  function animateLayout() {
    if (reducedMotion.matches && !drag?.moving) {
      for (let pass = 0; pass < 24; pass++) settleLayout();
    }
    if (reducedMotion.matches || cloudNodes.length < 2) {
      drawConnections();
      return;
    }
    settlingFrames = 40;
    if (!animationFrame) animationFrame = requestAnimationFrame(advanceLayout);
  }

  function advanceLayout() {
    if (settlingFrames) {
      settleLayout();
      settlingFrames--;
    }
    if (traceStart !== null && (reducedMotion.matches || performance.now() - traceStart >= traceDuration)) {
      traceStart = null;
    }
    drawConnections();
    animationFrame = settlingFrames || traceStart !== null ? requestAnimationFrame(advanceLayout) : 0;
  }

  function drawConnections() {
    if (!context) return;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(world.offsetWidth * scale);
    const height = Math.round(world.offsetHeight * scale);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width / scale, height / scale);

    const offsetX = cloud.offsetLeft;
    const offsetY = cloud.offsetTop;
    const defaultOpacity = isPreview ? 0.36 : 0.24;
    const points = new Map(cloudNodes.map(node => [node, { x: offsetX + node.x + node.dotX, y: offsetY + node.y + node.dotY }]));
    const progress = traceStart === null || reducedMotion.matches
      ? 1
      : Math.min(1, (performance.now() - traceStart) / traceDuration);
    // Paint selected wires last so they stay readable at intersections.
    for (const highlighted of opener ? [false, true] : [false]) {
      for (const [source, related] of connections) {
        const fromRelated = opener === related.button;
        const selected = opener === source.button || fromRelated;
        if (highlighted && (!selected || progress === 0)) continue;
        const a = points.get(fromRelated ? related : source);
        const b = points.get(fromRelated ? source : related);
        const muted = mutedKinds.has(source.kind) || mutedKinds.has(related.kind);
        const elbow = (a.x + b.x) / 2;
        const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
        const visibleLength = highlighted ? length * progress : length;
        context.strokeStyle = highlighted ? accent : '#555555';
        context.globalAlpha = (highlighted ? 0.93 : opener && !selected ? 0.06 : defaultOpacity) * (muted ? 0.18 : 1);
        context.lineWidth = highlighted ? 1.65 : 0.8;
        context.setLineDash(visibleLength < length ? [visibleLength, length] : []);
        context.beginPath();
        context.moveTo(a.x, a.y);
        context.lineTo(elbow, a.y);
        context.lineTo(elbow, b.y);
        context.lineTo(b.x, b.y);
        context.stroke();
        if (!opener || (highlighted && visibleLength >= Math.abs(elbow - a.x) + Math.abs(b.y - a.y))) {
          context.fillStyle = context.strokeStyle;
          context.fillRect(elbow - 1.5, b.y - 1.5, 3, 3);
        }
      }
    }
    context.setLineDash([]);
  }

  function render() {
    stopDrag();
    closeDocuments();
    const filter = filters[filterKind.value];
    const value = filterValue.value;
    const query = normalize(search.value).trim();
    const tokens = query.split(/\s+/);
    const matchingTopics = keywords.filter(word => word.effect === value);
    const matches = archive.filter(record => {
      if (query && !tokens.every(token => record.index.includes(token))) return false;
      if (!filter || !value) return true;
      if (filter.field) return record[filter.field] === value;
      return matchingTopics.some(word => record.parametri.includes(word.label));
    });

    const groups = matches.map(record => ({
      word: { label: record.titolo, cluster: recordCluster(record), kind: 'source' },
      records: [record],
    }));
    for (const word of keywords) {
      const records = matches.filter(record => record.parametri.includes(word.label));
      if (records.length) groups.push({ word, records });
    }
    const publishers = new Map();
    for (const record of matches) {
      const name = record.divulgatore;
      if (!name) continue;
      if (!publishers.has(name)) publishers.set(name, []);
      publishers.get(name).push(record);
    }
    for (const [label, records] of publishers) {
      const cluster = featuredPublishers.get(label) ?? recordCluster(records[0]);
      groups.push({ word: { label, cluster, kind: 'publisher' }, records });
    }

    const documentCount = matches.length;
    count.textContent = `${groups.length} ${groups.length === 1 ? 'nodo' : 'nodi'} · ${documentCount} ${documentCount === 1 ? 'fonte' : 'fonti'}`;
    reset.hidden = !query && !filter;
    message.hidden = matches.length > 0;
    viewport.hidden = mapControls.hidden = matches.length === 0;

    cloudNodes = groups.map(({ word, records }) => {
      const entry = document.createElement('li');
      const button = document.createElement('button');
      const dot = document.createElement('span');
      const label = document.createElement('span');
      const text = document.createElement('span');
      button.type = 'button';
      button.className = 'repo-word';
      button.dataset.kind = word.kind;
      button.toggleAttribute('data-muted', mutedKinds.has(word.kind));
      button.dataset.weight = String(Math.min(4, records.length));
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-controls', branch.id);
      button.setAttribute('aria-label', `${word.label} · ${kindLabels.get(word.kind)}`);
      if (word.kind === 'source') button.title = word.label;
      dot.className = 'repo-word-dot';
      dot.setAttribute('aria-hidden', 'true');
      label.className = 'repo-word-label';
      text.className = 'repo-word-text';
      text.textContent = word.label;
      label.append(text);
      button.append(dot, label);
      const key = word.kind === 'source' ? records[0].id : word.label;
      const node = { entry, button, dot, records, cluster: word.cluster, kind: word.kind, key: `${word.kind}:${key}`, linkWeight: 1 };
      button.addEventListener('click', () => openDocuments(word, records, button));
      button.addEventListener('keydown', event => {
        const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        if (!event.shiftKey || !Object.hasOwn(offsets, event.key)) return;
        const [dx, dy] = offsets[event.key];
        event.preventDefault();
        moveNode(node, node.x + dx * 22, node.y + dy * 22);
        rememberNode(node);
        reveal(button);
        animateLayout();
      });
      entry.append(button);
      return node;
    });
    const sources = new Map(cloudNodes.slice(0, documentCount).map(node => [node.records[0], node]));
    connections = cloudNodes.slice(documentCount)
      .flatMap(node => node.records.map(record => [sources.get(record), node]));
    for (const [source, related] of connections) {
      source.linkWeight++;
      related.linkWeight++;
    }
    for (const node of cloudNodes) node.linkWeight = Math.sqrt(node.linkWeight);
    cloud.replaceChildren(...cloudNodes.map(node => node.entry));
    layoutCloud();
    viewport.scrollTo(0, 0);
  }

  for (const button of legendButtons) {
    button.addEventListener('click', () => {
      const { kind } = button.dataset;
      const muted = !mutedKinds.has(kind);
      if (muted) mutedKinds.add(kind);
      else mutedKinds.delete(kind);
      button.setAttribute('aria-pressed', String(!muted));
      for (const node of cloudNodes) {
        if (node.kind === kind) node.button.toggleAttribute('data-muted', muted);
      }
      drawConnections();
    });
  }

  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', event => {
    if (event.target === filterKind) updateFilterOptions();
    render();
  });
  form.addEventListener('reset', event => {
    event.preventDefault();
    search.value = filterKind.value = '';
    updateFilterOptions();
    search.focus();
    render();
  });
  closeButton.addEventListener('click', () => closeDocuments(true));
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !opener) return;
    if (activeSource && opener.dataset.kind !== 'source') {
      const button = activeSource.button;
      closeSource();
      button.focus({ preventScroll: true });
      revealInToolbar(button);
    } else closeDocuments(true);
  });

  zoomOut.addEventListener('click', () => setZoom(zoom / 1.25));
  zoomIn.addEventListener('click', () => setZoom(zoom * 1.25));
  fit.addEventListener('click', () => {
    setZoom(Math.min(1, viewport.clientHeight / world.offsetHeight));
    viewport.scrollTo(0, 0);
  });
  viewport.addEventListener('wheel', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    const frame = viewport.getBoundingClientRect();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
    const distance = Math.max(-180, Math.min(180, event.deltaY * unit));
    setZoom(zoom * Math.exp(-distance * 0.0025), {
      x: event.clientX - frame.left - viewport.clientLeft,
      y: event.clientY - frame.top - viewport.clientTop,
    });
  }, { passive: false });
  viewport.addEventListener('pointerdown', event => {
    if (drag || !event.isPrimary || event.button !== 0) return;
    const button = event.target.closest('.repo-word');
    const node = button && cloudNodes.find(item => item.button === button);
    if (event.pointerType === 'touch' && !node) return;
    drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      left: viewport.scrollLeft, top: viewport.scrollTop,
      node, startX: node?.x, startY: node?.y, moving: false,
    };
  });
  viewport.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId || !event.buttons) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moving) {
      if (Math.hypot(dx, dy) < 4) return;
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('is-dragging');
      drag.moving = true;
      drag.node?.entry.classList.add('is-moving');
    }
    if (drag.node) {
      moveNode(drag.node, drag.startX + (dx + viewport.scrollLeft - drag.left) / zoom,
        drag.startY + (dy + viewport.scrollTop - drag.top) / zoom);
      animateLayout();
    } else {
      viewport.scrollLeft = drag.left - dx;
      viewport.scrollTop = drag.top - dy;
    }
  });
  function stopDrag(event) {
    if (!drag || (event && drag.id !== event.pointerId)) return;
    if (event?.type === 'lostpointercapture' && event.target !== viewport) return;
    const { id, node, moving } = drag;
    drag = null;
    viewport.classList.remove('is-dragging');
    if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id);
    if (node && moving) {
      node.entry.classList.remove('is-moving');
      rememberNode(node);
      animateLayout();
    }
  }
  viewport.addEventListener('pointerup', stopDrag);
  viewport.addEventListener('pointercancel', stopDrag);
  viewport.addEventListener('lostpointercapture', stopDrag);
  const resizeObserver = new ResizeObserver(layoutCloud);
  resizeObserver.observe(viewport);
  resizeObserver.observe(tools);
  document.fonts.ready.then(layoutCloud);
  updateFilterOptions();
  render();
});
