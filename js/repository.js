document.addEventListener('DOMContentLoaded', () => {
  const cloud = document.getElementById('repoCloud');
  if (!cloud) return;

  const form = document.getElementById('repoFilters');
  const search = document.getElementById('repoSearch');
  const filterKind = document.getElementById('repoFilterKind');
  const filterValue = document.getElementById('repoFilterValue');
  const filterChoice = document.getElementById('repoFilterChoice');
  const filterLabel = document.getElementById('repoFilterLabel');
  const reset = document.getElementById('repoReset');
  const count = document.getElementById('repoCount');
  const message = document.getElementById('repoMessage');
  const viewport = document.getElementById('repoViewport');
  const toolbar = form.closest('.repo-toolbar');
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

  const keywords = [
    { key: 'calore', cluster: 'health', label: 'Isole di calore', effect: 'Calore' },
    { key: 'territorio', cluster: 'territory', label: 'Territorio' },
    { key: 'trasparenza', cluster: 'territory', label: 'Trasparenza' },
    { key: 'falda', cluster: 'environment', label: 'Falda', effect: 'Acqua e falde' },
    { key: 'via', cluster: 'territory', label: 'Valutazione ambientale' },
    { key: 'emissioni', cluster: 'health', label: 'Emissioni', effect: 'Emissioni' },
    { key: 'datacenter', cluster: 'infrastructure', label: 'Data center' },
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
  ];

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
  const keywordsByLabel = new Map(keywords.map(word => [word.label, word]));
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

  function facetWords(filter, value) {
    return (value ? [value] : filter.values).map(key => {
      const record = archive.find(item => item[filter.field] === key);
      const cluster = (filter.field === 'divulgatore' && featuredPublishers.get(key))
        || keywordsByLabel.get(record.parametri[0])?.cluster || 'territory';
      return { key, label: optionLabel(filter, key), cluster };
    });
  }

  function updateFilterOptions() {
    const filter = filters[filterKind.value];
    filterChoice.hidden = !filter;
    filterLabel.textContent = filter?.label ?? '';
    const options = filter ? filter.values.map(value => new Option(optionLabel(filter, value), value)) : [];
    filterValue.replaceChildren(new Option('Tutti', ''), ...options);
  }

  let cloudNodes = [];
  let opener = null;
  let activeSource = null;
  let zoom = 1;
  let drag = null;

  function makeSourceNode(record) {
    const row = document.createElement('li');
    const button = document.createElement('button');
    const heading = document.createElement('h3');
    const summary = document.createElement('div');
    const type = document.createElement('p');
    const description = document.createElement('p');
    const source = document.createElement('p');
    const access = document.createElement('p');

    button.type = 'button';
    button.className = 'repo-source-node';
    button.textContent = record.titolo;
    button.setAttribute('aria-expanded', 'false');
    summary.id = `repo-source-${record.id}`;
    summary.hidden = true;
    summary.className = 'repo-source-summary';
    button.setAttribute('aria-controls', summary.id);
    heading.append(button);

    type.className = 'repo-kicker';
    type.textContent = [categories[record.categoria], record.formato, record.territorio].join(' · ');
    description.textContent = record.sintesi;
    source.className = 'repo-document-source';
    source.textContent = !record.fonte || record.fonte === record.divulgatore
      ? record.divulgatore
      : `${record.divulgatore} · ${record.fonte}`;
    access.className = 'repo-document-source';
    access.textContent = record.nota_accesso
      ? `${accessLabels[record.stato_accesso]} · ${record.nota_accesso}`
      : accessLabels[record.stato_accesso];
    summary.append(type, description, source, access);
    const url = record.url ?? record.url_portale;
    if (url) {
      const link = document.createElement('a');
      link.className = 'repo-link';
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = record.stato_accesso === 'portale_ricerca' ? 'Apri portale ↗' : 'Apri fonte ↗';
      summary.append(link);
    }

    button.addEventListener('click', () => {
      const wasOpen = activeSource?.button === button;
      closeSource();
      if (!wasOpen) {
        activeSource = { button, summary };
        button.setAttribute('aria-expanded', 'true');
        summary.hidden = false;
      }
      updateExtent();
      drawConnections();
      if (!wasOpen && summary.getBoundingClientRect().bottom > viewport.getBoundingClientRect().bottom) {
        const area = viewport.getBoundingClientRect();
        viewport.scrollTop += button.getBoundingClientRect().top - area.top - revealInset(area);
      }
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
    title.textContent = word.label;
    documents.replaceChildren(...records.map(makeSourceNode));
    branch.hidden = false;
    updateExtent();
    drawConnections();
    title.focus({ preventScroll: true });
    reveal(title);
  }

  function closeDocuments(restoreFocus = false) {
    if (!opener) return;
    const button = opener;
    opener = null;
    closeSource();
    branch.hidden = true;
    documents.replaceChildren();
    button.setAttribute('aria-expanded', 'false');
    updateExtent();
    drawConnections();
    if (restoreFocus) {
      button.focus({ preventScroll: true });
      reveal(button);
    }
  }

  function updateExtent() {
    world.style.width = `${viewport.clientWidth}px`;
    const width = Math.ceil(world.offsetWidth * zoom);
    const height = Math.ceil(world.offsetHeight * zoom);
    extent.style.width = `${Math.max(viewport.clientWidth, width)}px`;
    extent.style.height = `${Math.max(viewport.clientHeight, height)}px`;
    world.style.left = `${Math.max(0, (viewport.clientWidth - width) / 2)}px`;
    world.style.top = `${Math.max(0, (viewport.clientHeight - height) / 2)}px`;
    world.style.transform = `scale(${zoom})`;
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
    const height = cloud.offsetHeight;
    const clusters = new Map();
    for (const node of cloudNodes) {
      if (!clusters.has(node.cluster)) clusters.set(node.cluster, []);
      clusters.get(node.cluster).push(node);
    }

    const narrow = width < 600;
    const centers = {
      1: [[0.5, 0.5]],
      2: [[0.27, 0.43], [0.72, 0.56]],
      3: [[0.28, 0.31], [0.73, 0.33], [0.48, 0.73]],
      4: [[0.28, 0.26], [0.74, 0.34], [0.58, 0.76], [0.19, 0.69]],
    };
    const occupied = [];
    const rowGap = 6;
    const groupsHeight = cloudNodes.reduce((total, node) => total + node.button.offsetHeight, 0)
      + (cloudNodes.length - clusters.size) * rowGap;
    const clusterGap = (height - groupsHeight) / (clusters.size + 1);
    let mobileTop = clusterGap;
    for (const [index, nodes] of [...clusters.values()].entries()) {
      const sorted = [...nodes].sort((a, b) => b.records.length - a.records.length);
      if (narrow) {
        for (const [slot, node] of sorted.entries()) {
          const w = node.button.offsetWidth;
          const drift = slot === 0 ? 0 : (slot % 2 ? -1 : 1) * width * 0.18;
          const left = Math.max(0, Math.min((width - w) / 2 + drift, width - w));
          node.entry.style.left = `${left}px`;
          node.entry.style.top = `${mobileTop}px`;
          mobileTop += node.button.offsetHeight + rowGap;
        }
        mobileTop += clusterGap - rowGap;
        continue;
      }
      const [x, y] = centers[clusters.size][index];
      for (const [slot, node] of sorted.entries()) {
        const w = node.button.offsetWidth;
        const h = node.button.offsetHeight;
        const baseAngle = (slot - 1) * 2.4 + index * 0.7;
        const orbit = slot === 0 ? 0 : 1;
        const centerX = x * width + orbit * Math.min(87, width * 0.21) * Math.cos(baseAngle);
        const centerY = y * height + orbit * 54 * Math.sin(baseAngle);
        let candidate;
        for (let attempt = 0; attempt < 160; attempt++) {
          const angle = attempt * 2.4;
          const radius = 13 * Math.sqrt(attempt);
          const left = Math.max(0, Math.min(centerX - w / 2 + radius * Math.cos(angle), width - w));
          const top = Math.max(0, Math.min(centerY - h / 2 + radius * Math.sin(angle), height - h));
          candidate = { left, top, right: left + w, bottom: top + h };
          if (!occupied.some(rect =>
            rect.left < candidate.right + 4 && rect.right > candidate.left - 4 &&
            rect.top < candidate.bottom + 3 && rect.bottom > candidate.top - 3
          )) break;
        }
        occupied.push(candidate);
        node.entry.style.left = `${candidate.left}px`;
        node.entry.style.top = `${candidate.top}px`;
      }
    }
  }

  function layoutCloud() {
    world.style.setProperty('--repo-hud-space', `${toolbar.offsetTop + toolbar.offsetHeight + 12}px`);
    updateExtent();
    placeNodes();
    drawConnections();
  }

  function drawConnections() {
    if (!context) return;
    const frame = world.getBoundingClientRect();
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(world.offsetWidth * scale);
    canvas.height = Math.round(world.offsetHeight * scale);
    context.scale(scale, scale);

    const coordinate = (x, y) => ({
      x: (x - frame.left) / zoom,
      y: (y - frame.top) / zoom,
    });
    const centerOf = element => {
      const rect = element.getBoundingClientRect();
      return coordinate(rect.left + rect.width / 2, rect.top + rect.height / 2);
    };
    const points = cloudNodes.map(({ dot, records, cluster }) => ({
      ...centerOf(dot), records, cluster,
    }));
    const connections = new Map();
    points.forEach((point, index) => {
      const neighbors = points.flatMap((other, otherIndex) => {
        if (index === otherIndex || !point.records.some(record => other.records.includes(record))) return [];
        return [{ otherIndex, score: Math.hypot(point.x - other.x, point.y - other.y) }];
      }).sort((a, b) => a.score - b.score);
      for (const { otherIndex } of neighbors.slice(0, 2)) {
        const pair = [Math.min(index, otherIndex), Math.max(index, otherIndex)];
        connections.set(pair.join(':'), pair);
      }
    });
    const active = cloudNodes.findIndex(node => node.button === opener);
    for (const [first, second] of connections.values()) {
      const a = points[first];
      const b = points[second];
      const selected = first === active || second === active;
      context.strokeStyle = selected ? '#c93218' : 'rgba(71, 66, 62, 0.29)';
      context.lineWidth = selected ? 1.3 : 0.8;
      context.setLineDash(a.cluster === b.cluster ? [] : [2, 4]);
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.stroke();
    }
    context.setLineDash([]);
    if (opener && active >= 0) {
      const dot = points[active];
      const header = title.getBoundingClientRect();
      const junction = coordinate(header.left, header.top + header.height / 2);
      const trunk = coordinate(header.left, documents.getBoundingClientRect().top - 11 * zoom);
      context.strokeStyle = '#c93218';
      context.lineWidth = 1.15;
      context.beginPath();
      context.moveTo(dot.x, dot.y);
      context.lineTo(dot.x, junction.y);
      context.lineTo(junction.x, junction.y);
      context.lineTo(trunk.x, trunk.y);
      for (const button of documents.querySelectorAll('.repo-source-node')) {
        const rect = button.getBoundingClientRect();
        const target = coordinate(rect.left, rect.top + rect.height / 2);
        const rail = target.x - 12;
        context.moveTo(trunk.x, trunk.y);
        context.lineTo(rail, trunk.y);
        context.lineTo(rail, target.y);
        context.lineTo(target.x, target.y);
      }
      context.stroke();
    }
  }

  function render() {
    closeDocuments();
    const kind = filterKind.value;
    const value = filterValue.value;
    const query = normalize(search.value).trim();
    const tokens = query.split(/\s+/);
    const matches = archive.filter(record => !query || tokens.every(token => record.index.includes(token)));
    const groupsFor = (words, related) => words.map(word => ({
      word, records: matches.filter(record => related(word, record)),
    })).filter(group => group.records.length);

    let groups;
    const filter = filters[kind];
    if (filter?.field) {
      groups = groupsFor(facetWords(filter, value), (word, record) => record[filter.field] === word.key);
    } else {
      const topics = kind === 'effect'
        ? keywords.filter(word => word.effect && (!value || word.effect === value))
        : keywords;
      groups = groupsFor(topics, (word, record) => record.parametri.includes(word.label));
      if (!kind) {
        const publishers = facetWords(filters.publisher);
        const sources = query ? publishers : publishers.filter(word => featuredPublishers.has(word.key));
        groups.push(...groupsFor(sources, (word, record) => record.divulgatore === word.key));
      }
    }

    if (query) {
      const named = groups.filter(({ word }) => normalize(word.label).includes(query));
      if (named.length) groups = named;
    }
    const documentCount = new Set(groups.flatMap(group => group.records)).size;
    count.textContent = `${groups.length} ${groups.length === 1 ? 'parola' : 'parole'} · ${documentCount} ${documentCount === 1 ? 'documento' : 'documenti'}`;
    reset.hidden = !query && !kind;
    message.hidden = groups.length > 0;
    viewport.hidden = mapControls.hidden = groups.length === 0;
    cloud.style.setProperty('--node-count', groups.length);

    cloudNodes = groups.map(({ word, records }) => {
      const entry = document.createElement('li');
      const button = document.createElement('button');
      const dot = document.createElement('span');
      const label = document.createElement('span');
      button.type = 'button';
      button.className = 'repo-word';
      button.dataset.cluster = word.cluster;
      button.dataset.weight = String(Math.min(4, records.length));
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-controls', branch.id);
      button.setAttribute('aria-label', `${word.label} · ${records.length} ${records.length === 1 ? 'documento' : 'documenti'}`);
      dot.className = 'repo-word-dot';
      dot.setAttribute('aria-hidden', 'true');
      label.textContent = word.label;
      button.append(dot, label);
      button.addEventListener('click', () => openDocuments(word, records, button));
      entry.append(button);
      return { entry, button, dot, records, cluster: word.cluster };
    });
    cloud.replaceChildren(...cloudNodes.map(node => node.entry));
    layoutCloud();
    viewport.scrollTo(0, 0);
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
    if (activeSource) {
      const button = activeSource.button;
      closeSource();
      updateExtent();
      drawConnections();
      button.focus({ preventScroll: true });
      reveal(button);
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
        Math.abs(event.deltaY) <= Math.abs(event.deltaX) ||
        event.target.closest('.repo-source-summary')) return;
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
    if (event.pointerType === 'touch' || event.button !== 0 ||
        event.target.closest('#repoBranchClose, a, .repo-source-summary')) return;
    drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      left: viewport.scrollLeft, top: viewport.scrollTop,
    };
  });
  viewport.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId || !event.buttons) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!viewport.hasPointerCapture(event.pointerId)) {
      if (Math.hypot(dx, dy) < 4) return;
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('is-dragging');
    }
    viewport.scrollLeft = drag.left - dx;
    viewport.scrollTop = drag.top - dy;
  });
  function stopDrag() {
    drag = null;
    viewport.classList.remove('is-dragging');
  }
  viewport.addEventListener('pointerup', stopDrag);
  viewport.addEventListener('pointercancel', stopDrag);
  viewport.addEventListener('lostpointercapture', stopDrag);
  const resizeObserver = new ResizeObserver(layoutCloud);
  resizeObserver.observe(viewport);
  resizeObserver.observe(toolbar);
  document.fonts.ready.then(layoutCloud);
  updateFilterOptions();
  render();
});
