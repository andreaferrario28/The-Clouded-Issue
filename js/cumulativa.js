document.addEventListener('DOMContentLoaded', () => {
  const results = document.getElementById('plotterResults');
  const message = document.getElementById('plotterMessage');
  const countLabel = document.getElementById('scenarioCount');
  const parameter = document.getElementById('plotterParameter');
  const level = document.getElementById('plotterLevel');
  const modes = document.querySelectorAll('.plotter-modes [data-mode]');
  const preview = document.getElementById('plotterPreview');
  const previewCode = document.getElementById('plotterPreviewCode');
  const previewData = document.getElementById('plotterPreviewData');
  const previewLink = document.getElementById('plotterPreviewLink');
  const zoom = document.getElementById('plotterZoom');
  const zoomOut = document.getElementById('plotterZoomOut');
  const zoomIn = document.getElementById('plotterZoomIn');
  const zoomFit = document.getElementById('plotterZoomFit');
  const zoomValue = document.getElementById('plotterZoomValue');
  const zoomSteps = [0.15, 0.2, 0.25, 0.35, 0.5, 0.75, 1];
  const traces = new Map();

  const ns = 'http://www.w3.org/2000/svg';
  const center = 400;
  const radii = [92, 170, 248, 320];
  const axes = [
    { key: 'ambiente', name: 'Ambiente', x: 0, y: -1, dx: 0, dy: -10, labelX: center, labelY: 37 },
    { key: 'salute', name: 'Salute', x: 1, y: 0, dx: 10, dy: 6, labelX: 764, labelY: center, rotation: 90 },
    { key: 'energia', name: 'Energia', x: 0, y: 1, dx: 0, dy: 23, labelX: center, labelY: 777 },
    { key: 'economia', name: 'Economia', x: -1, y: 0, dx: -10, dy: 6, labelX: 36, labelY: center, rotation: -90 },
  ];
  let mode = 'all';
  let selection = null;
  let zoomIndex = zoomSteps.length - 1;

  function setZoom(index) {
    zoomIndex = Math.min(zoomSteps.length - 1, Math.max(0, index));
    const scale = zoomSteps[zoomIndex];
    results.style.setProperty('--plotter-zoom', scale);
    zoomValue.value = `${Math.round(scale * 100)}%`;
    zoomOut.disabled = zoomIndex === 0;
    zoomIn.disabled = zoomIndex === zoomSteps.length - 1;
  }

  function fitZoom() {
    const availableHeight = window.innerHeight - results.getBoundingClientRect().top;
    for (let index = zoomSteps.length - 1; index >= 0; index--) {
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

  function scenarioEllipse(scenario) {
    const [top, right, bottom, left] = axes.map(axis => radii[scenario[axis.key] - 1]);
    const horizontalShift = right - left;
    const verticalShift = bottom - top;
    const imbalance = Math.max(Math.abs(horizontalShift), Math.abs(verticalShift));
    const tiltAmount = 0.02 + 0.28 * (1 - imbalance / (radii.at(-1) - radii[0]));
    const tilt = Math.sign(horizontalShift - verticalShift || 1) * tiltAmount;

    // Il termine misto inclina l’ellisse e si annulla sui quattro assi.
    const xx = 1 / (left * right);
    const yy = 1 / (top * bottom);
    const xy = tilt * Math.sqrt(xx * yy);
    const linearX = -horizontalShift * xx;
    const linearY = -verticalShift * yy;
    const determinant = xx * yy - xy * xy;
    const offsetX = (xy * linearY - yy * linearX) / (2 * determinant);
    const offsetY = (xy * linearX - xx * linearY) / (2 * determinant);
    const scale = 2 - linearX * offsetX - linearY * offsetY;
    const difference = Math.hypot(xx - yy, 2 * xy);
    const angle = Math.atan2(2 * xy, xx - yy) * 90 / Math.PI;
    const cx = center + offsetX;
    const cy = center + offsetY;

    return {
      cx,
      cy,
      rx: Math.sqrt(scale / (xx + yy + difference)),
      ry: Math.sqrt(scale / (xx + yy - difference)),
      transform: `rotate(${angle} ${cx} ${cy})`,
    };
  }

  function scenarioLink(scenario) {
    return `mio-scenario.html?code=${encodeURIComponent(scenario.id)}`;
  }

  function scenarioLabel(scenario) {
    return [scenario.id, ...axes.map(axis => `${axis.name} ${scenario[axis.key]}/4`)].join(' · ');
  }

  function showPreview(scenario) {
    const previousTrace = traces.get(selection?.id);
    previousTrace?.classList.remove('is-highlighted');
    previousTrace?.removeAttribute('aria-current');
    selection = scenario;
    preview.hidden = !scenario;
    results.classList.toggle('has-selection', Boolean(scenario));
    if (!scenario) return;

    const trace = traces.get(scenario.id);
    trace.classList.add('is-highlighted');
    trace.setAttribute('aria-current', 'true');
    const { day, time } = scenarioOccurrence(scenario);
    const rows = [
      ['Data di inserimento', day ? formatScenarioDay(day) : 'Non disponibile'],
      ['Ora di inserimento', time || 'Non disponibile'],
      ...axes.map(axis => [axis.name, `${scenario[axis.key]}/4`]),
    ];
    previewCode.textContent = scenario.id;
    previewLink.href = scenarioLink(scenario);
    previewData.replaceChildren(...rows.flatMap(([name, value]) => {
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = name;
      description.textContent = value;
      return [term, description];
    }));
  }

  function closePreview() {
    const trace = traces.get(selection?.id);
    showPreview(null);
    trace?.focus({ preventScroll: true });
  }

  function drawChart(records, label) {
    const selectedAxis = axes.find(axis => axis.key === parameter.value);
    const graph = svgElement('svg', {
      class: 'plotter-graph',
      viewBox: '0 0 800 800',
      role: 'group',
      'aria-label': label,
    });
    const grid = svgElement('g', { class: 'plotter-grid', 'aria-hidden': 'true' });
    const labels = svgElement('g', { class: 'plotter-labels', 'aria-hidden': 'true' });
    const series = svgElement('g', { class: 'plotter-traces' });
    graph.append(grid, series, labels);

    for (const radius of radii) {
      grid.append(svgElement('circle', { cx: center, cy: center, r: radius }));
    }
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
      });
    }

    for (const scenario of records) {
      const ellipse = svgElement('ellipse', {
        class: 'plotter-line',
        ...scenarioEllipse(scenario),
      });

      const trace = svgElement('a', {
        class: 'plotter-series',
        href: scenarioLink(scenario),
        'aria-label': `Scenario ${scenarioLabel(scenario)}`,
        'aria-controls': preview.id,
      });
      trace.append(svgElement('title', {}, scenarioLabel(scenario)), ellipse);

      const hit = ellipse.cloneNode();
      hit.setAttribute('class', 'plotter-hit');
      trace.append(hit);
      if (selectedAxis) {
        const { x, y } = point(selectedAxis, radii[scenario[selectedAxis.key] - 1]);
        trace.append(svgElement('circle', { class: 'plotter-node', cx: x, cy: y, r: 4 }));
      }
      trace.addEventListener('click', event => {
        if (selection === scenario) return;
        event.preventDefault();
        showPreview(scenario);
      });
      traces.set(scenario.id, trace);
      series.append(trace);
    }
    return graph;
  }

  function makeCard(records, title, subtitle, scenario) {
    const figure = document.createElement('figure');
    figure.className = 'plotter-card';
    const caption = document.createElement('figcaption');
    const heading = document.createElement(scenario ? 'a' : 'h2');
    if (scenario) heading.href = scenarioLink(scenario);
    heading.textContent = title;
    caption.append(heading);
    if (subtitle) {
      const small = document.createElement('span');
      small.textContent = subtitle;
      caption.append(small);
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

  function render() {
    const total = SCENARIO_RECORDS.length;
    const requestedLevel = Number(level.value);
    const records = SCENARIO_RECORDS.filter(scenario =>
      !requestedLevel || axes.some(axis =>
        (!parameter.value || axis.key === parameter.value) && scenario[axis.key] === requestedLevel
      )
    );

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
    zoom.hidden = mode !== 'individual' || !records.length;
    results.className = `plotter-results plotter-results--${mode}`;
    traces.clear();

    if (!records.length) results.replaceChildren();
    else if (mode === 'day') results.replaceChildren(...byDay(records));
    else if (mode === 'individual') {
      results.replaceChildren(...records.map(record => {
        const { day } = scenarioOccurrence(record);
        return makeCard([record], record.id, day ? formatScenarioDay(day) : '', record);
      }));
    } else {
      const graph = drawChart(records, `Grafico cumulativo · ${scenarioCount(records.length)}`);
      results.replaceChildren(graph);
    }
    showPreview(records.includes(selection) ? selection : null);
  }

  for (const button of modes) {
    button.addEventListener('click', () => {
      mode = button.dataset.mode;
      for (const choice of modes) choice.setAttribute('aria-pressed', String(choice === button));
      render();
    });
  }

  parameter.addEventListener('change', render);
  level.addEventListener('change', render);
  zoomOut.addEventListener('click', () => setZoom(zoomIndex - 1));
  zoomIn.addEventListener('click', () => setZoom(zoomIndex + 1));
  zoomFit.addEventListener('click', fitZoom);
  preview.querySelector('button').addEventListener('click', closePreview);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && selection) closePreview();
  });
  setZoom(zoomIndex);
  render();
});
