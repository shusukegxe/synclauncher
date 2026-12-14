'use strict';

function mpInit() {
  if (mp.inited) return;
  mp.inited = true;
  const by = (id) => document.getElementById(id);
  const version = by('mpVersion'),
    loader = by('mpLoader'),
    query = by('mpQuery'),
    category = by('mpCat'),
    sort = by('mpSort');
  const list = by('mpExplore'),
    count = by('mpCount'),
    more = document.createElement('button');
  more.className = 'btn btn-ghost';
  more.id = 'mpMore';
  const number = (n) => n.toLocaleString('es-MX');
  function node(tag, text, cls) {
    const e = document.createElement(tag);
    e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  function renderSelection() {
    const target = by('mpMods');
    target.replaceChildren();
    const names = new Set(mp.mods.map((m) => m.slug));
    list.querySelectorAll('[data-slug]').forEach((row) => {
      const added = names.has(row.dataset.slug);
      row.classList.toggle('inPack', added);
      const b = row.querySelector('button');
      b.disabled = added;
      b.textContent = added ? '✓ Agregado' : '+ Agregar';
    });
    for (const m of mp.mods) {
      const remove = node('button', '×');
      remove.setAttribute('aria-label', 'Quitar ' + m.name);
      remove.onclick = () => {
        if (mp.busy) return;
        mp.mods = mp.mods.filter((other) => other !== m);
        renderSelection();
      };
      const chip = node('span', m.name, 'chosenMod');
      chip.append(remove);
      target.append(chip);
    }
    if (!mp.mods.length)
      target.append(node('span', 'Agregá mods de la lista para empezar.', 'dim small'));
    by('privateDetails').hidden = true;
    by('jumpSelection').textContent = 'Ver selección (' + mp.mods.length + ') ↓';
  }
  by('jumpSelection').onclick = () => by('mpSelectedTitle').scrollIntoView({ block: 'start' });
  function modRow(hit) {
    const row = node('div', '', 'catalogMod');
    row.dataset.slug = hit.slug;
    const icon = node('div', hit.title.slice(0, 1), 'modIcon');
    if (hit.icon_url) {
      const img = new Image();
      img.alt = '';
      img.width = img.height = 36;
      img.decoding = 'async';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.onerror = () => (icon.textContent = hit.title.slice(0, 1));
      img.src = hit.icon_url;
      icon.replaceChildren(img);
    }
    const detail = document.createElement('div');
    detail.append(node('strong', hit.title), node('p', hit.description || '', 'dim small'));
    const button = node('button', '+ Agregar', 'copy-mini');
    button.onclick = () => {
      if (mp.busy || mp.mods.some((m) => m.slug === hit.slug)) return;
      mp.mods.push({ slug: hit.slug, name: hit.title });
      renderSelection();
    };
    row.append(icon, detail, node('span', '↓ ' + number(hit.downloads || 0), 'dim small'), button);
    return row;
  }

  let request, delay, session;
  function reset(wait = 0) {
    clearTimeout(delay);
    request?.abort();
    session = null;
    list.replaceChildren(more);
    list.scrollTop = 0;
    more.disabled = true;
    more.textContent = 'Buscando…';
    count.textContent = mp.v + ' · ' + loader.selectedOptions[0].textContent;
    delay = setTimeout(() => {
      const facets = [['versions:' + mp.v], ['categories:' + mp.loader], ['project_type:mod']];
      if (category.value) facets.push(['categories:' + category.value]);
      const q = query.value.trim();
      const index = sort.value === 'auto' ? (q ? 'relevance' : 'downloads') : sort.value;
      session = {
        offset: 0,
        lastScroll: 0,
        seen: new Set(),
        params: { facets: JSON.stringify(facets), query: q, index, limit: '12' },
      };
      load();
    }, wait);
  }
  function nearEnd() {
    const s = session;
    if (!s) return;
    const top = list.scrollTop;
    const down = top > s.lastScroll;
    s.lastScroll = top;
    if (!down || s.failed || !list.clientHeight || list.scrollHeight <= list.clientHeight) return;
    if (list.scrollHeight - top - list.clientHeight <= 120) load();
  }
  async function load() {
    const s = session;
    if (!s || s.busy || s.done) return;
    s.busy = true;
    s.failed = false;
    more.disabled = true;
    more.textContent = 'Cargando…';
    const controller = new AbortController();
    request = controller;
    const timer = setTimeout(() => controller.abort(), 18000);
    try {
      const params = new URLSearchParams({ ...s.params, offset: s.offset });
      const response = await fetch(MR + '/search?' + params, { signal: controller.signal });
      if (!response.ok) throw Error('Modrinth ' + response.status);
      const data = await response.json();
      if (s !== session) return;
      const fragment = document.createDocumentFragment();
      for (const hit of data.hits) {
        if (s.seen.has(hit.project_id)) continue;
        fragment.append(modRow(hit));
        s.seen.add(hit.project_id);
      }
      list.insertBefore(fragment, more);
      s.offset += data.hits.length;
      s.done = !data.hits.length || s.offset >= data.total_hits;
      count.textContent =
        number(s.seen.size) +
        ' de ' +
        number(data.total_hits) +
        ' mods · ' +
        mp.v +
        ' · ' +
        loader.selectedOptions[0].textContent;
      more.textContent = s.done
        ? s.seen.size
          ? 'Fin de la lista'
          : 'Sin resultados. Cambiá los filtros.'
        : 'Cargar más';
      more.disabled = s.done;
      const names = new Set(mp.mods.map((m) => m.slug));
      for (const row of list.querySelectorAll('[data-slug]')) {
        if (!names.has(row.dataset.slug)) continue;
        row.classList.add('inPack');
        row.lastChild.disabled = true;
        row.lastChild.textContent = '✓ Agregado';
      }
    } catch (e) {
      if (s !== session) return;
      s.failed = true;
      more.disabled = false;
      more.textContent = 'No se pudo cargar · Reintentar';
    } finally {
      clearTimeout(timer);
      s.busy = false;
    }
  }
  more.onclick = load;
  list.addEventListener('scroll', nearEnd, { passive: true });
  query.oninput = () => reset(300);
  query.onkeydown = (e) => {
    if (e.key === 'Enter') reset();
  };
  by('mpSearchBtn').onclick = category.onchange = sort.onchange = () => reset();

  const labels = {
    release: 'Normales',
    snapshot: 'Snapshots',
    pre: 'Preliminares',
    rc: 'RC',
    old_beta: 'Beta',
    old_alpha: 'Alpha',
  };
  const kinds = Object.keys(labels);
  let catalog = Array.from(version.options, (o) => ({ id: o.value, type: 'release' }));
  const find = by('versionQuery'),
    hits = by('versionHits');
  let enabled = ['release'];
  try {
    const stored = JSON.parse(localStorage.getItem('sync.version.types.v2'));
    if (Array.isArray(stored) && stored.some((k) => kinds.includes(k)))
      enabled = kinds.filter((k) => stored.includes(k));
  } catch {}
  function kind(v) {
    if (v.type !== 'snapshot') return v.type;
    if (/(?:^|[- ])pre(?:[- ]?release)?[- ]*\d+/i.test(v.id)) return 'pre';
    if (/(?:^|[- ])(?:rc|release candidate)[- ]*\d+/i.test(v.id)) return 'rc';
    return 'snapshot';
  }
  function change(v, l) {
    if (v === mp.v && l === mp.loader) return true;
    if (
      mp.busy ||
      (mp.mods.length && !confirm('Cambiar de versión o cargador vacía la selección. ¿Continuar?'))
    ) {
      version.value = mp.v;
      loader.value = mp.loader;
      return false;
    }
    mp.v = v;
    mp.loader = l;
    mp.mods = [];
    renderSelection();
    reset();
    return true;
  }
  function draw() {
    const allowed = catalog.filter((v) => enabled.includes(kind(v)));
    if (!allowed.length) return;
    by('versionLabel').textContent =
      enabled.length === 1 && enabled[0] === 'release'
        ? 'Solo normales'
        : enabled.length === kinds.length
          ? 'Todas'
          : enabled.map((k) => labels[k]).join(', ');
    version.replaceChildren(...allowed.map((v) => new Option(v.id, v.id)));
    version.value = mp.v;
    for (const c of by('versionTypes').querySelectorAll('input')) c.checked = enabled.includes(c.value);
    showMatches();
  }
  function setTypes(next) {
    if (!next.length) next = ['release'];
    const first = catalog.find((v) => next.includes(kind(v)));
    if (!first) {
      toast('Todavía no hay versiones de ese tipo disponibles.');
      draw();
      return;
    }
    if (!catalog.some((v) => v.id === mp.v && next.includes(kind(v))) && !change(first.id, mp.loader)) {
      draw();
      return;
    }
    enabled = next;
    try {
      localStorage.setItem('sync.version.types.v2', JSON.stringify(next));
    } catch {}
    find.value = '';
    draw();
  }
  function showMatches() {
    const q = find.value.trim().toLowerCase().replaceAll(',', '.');
    const compact = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const score = (id) =>
      !q
        ? 1
        : id.toLowerCase() === q
          ? 0
          : compact(id) === q
            ? 1
            : id.toLowerCase().startsWith(q)
              ? 2
              : id.toLowerCase().includes(q)
                ? 3
                : !q.includes('.') && compact(id).startsWith(q)
                  ? 4
                  : 9;
    const results = Array.from(version.options, (o) => o.value)
      .filter((id) => score(id) < 9)
      .sort((a, b) => score(a) - score(b));
    hits.replaceChildren();
    if (!results.length) hits.textContent = 'Sin resultados con estos filtros.';
    for (const id of results.slice(0, q ? 50 : 8)) {
      const b = node('button', id, 'copy-mini');
      b.setAttribute('aria-pressed', id === mp.v);
      b.onclick = () => {
        if (change(id, mp.loader)) {
          version.value = id;
          find.value = '';
          showMatches();
        }
      };
      hits.append(b);
    }
  }
  for (const key of kinds) {
    const label = document.createElement('label'),
      c = document.createElement('input');
    c.type = 'checkbox';
    c.value = key;
    c.onchange = () => setTypes(kinds.filter((k) => (k === key ? c.checked : enabled.includes(k))));
    label.append(c, labels[key]);
    by('versionTypes').append(label);
  }
  by('normalOnly').onclick = () => setTypes(['release']);
  by('allTypes').onclick = () => setTypes(kinds);
  find.oninput = showMatches;
  find.onkeydown = (e) => {
    if (e.key === 'Enter' && find.value.trim()) hits.querySelector('button')?.click();
  };
  loader.onchange = version.onchange = () => {
    change(version.value, loader.value);
    showMatches();
  };
  draw();
  renderSelection();
  reset();
  function applyCatalog(versions) {
    if (
      !Array.isArray(versions) ||
      !versions.some((v) => v.type === 'release') ||
      !versions.every((v) => typeof v.id === 'string' && kinds.includes(v.type))
    )
      return;
    catalog = versions;
    if (!catalog.some((v) => v.id === mp.v)) catalog.push({ id: mp.v, type: 'release' });
    if (!catalog.some((v) => v.id === mp.v && enabled.includes(kind(v)))) {
      const first = catalog.find((v) => enabled.includes(kind(v)));
      if (first && !mp.mods.length && !mp.busy) change(first.id, mp.loader);
      else enabled = ['release'];
    }
    draw();
  }
  try {
    applyCatalog(JSON.parse(localStorage.getItem('sync.java.types')));
  } catch {}
  fetchTO('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', {}, 12000)
    .then((r) => r.json())
    .then((data) => {
      const versions = data.versions.map(({ id, type }) => ({ id, type }));
      applyCatalog(versions);
      localStorage.setItem('sync.java.types', JSON.stringify(versions));
    })
    .catch(() => {});
}
