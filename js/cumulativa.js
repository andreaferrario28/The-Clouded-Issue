document.addEventListener('DOMContentLoaded', () => {
  const results = document.getElementById('plotterResults');
  const message = document.getElementById('plotterMessage');
  const countLabel = document.getElementById('scenarioCount');
  const parameter = document.getElementById('plotterParameter');
  const scenarioTypeFilter = document.getElementById('plotterScenarioType');
  const order = document.getElementById('plotterOrder');
  const modes = document.querySelectorAll('.plotter-modes [data-mode]');
  const layouts = document.querySelectorAll('.plotter-layouts [data-layout]');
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
  const overviewSteps = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
  const zoomSteps = {
    all: overviewSteps,
    mean: overviewSteps,
    individual: [0.1, 0.12, 0.15, 0.2, 0.25, 0.35, 0.5, 0.75, 1],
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
  let layout = 'radial';
  let selection = null;
  let chartId = 0;
  const inkOffsets = buildInkOffsets(SCENARIO_RECORDS);
  const unchanged = position => position;

  SCENARIO_TYPES.forEach(({ name, max }, index) => {
    const range = index === 0 ? `4–${max}` : `>${SCENARIO_TYPES[index - 1].max}–${max}`;
    scenarioTypeFilter.append(new Option(`${name} · ${range}`, name));
  });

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
    results.toggleAttribute('data-compact', scale <= 0.15);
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
    if (mode !== 'individual') {
      sizeOverview();
      if (zoomSteps[mode]) setZoom(zoomSteps[mode].indexOf(1), true);
      return;
    }
    const availableHeight = window.innerHeight - results.getBoundingClientRect().top;
    for (let index = zoomSteps.individual.length - 1; index >= 0; index--) {
      setZoom(index);
      if (results.getBoundingClientRect().height <= availableHeight) break;
    }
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

  function scenarioPath(distances, vary) {
    const points = axes.map((axis, index) => point(axis, distances[index]));
    const apices = points.map(vary);
    const control = (near, far) => ({
      x: center + 0.87 * (near.x - center) + 0.46 * (far.x - center),
      y: center + 0.87 * (near.y - center) + 0.46 * (far.y - center),
    });
    const segments = points.map((from, index) => {
      const next = (index + 1) % points.length;
      const to = points[next];
      const first = vary(control(from, to));
      const second = vary(control(to, from));
      return `C ${coordinates(first)} ${coordinates(second)} ${coordinates(apices[next])}`;
    });
    return { d: `M ${coordinates(apices[0])} ${segments.join(' ')} Z`, apices };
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
        samples.push(coordinates(perimeterPoint(angle, radius)));
      }
    }
    return { d: `M ${samples.join(' L ')} Z`, apices };
  }

  function perimeterAngle(axisIndex, levelIndex) {
    return -90 + (4 * axisIndex + levelIndex + 0.5) * 22.5;
  }

  function perimeterPoint(angle, radius) {
    const radians = angle * Math.PI / 180;
    return { x: center + radius * Math.cos(radians), y: center + radius * Math.sin(radians) };
  }

  function perimeterPath(scenario, vary) {
    const radius = radii.at(-1);
    const points = axes.map((axis, index) =>
      perimeterPoint(perimeterAngle(index, scenario[axis.key] - 1), radius)
    );
    const apices = points.map(vary);
    const segments = apices.map((from, index) => {
      const to = apices[(index + 1) % apices.length];
      const control = {
        x: center + 0.38 * (from.x + to.x - 2 * center),
        y: center + 0.38 * (from.y + to.y - 2 * center),
      };
      return `Q ${coordinates(control)} ${coordinates(to)}`;
    });
    return { d: `M ${coordinates(apices[0])} ${segments.join(' ')} Z`, apices };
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

  function drawRadialAxes(grid, labels, selectedAxis, continuous) {
    for (const axis of axes) {
      const selected = axis === selectedAxis;
      const end = point(axis, radii.at(-1));
      grid.append(svgElement('line', {
        class: selected ? 'is-selected' : '', x1: center, y1: center, x2: end.x, y2: end.y,
      }));
      labels.append(svgElement('text', {
        class: selected ? 'plotter-axis-name is-selected' : 'plotter-axis-name',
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
        if (continuous && index < radii.length - 1) {
          for (const fraction of [0.25, 0.5, 0.75]) {
            const tick = point(axis, radius + (radii[index + 1] - radius) * fraction);
            const halfWidth = fraction === 0.5 ? 7 : 4;
            grid.append(svgElement('line', {
              class: selected ? 'plotter-continuous-tick is-selected' : 'plotter-continuous-tick',
              x1: tick.x - axis.y * halfWidth,
              y1: tick.y + axis.x * halfWidth,
              x2: tick.x + axis.y * halfWidth,
              y2: tick.y - axis.x * halfWidth,
            }));
          }
        }
      });
    }
  }

  function drawPerimeterGuides(grid, labels, selectedAxis) {
    const radius = radii.at(-1);
    for (const [axisIndex, axis] of axes.entries()) {
      const inner = point(axis, radius - 7);
      const outer = point(axis, radius + 7);
      grid.append(svgElement('line', {
        class: 'plotter-quadrant-tick',
        x1: inner.x, y1: inner.y, x2: outer.x, y2: outer.y,
      }));
      const selected = axis === selectedAxis;
      const middle = perimeterAngle(axisIndex, 1.5);
      const name = perimeterPoint(middle, radius + 52);
      const rotation = (middle + 180) % 180 - 90;
      labels.append(svgElement('text', {
        class: selected ? 'plotter-axis-name is-selected' : 'plotter-axis-name',
        x: name.x,
        y: name.y,
        transform: `rotate(${rotation} ${name.x} ${name.y})`,
        'dominant-baseline': 'middle',
      }, axis.name.toUpperCase()));

      radii.forEach((_, index) => {
        const angle = perimeterAngle(axisIndex, index);
        const mark = perimeterPoint(angle, radius);
        const number = perimeterPoint(angle, radius + 21);
        labels.append(svgElement('rect', {
          class: selected ? 'plotter-perimeter-node is-selected' : 'plotter-perimeter-node',
          x: mark.x - 6,
          y: mark.y - 6,
          width: 12,
          height: 12,
          transform: `rotate(${angle} ${mark.x} ${mark.y})`,
        }), svgElement('text', {
          x: number.x,
          y: number.y,
          'text-anchor': 'middle',
          'dominant-baseline': 'middle',
        }, `0${index + 1}`));
      });
    }
  }

  function drawChart(records, label, mean) {
    const clipPrefix = `plotter-limit-${++chartId}`;
    const selectedAxis = axes.find(axis => axis.key === parameter.value);
    const groups = new Map();
    const perimeter = layout === 'perimeter';
    const continuous = layout === 'continuous';
    const axialPath = layout === 'spline' || continuous ? splinePath : scenarioPath;
    const guideRadii = perimeter ? [radii.at(-1)] : radii;
    const graph = svgElement('svg', {
      class: 'plotter-graph',
      'data-layout': layout,
      viewBox: '0 0 800 800',
      role: mean ? 'img' : 'group',
      'aria-label': label,
    });
    const grid = svgElement('g', { class: 'plotter-grid', 'aria-hidden': 'true' });
    const labels = svgElement('g', { class: 'plotter-labels', 'aria-hidden': 'true' });
    const series = svgElement('g', { class: 'plotter-traces' });
    const defs = svgElement('defs');
    graph.append(defs, grid, series, labels);
    const clips = new Map();

    for (const radius of guideRadii) {
      grid.append(svgElement('circle', { cx: center, cy: center, r: radius }));
    }
    if (perimeter) drawPerimeterGuides(grid, labels, selectedAxis);
    else drawRadialAxes(grid, labels, selectedAxis, continuous);

    if (mean) {
      const { d, apices } = perimeter
        ? perimeterPath(mean, unchanged)
        : axialPath(scenarioDistances(mean), unchanged);
      series.append(svgElement('path', { class: 'plotter-line plotter-mean-line', d }));
      if (selectedAxis) {
        const { x, y } = apices[axes.indexOf(selectedAxis)];
        series.append(svgElement('circle', { class: 'plotter-node', cx: x, cy: y, r: 4 }));
      }
    }

    for (const scenario of records) {
      const distances = scenarioDistances(scenario);
      const signature = scenarioSignature(scenario);
      if (!groups.has(signature)) groups.set(signature, []);
      const matching = groups.get(signature);
      matching.push(scenario);
      const noise = inkNoise(scenario.id);
      const limit = perimeter ? radii.at(-1) : Math.max(...distances);
      if (!clips.has(limit)) {
        const id = `${clipPrefix}-${clips.size}`;
        const clip = svgElement('clipPath', { id });
        clip.append(svgElement('circle', { cx: center, cy: center, r: limit }));
        defs.append(clip);
        clips.set(limit, id);
      }
      const vary = inkVariation(limit, inkOffsets.get(scenario.id), noise);
      const { d, apices } = perimeter ? perimeterPath(scenario, vary) : axialPath(distances, vary);
      const path = svgElement('path', {
        class: 'plotter-line',
        d,
        style: `--plotter-ink-width: ${(1.29 + 0.23 * noise()).toFixed(2)}`,
        'clip-path': `url(#${clips.get(limit)})`,
      });

      const trace = svgElement('a', {
        class: 'plotter-series',
        href: scenarioLink(scenario),
        'aria-label': `Scenario ${scenarioLabel(scenario)}`,
        'aria-controls': preview.id,
      });
      trace.append(svgElement('title', {}, scenarioLabel(scenario)), path);

      const hit = svgElement('path', { class: 'plotter-hit', d });
      trace.append(hit);
      if (selectedAxis) {
        const { x, y } = apices[axes.indexOf(selectedAxis)];
        trace.append(svgElement('circle', { class: 'plotter-node', cx: x, cy: y, r: 4 }));
      }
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

  function makeCard(records, title, subtitle, scenario, frequency) {
    const figure = document.createElement('figure');
    figure.className = 'plotter-card';
    const caption = document.createElement('figcaption');
    const heading = document.createElement(scenario ? 'a' : 'h2');
    if (scenario) {
      heading.href = scenarioLink(scenario);
      heading.title = `${scenario.type} · ${formatScenarioValue(scenario.total)}/16`;
    }
    heading.textContent = title;
    caption.append(heading);
    if (scenario) {
      const occurrences = document.createElement('span');
      occurrences.className = 'plotter-card-frequency';
      occurrences.title = frequency === 1 ? '1 scenario con questi valori' : `${frequency} scenari con questi valori`;
      occurrences.setAttribute('aria-label', occurrences.title);
      occurrences.textContent = `×${frequency}`;
      caption.append(occurrences);
    }
    if (subtitle) {
      const small = document.createElement('span');
      small.textContent = subtitle;
      caption.append(small);
    }
    if (scenario) {
      const score = document.createElement('span');
      score.className = 'plotter-card-score';
      score.textContent = heading.title;
      caption.append(score);
    }
    figure.append(caption, drawChart(records, scenario ? scenarioLabel(scenario) : title));
    return figure;
  }

  function byDay(records) {
    const groups = new Map();
    for (const record of records) {
      const { day } = scenarioOccurrence(record);
      if (!groups.has(day)) groups.set(day, []);
      groups.get(day).push(record);
    }
    const days = [...groups.keys()].filter(Boolean).sort();
    if (groups.has('')) days.push('');
    return days.map(day => {
      const group = groups.get(day);
      return makeCard(group, day ? formatScenarioDay(day) : 'Senza data', scenarioCount(group.length));
    });
  }

  function scenarioCount(count) {
    return count === 1 ? '1 scenario' : `${count} scenari`;
  }

  function individualCards(records) {
    const groups = new Map();
    for (const record of records) {
      const key = scenarioSignature(record);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(record);
    }
    const direction = order.value === 'descending' ? -1 : 1;
    return [...groups.values()]
      .sort((first, second) => direction * (first.length - second.length))
      .flatMap(group => group.map(record => {
        const { day } = scenarioOccurrence(record);
        return makeCard([record], record.id, day ? formatScenarioDay(day) : '', record, group.length);
      }));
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

  function render() {
    const total = SCENARIO_RECORDS.length;
    const requestedType = scenarioTypeFilter.value;
    const records = requestedType
      ? SCENARIO_RECORDS.filter(scenario => scenario.type === requestedType)
      : SCENARIO_RECORDS;

    countLabel.textContent = records.length === total
      ? scenarioCount(total)
      : `${records.length} di ${total} scenari`;
    if (SCENARIO_RECORDS_ARE_EXAMPLES) countLabel.textContent += ' · Dati di esempio';
    message.textContent = '';
    if (!records.length) message.textContent = 'Nessuno scenario corrisponde ai filtri.';
    else if (mode === 'day' && records.some(record => !scenarioOccurrence(record).day)) {
      message.textContent = 'Gli scenari senza data di raccolta sono riuniti in «Senza data».';
    }
    message.hidden = !message.textContent;
    zoom.hidden = !zoomSteps[mode] || !records.length;
    order.closest('label').hidden = mode !== 'individual';
    results.className = `plotter-results plotter-results--${mode === 'mean' ? 'all' : mode}`;
    traces.clear();

    if (!records.length) results.replaceChildren();
    else if (mode === 'day') results.replaceChildren(...byDay(records));
    else if (mode === 'individual') results.replaceChildren(...individualCards(records));
    else {
      const mean = mode === 'mean' ? meanScenario(records) : null;
      const title = mean ? 'Scenario medio' : 'Grafico cumulativo';
      const graph = drawChart(mean ? [] : records, `${title} · ${scenarioCount(records.length)}`, mean);
      const viewport = document.createElement('div');
      viewport.className = 'plotter-overview';
      viewport.tabIndex = 0;
      viewport.setAttribute('role', 'region');
      viewport.setAttribute('aria-label', title);
      viewport.append(graph);
      results.replaceChildren(viewport);
      if (mean) results.prepend(meanValues(mean));
      sizeOverview();
    }
    setZoom(zoomIndices[mode], true);
    showPreview(traces.has(selection?.id) ? selection : null);
  }

  for (const button of modes) {
    button.addEventListener('click', () => {
      mode = button.dataset.mode;
      for (const choice of modes) choice.setAttribute('aria-pressed', String(choice === button));
      render();
    });
  }

  for (const button of layouts) {
    button.addEventListener('click', () => {
      layout = button.dataset.layout;
      for (const choice of layouts) choice.setAttribute('aria-pressed', String(choice === button));
      render();
    });
  }

  parameter.addEventListener('change', render);
  scenarioTypeFilter.addEventListener('change', render);
  order.addEventListener('change', render);
  zoomOut.addEventListener('click', () => setZoom(zoomIndices[mode] - 1));
  zoomIn.addEventListener('click', () => setZoom(zoomIndices[mode] + 1));
  zoomFit.addEventListener('click', fitZoom);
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
    if (event.key === 'Escape' && selection) closePreview();
  });
  window.addEventListener('resize', sizeOverview);
  new ResizeObserver(sizeOverview).observe(document.querySelector('.plotter-toolbar'));
  render();
});
