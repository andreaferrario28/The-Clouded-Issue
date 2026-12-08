document.addEventListener('DOMContentLoaded', () => {
  const results = document.getElementById('plotterResults');
  const message = document.getElementById('plotterMessage');
  const countLabel = document.getElementById('scenarioCount');
  const toolbar = document.querySelector('.plotter-toolbar');
  const stage = toolbar.closest('.plotter-stage');
  const typeTrack = document.getElementById('plotterTypes');
  const modeTrack = document.getElementById('plotterModes');
  const codeTrack = document.getElementById('plotterCodes');
  const codeWheel = codeTrack.closest('.plotter-code-wheel');
  const dayTrack = document.getElementById('plotterDays');
  const dayWheel = dayTrack.closest('.plotter-day-wheel');
  const showAll = document.getElementById('plotterShowAll');
  const gallery = document.getElementById('plotterGallery');
  const galleryTitle = document.getElementById('plotterGalleryTitle');
  const galleryGrid = document.getElementById('plotterGalleryGrid');
  const closeGalleryButton = document.getElementById('plotterCloseGallery');
  const order = document.getElementById('plotterOrder');
  const preview = document.getElementById('plotterPreview');
  const previewCode = document.getElementById('plotterPreviewCode');
  const previewData = document.getElementById('plotterPreviewData');
  const previewLink = document.getElementById('plotterPreviewLink');
  const previewMatches = document.getElementById('plotterPreviewMatches');
  const previewMatch = document.getElementById('plotterPreviewMatch');
  const zoom = document.getElementById('plotterZoom');
  const zoomOut = document.getElementById('plotterZoomOut');
  const zoomIn = document.getElementById('plotterZoomIn');
  const zoomFit = document.getElementById('plotterZoomFit');
  const zoomValue = document.getElementById('plotterZoomValue');
  const exportButton = document.getElementById('plotterExport');
  const overviewSteps = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
  const zoomSteps = {
    all: overviewSteps,
    day: overviewSteps,
    mean: overviewSteps,
    individual: overviewSteps,
  };
  const zoomIndices = Object.fromEntries(
    Object.entries(zoomSteps).map(([view, steps]) => [view, steps.indexOf(1)])
  );
  const traces = new Map();

  const ns = 'http://www.w3.org/2000/svg';
  const center = 400;
  const radii = [92, 170, 248, 320];
  const inkTolerance = 0.01;
  const axes = [
    { key: 'ambiente', name: 'Ambiente', x: 0, y: -1, dx: 0, dy: -10, labelX: center, labelY: 37 },
    { key: 'salute', name: 'Salute', x: 1, y: 0, dx: 10, dy: 6, labelX: 764, labelY: center, rotation: 90 },
    { key: 'energia', name: 'Energia', x: 0, y: 1, dx: 0, dy: 23, labelX: center, labelY: 777 },
    { key: 'economia', name: 'Economia', x: -1, y: 0, dx: -10, dy: 6, labelX: 36, labelY: center, rotation: -90 },
  ];
  let mode = 'all';
  let requestedType = '';
  let currentCode = '';
  let codeRecords = [];
  const dailyRecords = groupByDay(SCENARIO_RECORDS);
  const exhibitionDays = [...dailyRecords.keys()].filter(Boolean).sort();
  if (dailyRecords.has('')) exhibitionDays.push('');
  let currentDay = exhibitionDays[0];
  let galleryScroll = 0;
  let selection = null;
  let chartId = 0;
  const inkOffsets = buildInkOffsets(SCENARIO_RECORDS);
  const unchanged = position => position;

  function makeWheel(track, field, onSelect) {
    const viewport = track.parentElement;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let buttons = [];
    let activeIndex = -1;
    let targetIndex = null;
    let settleTimer;

    function selectCentered() {
      const height = buttons[0]?.getBoundingClientRect().height;
      if (!height) return;
      const index = Math.max(0, Math.min(buttons.length - 1, Math.round(viewport.scrollTop / height)));
      const restoreFocus = viewport.contains(document.activeElement);
      targetIndex = null;
      if (index !== activeIndex) onSelect(buttons[index].dataset[field]);
      if (restoreFocus) buttons[activeIndex]?.focus({ preventScroll: true });
    }

    function scrollToChoice(index) {
      targetIndex = index;
      const top = index * buttons[index].getBoundingClientRect().height;
      if (Math.abs(viewport.scrollTop - top) < 1) {
        selectCentered();
        return;
      }
      viewport.scrollTo({ top, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
    }

    if ('onscrollend' in viewport) {
      viewport.addEventListener('scrollend', selectCentered);
    } else {
      viewport.addEventListener('scroll', () => {
        clearTimeout(settleTimer);
        settleTimer = setTimeout(selectCentered, 150);
      });
    }
    track.addEventListener('keydown', event => {
      const index = targetIndex ?? activeIndex;
      const destinations = {
        Home: 0,
        End: buttons.length - 1,
        ArrowUp: Math.max(0, index - 1),
        ArrowDown: Math.min(buttons.length - 1, index + 1),
      };
      if (!Object.hasOwn(destinations, event.key)) return;
      event.preventDefault();
      scrollToChoice(destinations[event.key]);
    });

    return {
      setChoices(choices) {
        activeIndex = -1;
        targetIndex = null;
        buttons = choices.map(({ value, label, title }, index) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'plotter-choice';
          button.dataset[field] = value;
          button.setAttribute('aria-controls', results.id);
          if (title) button.title = title;

          const prefix = document.createElement('span');
          prefix.className = 'plotter-choice-prefix';
          prefix.textContent = '//';
          prefix.setAttribute('aria-hidden', 'true');
          const text = document.createElement('span');
          text.textContent = label;
          const filler = document.createElement('span');
          filler.className = 'plotter-choice-filler';
          filler.setAttribute('aria-hidden', 'true');
          button.append(prefix, text, filler);
          button.addEventListener('click', () => {
            button.focus({ preventScroll: true });
            scrollToChoice(index);
          });
          return button;
        });
        track.replaceChildren(...buttons);
      },
      setValue(value) {
        const index = buttons.findIndex(button => button.dataset[field] === value);
        if (index === activeIndex) return;
        activeIndex = index;
        targetIndex = null;
        buttons.forEach((button, position) => {
          button.setAttribute('aria-pressed', String(position === index));
          button.tabIndex = position === index ? 0 : -1;
        });
        viewport.scrollTo({
          top: index * buttons[index].getBoundingClientRect().height,
          behavior: 'instant',
        });
      },
    };
  }

  const types = makeWheel(typeTrack, 'type', value => {
    requestedType = value;
    render(true);
  });
  const modes = makeWheel(modeTrack, 'mode', value => {
    mode = value;
    render();
  });
  const codes = makeWheel(codeTrack, 'code', value => {
    currentCode = value;
    render(true);
  });
  const days = makeWheel(dayTrack, 'day', value => {
    currentDay = value;
    render(true);
  });
  days.setChoices(exhibitionDays.map(day => ({
    value: day,
    label: day ? day.split('-').reverse().join('/') : 'Senza data',
    title: day ? formatScenarioDay(day) : undefined,
  })));
  types.setChoices([
    { value: '', label: 'Tipologia di scenario', title: 'Tutte le tipologie' },
    ...SCENARIO_TYPES.map(({ name, max }, index) => {
      const range = index === 0 ? `4–${max}` : `>${SCENARIO_TYPES[index - 1].max}–${max}`;
      return { value: name, label: name, title: `Somma dei parametri ${range}` };
    }),
  ]);
  modes.setChoices([
    { value: 'all', label: 'Complessiva' },
    { value: 'day', label: 'Giornaliera' },
    { value: 'individual', label: 'Singola' },
    { value: 'mean', label: 'Media' },
  ]);

  function updateWheels(records) {
    types.setValue(requestedType);
    modes.setValue(mode);
    dayWheel.hidden = mode !== 'day' || !exhibitionDays.length;
    if (!dayWheel.hidden) days.setValue(currentDay);
    codeWheel.hidden = mode !== 'individual' || !records.length;
    if (!codeWheel.hidden) {
      const ordered = orderedScenarios(records);
      if (ordered.length !== codeRecords.length || ordered.some((record, index) => record !== codeRecords[index])) {
        codeRecords = ordered;
        codes.setChoices(codeRecords.map(({ id }) => ({ value: id, label: id })));
      }
      if (!codeRecords.some(record => record.id === currentCode)) currentCode = codeRecords[0].id;
      codes.setValue(currentCode);
    }
  }

  function alignSlashes() {
    fillSlashes(typeTrack);
    fillSlashes(modeTrack);
  }

  function fillSlashes(track) {
    const active = track.querySelector('[aria-pressed="true"]');
    const filler = active.querySelector('.plotter-choice-filler');
    const slashWidth = active.querySelector('.plotter-choice-prefix').getBoundingClientRect().width / 2;
    if (!slashWidth) return;
    const width = filler.getBoundingClientRect().width;
    const count = Math.floor(width / slashWidth);
    filler.textContent = '/'.repeat(count);
    filler.style.letterSpacing = count ? `${(width - count * slashWidth) / count}px` : '';
  }

  function sizeOverview() {
    const viewport = results.querySelector('.plotter-overview');
    if (!viewport) return;
    const top = viewport.getBoundingClientRect().top + window.scrollY;
    viewport.style.setProperty('--plotter-overview-height', `${Math.max(120, window.innerHeight - top - 16)}px`);
  }

  function setZoom(index, centerOverview = false) {
    const steps = zoomSteps[mode];
    if (!steps) return;
    zoomIndices[mode] = Math.min(steps.length - 1, Math.max(0, index));
    const activeIndex = zoomIndices[mode];
    const scale = steps[activeIndex];
    const viewport = results.querySelector('.plotter-overview');
    const graph = viewport?.firstElementChild;
    const width = graph?.getBoundingClientRect().width || 0;
    const x = !centerOverview && width > viewport?.clientWidth
      ? (viewport.scrollLeft + viewport.clientWidth / 2) / width : 0.5;
    const y = !centerOverview && width > viewport?.clientHeight
      ? (viewport.scrollTop + viewport.clientHeight / 2) / width : 0.5;

    results.style.setProperty('--plotter-zoom', scale);
    zoomValue.value = `${Math.round(scale * 100)}%`;
    zoomOut.disabled = activeIndex === 0;
    zoomIn.disabled = activeIndex === steps.length - 1;

    if (graph) {
      const scaledWidth = graph.getBoundingClientRect().width;
      viewport.scrollLeft = scaledWidth * x - viewport.clientWidth / 2;
      viewport.scrollTop = scaledWidth * y - viewport.clientHeight / 2;
    }
  }

  function fitZoom() {
    sizeOverview();
    if (zoomSteps[mode]) setZoom(zoomSteps[mode].indexOf(1), true);
  }

  function svgElement(tag, attributes = {}, content) {
    const element = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    if (content !== undefined) element.textContent = content;
    return element;
  }

  function point(axis, radius) {
    return { x: center + axis.x * radius, y: center + axis.y * radius };
  }

  function scenarioDistances(scenario) {
    return axes.map(axis => {
      const index = scenario[axis.key] - 1;
      const lower = Math.floor(index);
      return radii[lower] + (radii[Math.ceil(index)] - radii[lower]) * (index - lower);
    });
  }

  function scenarioSignature(scenario) {
    return axes.map(axis => scenario[axis.key]).join(',');
  }

  function buildInkOffsets(records) {
    const groups = new Map();
    for (const record of records) {
      const key = scenarioSignature(record);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(record.id);
    }
    const offsets = new Map();
    for (const ids of groups.values()) {
      if (ids.length < 2) continue;
      ids.sort().forEach((id, index) => offsets.set(id, 2 * index / (ids.length - 1) - 1));
    }
    return offsets;
  }

  function inkNoise(id) {
    let seed = 2166136261;
    for (const character of id) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      return (seed >>> 0) / 0x80000000 - 1;
    };
  }

  function inkVariation(limit, offset, noise) {
    const tolerance = inkTolerance * radii.at(-1);

    // Lo scarto è proporzionato al raggio del grafico e resta entro il cerchio dello scenario.
    return position => {
      const x = position.x - center;
      const y = position.y - center;
      const radius = Math.hypot(x, y);
      let radial = offset === undefined ? 0.78 * noise() : 0.86 * offset + 0.12 * noise();
      if (Math.abs(radius - limit) < 1e-8) radial = (radial - 1) / 2;
      const tangent = 0.18 * noise();
      const shiftedX = x + tolerance * (x * radial - y * tangent) / radius;
      const shiftedY = y + tolerance * (y * radial + x * tangent) / radius;
      const scale = Math.min(1, limit / Math.hypot(shiftedX, shiftedY));
      return { x: center + scale * shiftedX, y: center + scale * shiftedY };
    };
  }

  function coordinates({ x, y }) {
    return `${x.toFixed(3)} ${y.toFixed(3)}`;
  }

  function splinePath(distances, vary) {
    const apices = axes.map((axis, index) => {
      const varied = vary(point(axis, distances[index]));
      return point(axis, (varied.x - center) * axis.x + (varied.y - center) * axis.y);
    });
    const apexRadii = apices.map(({ x, y }) => Math.hypot(x - center, y - center));
    const knots = apexRadii.flatMap((radius, index) => [
      radius,
      0.63 * Math.hypot(radius, apexRadii[(index + 1) % apexRadii.length]),
    ]);

    // Spline periodica di Hermite in coordinate polari. Le tangenti monotone
    // mantengono ogni tratto entro i raggi dei nodi che collega.
    const slopes = knots.map((radius, index) => knots[(index + 1) % knots.length] - radius);
    const tangents = slopes.map((after, index) => {
      const before = slopes[(index + knots.length - 1) % knots.length];
      return before * after > 0 ? 2 * before * after / (before + after) : 0;
    });
    const angleStep = 360 / knots.length;
    const samplesPerSpan = 12;
    const samples = [];
    for (const [index, from] of knots.entries()) {
      const next = (index + 1) % knots.length;
      const to = knots[next];
      for (let step = 0; step < samplesPerSpan; step++) {
        const t = step / samplesPerSpan;
        const u = 1 - t;
        const radius = u * u * ((1 + 2 * t) * from + t * tangents[index])
          + t * t * ((3 - 2 * t) * to - u * tangents[next]);
        const angle = -90 + (index + t) * angleStep;
        samples.push(coordinates(polarPoint(angle, radius)));
      }
    }
    return `M ${samples.join(' L ')} Z`;
  }

  function polarPoint(angle, radius) {
    const radians = angle * Math.PI / 180;
    return { x: center + radius * Math.cos(radians), y: center + radius * Math.sin(radians) };
  }

  function scenarioLink(scenario) {
    return `mio-scenario.html?code=${encodeURIComponent(scenario.id)}`;
  }

  function scenarioLabel(scenario) {
    return [scenario.id, ...axes.map(axis => `${axis.name} ${formatScenarioValue(scenario[axis.key])}/4`)].join(' · ');
  }

  function showPreview(scenario) {
    const previousTrace = traces.get(selection?.id)?.node;
    previousTrace?.classList.remove('is-highlighted');
    previousTrace?.removeAttribute('aria-current');
    selection = scenario;
    preview.hidden = !scenario;
    results.classList.toggle('has-selection', Boolean(scenario));
    if (!scenario) return;

    const { node, matching } = traces.get(scenario.id);
    node.classList.add('is-highlighted');
    node.setAttribute('aria-current', 'true');
    const { day, time } = scenarioOccurrence(scenario);
    const { type, total } = scenario;
    const rows = [
      ['Tipo di scenario', type],
      ['Punteggio totale', `${formatScenarioValue(total)}/16`],
      ['Data di inserimento', day ? formatScenarioDay(day) : 'Non disponibile'],
      ['Ora di inserimento', time || 'Non disponibile'],
      ...axes.map(axis => [axis.name, `${formatScenarioValue(scenario[axis.key])}/4`]),
    ];
    previewCode.textContent = scenario.id;
    previewLink.href = scenarioLink(scenario);
    previewMatches.hidden = matching.length < 2;
    previewMatch.replaceChildren(...matching.map(record =>
      new Option(record.id, record.id, false, record === scenario)
    ));
    previewData.replaceChildren(...rows.flatMap(([name, value]) => {
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = name;
      description.textContent = value;
      return [term, description];
    }));
  }

  function closePreview() {
    const trace = traces.get(selection?.id)?.node;
    showPreview(null);
    trace?.focus({ preventScroll: true });
  }

  function drawRadialAxes(grid, labels) {
    for (const axis of axes) {
      const end = point(axis, radii.at(-1));
      grid.append(svgElement('line', {
        x1: center, y1: center, x2: end.x, y2: end.y,
      }));
      labels.append(svgElement('text', {
        class: 'plotter-axis-name',
        x: axis.labelX,
        y: axis.labelY,
        transform: axis.rotation ? `rotate(${axis.rotation} ${axis.labelX} ${axis.labelY})` : '',
        'dominant-baseline': axis.rotation ? 'middle' : 'auto',
      }, axis.name.toUpperCase()));
      radii.forEach((radius, index) => {
        const location = point(axis, radius);
        labels.append(svgElement('text', {
          x: location.x + axis.dx,
          y: location.y + axis.dy,
          'text-anchor': axis.x < 0 ? 'end' : axis.x > 0 ? 'start' : 'middle',
        }, `0${index + 1}`));
      });
    }
  }

  function drawChart(records, label, mean, interactive = true) {
    const clipPrefix = `plotter-limit-${++chartId}`;
    const groups = new Map();
    const graph = svgElement('svg', {
      class: 'plotter-graph',
      'data-layout': 'spline',
      viewBox: '0 0 800 800',
      role: mean || !interactive ? 'img' : 'group',
      'aria-label': label,
    });
    const grid = svgElement('g', { class: 'plotter-grid', 'aria-hidden': 'true' });
    const labels = svgElement('g', { class: 'plotter-labels', 'aria-hidden': 'true' });
    const series = svgElement('g', { class: 'plotter-traces' });
    const defs = svgElement('defs');
    graph.append(defs, grid, series, labels);
    const clips = new Map();

    for (const radius of radii) {
      grid.append(svgElement('circle', { cx: center, cy: center, r: radius }));
    }
    drawRadialAxes(grid, labels);

    if (mean) {
      const d = splinePath(scenarioDistances(mean), unchanged);
      series.append(svgElement('path', { class: 'plotter-line plotter-mean-line', d }));
    }

    for (const scenario of records) {
      const distances = scenarioDistances(scenario);
      const signature = scenarioSignature(scenario);
      if (!groups.has(signature)) groups.set(signature, []);
      const matching = groups.get(signature);
      matching.push(scenario);
      const noise = inkNoise(scenario.id);
      const limit = Math.max(...distances);
      if (!clips.has(limit)) {
        const id = `${clipPrefix}-${clips.size}`;
        const clip = svgElement('clipPath', { id });
        clip.append(svgElement('circle', { cx: center, cy: center, r: limit }));
        defs.append(clip);
        clips.set(limit, id);
      }
      const vary = inkVariation(limit, inkOffsets.get(scenario.id), noise);
      const d = splinePath(distances, vary);
      const path = svgElement('path', {
        class: 'plotter-line',
        d,
        style: `--plotter-ink-width: ${(1.29 + 0.23 * noise()).toFixed(2)}`,
        'clip-path': `url(#${clips.get(limit)})`,
      });

      if (!interactive) {
        series.append(path);
        continue;
      }

      const trace = svgElement('a', {
        class: 'plotter-series',
        href: scenarioLink(scenario),
        'aria-label': `Scenario ${scenarioLabel(scenario)}`,
        'aria-controls': preview.id,
      });
      trace.append(svgElement('title', {}, scenarioLabel(scenario)), path);

      const hit = svgElement('path', { class: 'plotter-hit', d });
      trace.append(hit);
      trace.addEventListener('click', event => {
        if (selection === scenario) return;
        event.preventDefault();
        showPreview(scenario);
      });
      traces.set(scenario.id, { node: trace, matching });
      series.append(trace);
    }
    return graph;
  }

  function groupByDay(records) {
    const groups = new Map();
    for (const record of records) {
      const { day } = scenarioOccurrence(record);
      if (!groups.has(day)) groups.set(day, []);
      groups.get(day).push(record);
    }
    return groups;
  }

  function scenarioCount(count) {
    return count === 1 ? '1 scenario' : `${count} scenari`;
  }

  function orderedScenarios(records) {
    const groups = new Map();
    for (const record of records) {
      const key = scenarioSignature(record);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(record);
    }
    const direction = order.value === 'descending' ? -1 : 1;
    return [...groups.values()]
      .sort((first, second) => direction * (first.length - second.length))
      .flat();
  }

  function openGallery() {
    galleryScroll = window.scrollY;
    showPreview(null);
    if (!galleryGrid.children.length) {
      const cards = [...SCENARIO_RECORDS].sort((a, b) => a.id.localeCompare(b.id, 'it', { numeric: true }));
      galleryGrid.append(...cards.map(record => {
        const item = document.createElement('li');
        const button = document.createElement('button');
        const tag = document.createElement('span');
        button.type = 'button';
        button.className = 'plotter-gallery-card';
        button.setAttribute('aria-label', `Mostra ${record.id} in Singola`);
        tag.className = 'plotter-gallery-tag';
        tag.textContent = record.id;
        button.append(drawChart([record], scenarioLabel(record), null, false), tag);
        button.addEventListener('click', () => {
          currentCode = record.id;
          if (requestedType && record.type !== requestedType) requestedType = '';
          closeGallery();
          codeTrack.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
        });
        item.append(button);
        return item;
      }));
    }
    stage.hidden = true;
    gallery.hidden = false;
    window.scrollTo({ top: 0, behavior: 'instant' });
    galleryTitle.focus({ preventScroll: true });
  }

  function closeGallery() {
    gallery.hidden = true;
    stage.hidden = false;
    render();
    window.scrollTo({ top: galleryScroll, behavior: 'instant' });
    showAll.focus({ preventScroll: true });
  }

  function meanScenario(records) {
    return Object.fromEntries(axes.map(({ key }) => {
      const total = records.reduce((sum, record) => sum + record[key], 0);
      return [key, Number((total / records.length).toFixed(12))];
    }));
  }

  function meanValues(mean) {
    const values = document.createElement('dl');
    values.className = 'plotter-mean-values';
    values.setAttribute('aria-label', 'Valori medi per ambito');
    for (const { key, name } of axes) {
      const row = document.createElement('div');
      const label = document.createElement('dt');
      const value = document.createElement('dd');
      label.textContent = name;
      value.textContent = formatScenarioValue(mean[key]);
      row.append(label, value);
      values.append(row);
    }
    return values;
  }

  function exportSvg() {
    const graph = results.querySelector('.plotter-overview .plotter-graph');
    if (!graph || mode !== 'all') return;

    const svg = graph.cloneNode(true);
    const { width, height } = graph.viewBox.baseVal;
    svg.setAttribute('width', width);
    svg.setAttribute('height', height);
    svg.setAttribute('role', 'img');
    svg.prepend(svgElement('title', {}, 'The Clouded Issue · Vista cumulativa'));

    const readStyle = selector => getComputedStyle(graph.querySelector(selector));
    const grid = svg.querySelector('.plotter-grid');
    const gridStyle = readStyle('.plotter-grid');
    grid.id = 'griglia';
    grid.setAttribute('fill', gridStyle.fill);
    grid.setAttribute('stroke', gridStyle.stroke);
    grid.setAttribute('stroke-width', gridStyle.strokeWidth);
    const dash = readStyle('.plotter-grid circle').strokeDasharray;
    for (const circle of grid.querySelectorAll('circle')) circle.setAttribute('stroke-dasharray', dash);

    const curves = svg.querySelector('.plotter-traces');
    curves.id = 'scenari';
    curves.setAttribute('fill', 'none');
    curves.setAttribute('stroke', getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    curves.setAttribute('stroke-opacity', '0.52');
    for (const trace of curves.querySelectorAll('.plotter-series')) {
      const path = trace.querySelector('.plotter-line');
      path.setAttribute('stroke-width', path.style.getPropertyValue('--plotter-ink-width'));
      path.removeAttribute('style');
      trace.replaceWith(path);
    }

    const labels = svg.querySelector('.plotter-labels');
    const labelStyle = readStyle('.plotter-labels');
    labels.id = 'etichette';
    labels.setAttribute('font-family', labelStyle.fontFamily);
    labels.setAttribute('font-size', labelStyle.fontSize);
    labels.setAttribute('fill', labelStyle.fill);
    labels.setAttribute('stroke', labelStyle.stroke);
    labels.setAttribute('stroke-width', labelStyle.strokeWidth);
    labels.setAttribute('paint-order', 'stroke fill');
    const headingStyle = readStyle('.plotter-axis-name');
    for (const heading of labels.querySelectorAll('.plotter-axis-name')) {
      heading.setAttribute('font-size', headingStyle.fontSize);
      heading.setAttribute('text-anchor', headingStyle.textAnchor);
    }

    const file = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = `the-clouded-issue-cumulativa${requestedType ? `-${requestedType.toLowerCase()}` : ''}.svg`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function render(keepPosition = false) {
    const previousViewport = keepPosition ? results.querySelector('.plotter-overview') : null;
    const scrollPosition = previousViewport && {
      left: previousViewport.scrollLeft,
      top: previousViewport.scrollTop,
    };
    const total = SCENARIO_RECORDS.length;
    const available = mode === 'day' ? dailyRecords.get(currentDay) ?? [] : SCENARIO_RECORDS;
    const records = requestedType
      ? available.filter(scenario => scenario.type === requestedType)
      : available;

    updateWheels(records);
    stage.dataset.mode = mode;
    alignSlashes();
    countLabel.textContent = mode === 'day' || records.length === total
      ? scenarioCount(records.length)
      : `${records.length} di ${total} scenari`;
    if (SCENARIO_RECORDS_ARE_EXAMPLES) countLabel.textContent += ' · Dati di esempio';
    message.textContent = '';
    if (!records.length) message.textContent = mode === 'day'
      ? 'Nessuno scenario corrisponde ai filtri per questo giorno.'
      : 'Nessuno scenario corrisponde ai filtri.';
    message.hidden = !message.textContent;
    const canZoom = Boolean(zoomSteps[mode] && records.length);
    zoom.hidden = !canZoom && mode !== 'individual';
    for (const control of [zoomOut, zoomIn, zoomFit, zoomValue]) control.hidden = !canZoom;
    showAll.hidden = mode !== 'individual';
    exportButton.hidden = mode !== 'all' || !records.length;
    order.closest('label').hidden = mode !== 'individual';
    traces.clear();

    if (!records.length) results.replaceChildren();
    else {
      const mean = mode === 'mean' ? meanScenario(records) : null;
      const displayed = mode === 'individual' ? [codeRecords.find(record => record.id === currentCode)] : records;
      let title = 'Grafico cumulativo';
      if (mode === 'mean') title = 'Scenario medio';
      if (mode === 'day') title = currentDay ? formatScenarioDay(currentDay) : 'Senza data';
      if (mode === 'individual') title = `Scenario ${currentCode}`;
      const graph = drawChart(mean ? [] : displayed, title, mean);
      const viewport = document.createElement('div');
      viewport.className = 'plotter-overview';
      viewport.tabIndex = 0;
      viewport.setAttribute('role', 'region');
      viewport.setAttribute('aria-label', title);
      viewport.append(graph);
      results.replaceChildren(viewport);
      if (mean) results.append(meanValues(mean));
      sizeOverview();
    }
    setZoom(zoomIndices[mode], true);
    if (scrollPosition) results.querySelector('.plotter-overview')?.scrollTo(scrollPosition);
    showPreview(traces.has(selection?.id) ? selection : null);
  }

  showAll.addEventListener('click', openGallery);
  closeGalleryButton.addEventListener('click', closeGallery);
  order.addEventListener('change', () => render(true));
  zoomOut.addEventListener('click', () => setZoom(zoomIndices[mode] - 1));
  zoomIn.addEventListener('click', () => setZoom(zoomIndices[mode] + 1));
  zoomFit.addEventListener('click', fitZoom);
  exportButton.addEventListener('click', exportSvg);
  preview.querySelector('button').addEventListener('click', closePreview);
  previewMatch.addEventListener('change', () => {
    const matching = traces.get(selection?.id)?.matching;
    const scenario = matching?.find(record => record.id === previewMatch.value);
    if (scenario) showPreview(scenario);
  });
  document.addEventListener('click', event => {
    if (selection && !preview.contains(event.target) && !event.target.closest?.('.plotter-series')) {
      showPreview(null);
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (!gallery.hidden) closeGallery();
    else if (selection) closePreview();
  });
  window.addEventListener('resize', sizeOverview);
  const toolbarObserver = new ResizeObserver(() => {
    alignSlashes();
    sizeOverview();
  });
  toolbarObserver.observe(toolbar);
  toolbarObserver.observe(typeTrack);
  toolbarObserver.observe(modeTrack);
  document.fonts.ready.then(alignSlashes);
  render();
});
