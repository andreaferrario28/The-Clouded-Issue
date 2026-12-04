document.addEventListener('DOMContentLoaded', () => {
  const stack = document.getElementById('repoStack');
  if (!stack) return;
  const stage = stack.closest('.repo-stage');
  const filterPanel = document.getElementById('repoFilters');
  const filterToggle = document.getElementById('repoFilterToggle');
  const filters = document.querySelectorAll('.repo-folders [data-folder]');
  const folders = new Map([...filters].map(button => [button.dataset.folder, button.textContent]));
  const message = document.getElementById('repoMessage');
  const connector = stage.querySelector('.repo-connector');
  const detail = document.getElementById('repoDetail');
  const detailClose = document.getElementById('repoDetailClose');
  const detailLink = document.getElementById('repoDetailLink');
  const unavailable = document.getElementById('repoDetailUnavailable');
  const searchInput = document.getElementById('repoSearch');
  const repoCount = document.getElementById('repoCount');

  const REPO_DATA = [
    // 01 Documenti Ufficiali
    {
      folder: 'documenti',
      type: 'PORTALE VIA',
      title: 'Portale S.I.L.V.I.A. — Regione Lombardia',
      desc: 'Sistema informativo lombardo per la Valutazione di Impatto Ambientale. Contiene i PAUR e le delibere per Lacchiarella e l\'hinterland.',
      source: 'Regione Lombardia',
      url: 'https://www.silvia.servizirl.it'
    },
    {
      folder: 'documenti',
      type: 'DOCUMENTO PDF',
      title: 'Studio Dispersione Inquinanti (CALPUFF)',
      desc: 'Valutazione delle emissioni in atmosfera dei 160 gruppi elettrogeni di emergenza (>150 MWt) a servizio del Data Center di Lacchiarella.',
      source: 'Istanza VIA / MASE',
      url: '#'
    },
    {
      folder: 'documenti',
      type: 'DOCUMENTO PDF',
      title: 'Relazione Idrogeologica — Comparto H2a',
      desc: 'Analisi della falda superficiale, direzione del flusso sotterraneo NNO–SSE e posizionamento dei piezometri e serbatoi di gasolio.',
      source: 'Studio Geologica (2026)',
      url: '#'
    },
    {
      folder: 'documenti',
      type: 'PARERE TECNICO',
      title: 'Rilievi Istituto Superiore di Sanità (ISS)',
      desc: 'Osservazioni del Dipartimento Ambiente e Salute su aspetti sanitari, reti idriche, applicabilità Seveso III e qualità dell\'aria.',
      source: 'ISS Roma',
      url: '#'
    },

    // 02 Comitati e Proteste
    {
      folder: 'comitati',
      type: 'COMITATO',
      title: 'Rete Stop Data Center',
      desc: 'Coordinamento di cittadini e comitati dell\'area metropolitana milanese che chiede moratoria e chiarezza sugli effetti cumulativi.',
      source: 'Milano e Hinterland',
      url: '#'
    },
    {
      folder: 'comitati',
      type: 'COMITATO',
      title: 'Comitato Stop Data Center Cornaredo',
      desc: 'Mobilitazioni locali, presidi pubblici e raccolta firme per la trasparenza sui progetti hyperscale nell\'ovest milanese.',
      source: 'Cornaredo (MI)',
      url: '#'
    },
    {
      folder: 'comitati',
      type: 'COMITATO',
      title: 'Comitato per la tutela del territorio di Cesate',
      desc: 'Campagna "Cesate non tace" a difesa delle aree verdi periurbane e della fascia adiacente alla Pineta di Cesate.',
      source: 'Cesate (MI)',
      url: '#'
    },
    {
      folder: 'comitati',
      type: 'OSSERVAZIONI',
      title: 'Controdeduzioni cittadine su isole di calore',
      desc: 'Osservazioni tecniche depositate da cittadini di Lacchiarella sulla dispersione termica ad aria e sull\'inversione termica padana.',
      source: 'Archivio MASE',
      url: '#'
    },

    // 03 Ricerca e Report
    {
      folder: 'ricerca',
      type: 'RICERCA',
      title: 'Data Scapes — CRAFT Politecnico di Milano',
      desc: 'Indagine territoriale sull\'espansione dei data center nell\'hinterland milanese e sulle criticità di reperimento dei dati pubblici.',
      source: 'Politecnico di Milano',
      url: '#'
    },
    {
      folder: 'ricerca',
      type: 'REPORT',
      title: 'Osservatorio Data Center — Politecnico di Milano',
      desc: 'Analisi economica e previsioni di crescita della domanda energetica e degli investimenti infrastrutturali in Italia fino al 2030.',
      source: 'School of Management',
      url: '#'
    },
    {
      folder: 'ricerca',
      type: 'SAGGIO',
      title: 'Atlas of AI — Kate Crawford',
      desc: 'Mappatura critica della materialità del cloud: estrazione di suolo, acqua, energia e lavoro nascosti dietro l\'intelligenza artificiale.',
      source: 'Yale University Press',
      url: '#'
    },

    // 04 Media e Inchieste
    {
      folder: 'media',
      type: 'PROGETTO WEB',
      title: 'Anatomy of an AI System',
      desc: 'Saggio visivo e mappa di data activism di Kate Crawford e Vladan Joler sul ciclo di vita materiale delle infrastrutture digitali.',
      source: 'anatomyof.ai',
      url: 'https://anatomyof.ai/'
    },
    {
      folder: 'media',
      type: 'NORMATIVA',
      title: 'Legge Regionale Lombardia n. 11/2026',
      desc: 'Disposizioni regionali in materia di consumo di suolo agricolo e compensazioni ecosistemiche per i nuovi poli data center.',
      source: 'Regione Lombardia',
      url: '#'
    }
  ];

  let activeFolder = 'all';
  let selectedFile = null;
  let movement = null;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function updateConnector() {
    if (!selectedFile) return;
    const frame = stage.getBoundingClientRect();
    const tab = selectedFile.querySelector('.repo-sheet-tab').getBoundingClientRect();
    const x = tab.right - frame.left - stage.clientLeft - 12;
    const y = tab.top + tab.height / 2 - frame.top - stage.clientTop;
    const dx = detail.offsetLeft - x;
    const dy = detail.offsetTop + 17 - y;
    connector.style.left = `${x}px`;
    connector.style.top = `${y}px`;
    connector.style.width = `${Math.hypot(dx, dy)}px`;
    connector.style.rotate = `${Math.atan2(dy, dx)}rad`;
  }

  function filePosition(file) {
    const sheet = file.getBoundingClientRect();
    const frame = stage.getBoundingClientRect();
    const x = sheet.left - frame.left - stage.clientLeft - detail.offsetLeft;
    const y = sheet.top - frame.top - stage.clientTop - detail.offsetTop;
    return `translate(${x}px, ${y}px) scale(${sheet.width / detail.offsetWidth}, ${sheet.height / detail.offsetHeight})`;
  }

  function closeDetail(returnToFile = true) {
    movement?.cancel();
    movement = null;
    const file = selectedFile;
    selectedFile = null;
    stage.classList.remove('has-detail');
    stack.inert = false;
    file?.setAttribute('aria-expanded', 'false');

    if (returnToFile && file && !reduceMotion.matches) {
      movement = detail.animate(
        [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: filePosition(file) }],
        { duration: 230, easing: 'ease-in', fill: 'forwards' }
      );
      movement.onfinish = () => {
        detail.hidden = true;
        movement.cancel();
        movement = null;
      };
    } else detail.hidden = true;
    if (returnToFile) file?.focus();
  }

  function openDetail(item, file) {
    movement?.cancel();
    selectedFile = file;
    file.setAttribute('aria-expanded', 'true');
    for (const [id, value] of Object.entries({
      repoDetailFolder: folders.get(item.folder),
      repoDetailType: item.type,
      repoDetailTitle: item.title,
      repoDetailDescription: item.desc,
      repoDetailSource: item.source,
    })) document.getElementById(id).textContent = value;

    const hasLink = Boolean(item.url && item.url !== '#');
    detailLink.hidden = !hasLink;
    unavailable.hidden = hasLink;
    if (hasLink) detailLink.href = item.url;
    else detailLink.removeAttribute('href');
    detail.hidden = false;
    stage.classList.add('has-detail');
    updateConnector();
    if (!reduceMotion.matches) {
      movement = detail.animate(
        [{ opacity: 0.6, transform: filePosition(file) }, { opacity: 1, transform: 'none' }],
        { duration: 440, easing: 'cubic-bezier(.2,.8,.2,1)' }
      );
    }
    stack.inert = true;
    detailClose.focus({ preventScroll: true });
    if (detail.offsetTop + stage.getBoundingClientRect().top < document.querySelector('.site-header').offsetHeight) {
      detail.scrollIntoView({ block: 'nearest', behavior: reduceMotion.matches ? 'instant' : 'smooth' });
    }
  }

  function makeFile(item, index) {
    const layer = document.createElement('li');
    layer.style.setProperty('--file-index', index);
    const file = document.createElement('button');
    file.type = 'button';
    file.className = 'repo-sheet';
    file.setAttribute('aria-label', item.title);
    file.setAttribute('aria-controls', detail.id);
    file.setAttribute('aria-expanded', 'false');

    const tab = document.createElement('span');
    tab.className = 'repo-sheet-tab';
    tab.textContent = item.title;
    const body = document.createElement('span');
    body.className = 'repo-sheet-body';
    const type = document.createElement('span');
    type.className = 'repo-kicker';
    type.textContent = item.type;
    const source = document.createElement('span');
    source.className = 'repo-sheet-source';
    source.textContent = item.source;
    body.append(type, source);
    file.append(tab, body);
    file.addEventListener('click', () => openDetail(item, file));
    layer.append(file);
    return layer;
  }

  function render() {
    closeDetail(false);
    const query = searchInput.value.trim().toLocaleLowerCase('it');
    const displayedFolder = query ? 'all' : activeFolder;
    for (const filter of filters) filter.setAttribute('aria-pressed', String(filter.dataset.folder === displayedFolder));
    const filtered = REPO_DATA.filter(item => {
      if (!query) return activeFolder === 'all' || item.folder === activeFolder;
      return [item.title, item.desc, item.source, item.type].some(value =>
        value.toLocaleLowerCase('it').includes(query)
      );
    });
    repoCount.textContent = filtered.length === 1 ? '1 file' : `${filtered.length} file`;
    message.hidden = filtered.length > 0;
    stage.style.setProperty('--last-file', Math.max(0, filtered.length - 1));
    stack.replaceChildren(...filtered.map(makeFile));
  }

  for (const filter of filters) {
    filter.addEventListener('click', () => {
      activeFolder = filter.dataset.folder;
      searchInput.value = '';
      render();
    });
  }

  searchInput.addEventListener('input', render);
  filterToggle.addEventListener('click', () => {
    filterPanel.showModal();
    filterToggle.setAttribute('aria-expanded', 'true');
  });
  filterPanel.addEventListener('close', () => {
    filterToggle.setAttribute('aria-expanded', String(filterPanel.open));
    if (!filterPanel.open) filterToggle.focus({ preventScroll: true });
  });
  filterPanel.addEventListener('click', event => {
    if (event.target !== filterPanel) return;
    const { left, right, top, bottom } = filterPanel.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
      filterPanel.close();
    }
  });
  detailClose.addEventListener('click', () => closeDetail());
  stage.addEventListener('click', event => {
    if (selectedFile && !stack.contains(event.target) && !detail.contains(event.target)) closeDetail();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !filterPanel.open && selectedFile) closeDetail();
  });
  new ResizeObserver(updateConnector).observe(stage);
  render();
});
