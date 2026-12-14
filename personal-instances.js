'use strict';

const localInstances = (() => {
  const byId = (id) => document.getElementById(id);
  const cachedKey = 'sync.verifiedInstances.v1';
  const pendingKey = 'sync.pendingPack.v1';
  const hasPicker = typeof window.showDirectoryPicker === 'function';
  let folder,
    timer,
    running = false;

  function stored(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  }

  function installed() {
    const entries = stored(cachedKey);
    return Array.isArray(entries)
      ? entries.filter((i) => i && /^pack-[\p{L}\p{Nd}_.-]{2,35}$/u.test(i.id))
      : [];
  }

  function message(text) {
    byId('privateStatus').textContent = text;
  }

  const hiddenKey = 'sync.removed.v1';
  function removed() {
    const ids = stored(hiddenKey);
    return new Set(Array.isArray(ids) ? ids : []);
  }
  function renderPill(instance, button) {
    const group = document.createElement('span');
    group.className = 'personalChip';
    const remove = document.createElement('button');
    remove.className = 'removePack';
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = 'Borrar ' + instance.nombre + ' de la lista';
    remove.setAttribute('aria-label', remove.title);
    remove.onclick = () => {
      if (
        !confirm(
          '¿Borrar «' +
            instance.nombre +
            '» de My packs en este navegador? Se conservan los mundos y los archivos del juego.',
        )
      )
        return;
      const ids = removed();
      ids.add(instance.id);
      localStorage.setItem(hiddenKey, JSON.stringify([...ids]));
      if (state.inst === instance.id) {
        state.inst = state.insts.find((i) => !i.private)?.id;
        if (state.inst) localStorage.setItem('inst', state.inst);
        else localStorage.removeItem('inst');
      }
      merge();
      toast('Pack borrado de la lista');
    };
    group.append(button, remove);
    byId('personalPills').append(group);
  }
  function merge() {
    if (!state.insts) return;
    const shared = state.insts.filter((i) => !i.private);
    const ids = removed();
    byId('restorePacks').hidden = !installed().some((i) => ids.has(i.id));
    const personal = installed().filter(
      (i) => !ids.has(i.id) && !shared.some((other) => other.id === i.id),
    );
    state.insts = [...shared, ...personal.map((i) => ({ ...i, private: true }))];
    const chosen = localStorage.getItem('inst');
    if (state.insts.some((i) => i.id === chosen)) state.inst = chosen;
    if (!state.insts.some((i) => i.id === state.inst)) state.inst = shared[0]?.id;
    renderInst();
  }

  function pending() {
    const p = stored(pendingKey);
    return p && /^sync_[a-f0-9]{20}$/.test(p.file) ? p : null;
  }

  function showPending() {
    const p = pending();
    byId('privateInstall').hidden = !p;
    byId('privateFile').textContent = p ? p.nombre + ' · ' + p.file + '.json' : '';
    if (p)
      message(
        'Abrí el instalador cuando el archivo esté en la carpeta packs. Al finalizar, verificá la instalación.',
      );
  }

  async function importRegistry(file) {
    if (file.name !== 'instances-local.json' || file.size > 5000000)
      throw Error('Elegí instances-local.json de mc/cache.');
    const definitions = JSON.parse((await file.text()).replace(/^\uFEFF/, '')).instances;
    if (!definitions || typeof definitions !== 'object' || Array.isArray(definitions))
      throw Error('Registro de Sync inválido.');
    const entries = [];
    for (const [id, d] of Object.entries(definitions)) {
      if (
        !/^pack-[\p{L}\p{Nd}_.-]{2,35}$/u.test(id) ||
        d?.ruta !== 'no-sync' ||
        typeof d.nombre !== 'string' ||
        typeof d.version !== 'string' ||
        typeof d.loader !== 'string'
      )
        continue;
      entries.push({ id, nombre: d.nombre, version: d.version, loader: d.loader });
    }
    localStorage.setItem(cachedKey, JSON.stringify(entries));
    const p = pending();
    const found =
      p && entries.find((i) => i.id === p.id && i.version === p.version && i.loader === p.loader);
    if (found) {
      localStorage.setItem('inst', found.id);
      localStorage.removeItem(pendingKey);
      clearInterval(timer);
      showPending();
    }
    merge();
    message(
      found
        ? found.nombre + ' instalada. Abrí Inicio y pulsá JUGAR.'
        : entries.length +
            ' instancias locales detectadas.' +
            (p ? ' La instalación pendiente aún no figura en este registro.' : ''),
    );
    if (found) toast(found.nombre + ' lista para jugar');
    return entries;
  }

  async function registry(root) {
    const mc = await root.getDirectoryHandle('mc');
    const cache = await mc.getDirectoryHandle('cache');
    const handle = await cache.getFileHandle('instances-local.json');
    return importRegistry(await handle.getFile());
  }

  const access = { mode: 'readwrite' };
  async function rememberedRoot() {
    return folder || (await idbGet('privateRoot').catch(() => null)) || state.dir || state.needsPerm;
  }

  async function connect(change = false) {
    const root =
      (!change && (await rememberedRoot())) ||
      (await window.showDirectoryPicker({ id: 'sync-installation', ...access }));
    let permission = await root.queryPermission(access);
    if (permission === 'prompt') permission = await root.requestPermission(access);
    if (permission !== 'granted') {
      throw Error('Acceso denegado. Revisá los permisos del sitio o elegí otra carpeta de Sync.');
    }
    try {
      await root.getFileHandle('SyncApp.exe');
    } catch {
      throw Error('Elegí la carpeta que contiene SyncApp.exe, no la subcarpeta packs.');
    }
    folder = root;
    byId('privateFolder').textContent = 'Cambiar carpeta';
    byId('privateAccess').textContent = 'Carpeta autorizada · ' + root.name + '/packs';
    try {
      await idbSet('privateRoot', root);
    } catch {
      byId('privateAccess').textContent += ' · Solo durante esta sesión';
    }
    return root;
  }

  async function restoreAccess() {
    const root = await rememberedRoot();
    if (!root || folder) return;
    byId('privateFolder').textContent = 'Cambiar carpeta';
    if ((await root.queryPermission(access)) !== 'granted') {
      byId('privateAccess').textContent = 'Se solicitará permiso para escribir en ' + root.name + '.';
      return;
    }
    await root.getFileHandle('SyncApp.exe');
    if (folder) return;
    folder = root;
    byId('privateAccess').textContent = 'Carpeta autorizada · ' + root.name + '/packs';
    if (pending()) await registry(root);
  }

  async function verify() {
    const root = folder || state.dir;
    if (!root) {
      byId('privateRegistry').click();
      return;
    }
    try {
      await registry(root);
    } catch {
      message('Seleccioná mc/cache/instances-local.json de la carpeta de Sync.');
      byId('privateRegistry').click();
    }
  }

  async function builds(pack, selected) {
    const params = new URLSearchParams({
      loaders: JSON.stringify([pack.loader]),
      game_versions: JSON.stringify([pack.version]),
    });
    const cache = new Map(),
      names = new Map();
    const compatible = (v) => v.loaders.includes(pack.loader) && v.game_versions.includes(pack.version);
    async function get(path) {
      if (cache.has(path)) return cache.get(path);
      const response = await fetchTO(MR + path, { cache: 'no-store' }, 20000);
      if (!response.ok)
        throw Error('Modrinth respondió ' + response.status + ' al consultar ' + path.split('?')[0]);
      const data = await response.json();
      cache.set(path, data);
      return data;
    }
    async function options(id) {
      const path = '/project/' + encodeURIComponent(id) + '/version?' + params;
      if (cache.has(path)) return cache.get(path);
      const data = (await get(path)).filter(compatible);
      data.sort(
        (a, b) =>
          Number(b.version_type === 'release') - Number(a.version_type === 'release') ||
          Date.parse(b.date_published) - Date.parse(a.date_published),
      );
      for (const v of data) {
        cache.set('/version/' + v.id, v);
        cache.set('/project/' + v.project_id + '/version?' + params, data);
      }
      cache.set(path, data);
      return data;
    }
    const roots = new Map();
    for (const slug of new Set(selected)) {
      message('Buscando versiones compatibles de ' + slug + '…');
      const [v] = await options(slug);
      if (!v) throw Error('Sin versión de ' + slug + ' para ' + pack.loader + ' ' + pack.version);
      names.set(v.project_id, slug);
      roots.set(v.project_id, {
        project_id: v.project_id,
        priority: v.dependencies.filter((d) => d.dependency_type === 'required').length,
      });
    }
    const describe = (v) => (names.get(v.project_id) || v.name || v.project_id) + ' ' + v.version_number;
    const conflict = (reason, ...ids) => ({ reason, ids: new Set(ids.filter(Boolean)) });
    const blocks = (v, other) =>
      v.dependencies.some(
        (d) =>
          d.dependency_type === 'incompatible' &&
          (d.version_id ? d.version_id === other.id : d.project_id === other.project_id),
      );
    let steps = 0;
    async function solve(todo, chosen) {
      while (todo.length) {
        if (++steps > 50000) throw Error('Demasiadas combinaciones. Probá con menos mods a la vez.');
        const [dep, ...rest] = todo;
        const pin = dep.version_id;
        const fixed = pin ? await get('/version/' + encodeURIComponent(pin)) : null;
        const id = dep.project_id || fixed?.project_id;
        const parent = dep.parent;
        const label = names.get(id) || fixed?.name || id;
        if (!id) return conflict('Dependencia manual de ' + describe(parent), parent.project_id);
        if (fixed && (!compatible(fixed) || fixed.project_id !== id))
          return conflict(
            describe(parent) + ' requiere una versión incompatible de ' + label,
            parent.project_id,
          );
        const existing = chosen.get(id);
        if (existing) {
          if (pin && existing.id !== pin)
            return conflict(
              describe(parent) +
                ' requiere ' +
                describe(fixed) +
                ' y entra en conflicto con ' +
                describe(existing),
              parent.project_id,
              id,
            );
          todo = rest;
          continue;
        }
        message('Resolviendo ' + label + ' · ' + chosen.size + ' versiones elegidas');
        const candidates = fixed ? [fixed] : await options(id);
        const failed = conflict(
          'No hay versión compatible de ' + label + ' para ' + pack.loader + ' ' + pack.version,
          parent?.project_id,
        );
        let first = true;
        for (const v of candidates) {
          const clash = [...chosen.values()].find((other) => blocks(v, other) || blocks(other, v));
          let result;
          if (clash)
            result = conflict(
              describe(v) + ' es incompatible con ' + describe(clash),
              id,
              clash.project_id,
            );
          else {
            const required = v.dependencies
              .filter((d) => d.dependency_type === 'required')
              .map((d) => ({ ...d, parent: v }));
            const next = [...required, ...rest].sort(
              (a, b) => Number(!!b.version_id) - Number(!!a.version_id),
            );
            chosen.set(id, v);
            result = await solve(next, chosen);
            if (!result) return null;
            chosen.delete(id);
          }
          if (!result.ids.has(id)) return result;
          if (first) failed.reason = result.reason;
          first = false;
          for (const cause of result.ids) if (cause !== id) failed.ids.add(cause);
        }
        return failed;
      }
      return null;
    }
    const chosen = new Map();
    const failure = await solve(
      [...roots.values()].sort((a, b) => b.priority - a.priority),
      chosen,
    );
    if (failure) throw Error(failure.reason);
    const files = new Map(),
      summary = [];
    for (const [id, v] of chosen) {
      const f = v.files.find((f) => f.primary) || v.files[0];
      if (
        !f ||
        !/^https:\/\/cdn\.modrinth\.com\//.test(f.url) ||
        !/^[^\\/:]+\.jar$/i.test(f.filename) ||
        !/^[a-f0-9]{40}$/i.test(f.hashes?.sha1) ||
        !Number.isSafeInteger(f.size)
      )
        throw Error('Archivo inválido de ' + describe(v));
      if (files.has(f.filename)) throw Error('Archivo duplicado ' + f.filename);
      files.set(f.filename, { file: f.filename, url: f.url, size: f.size, sha1: f.hashes.sha1 });
      summary.push((roots.has(id) ? 'Mod · ' : 'Dependencia · ') + f.filename);
    }
    const extra = chosen.size - roots.size;
    byId('privateSummary').textContent =
      roots.size +
      (roots.size === 1 ? ' mod y ' : ' mods y ') +
      extra +
      (extra === 1 ? ' dependencia obligatoria' : ' dependencias obligatorias');
    byId('privateFiles').textContent = summary.join('\n');
    byId('privateDetails').hidden = false;
    return [...files.values()];
  }

  async function prepare() {
    if (running || mp.busy) return;
    const nombre = byId('mpNombre').value.trim();
    const clean = nombre.toLowerCase().replace(/ /g, '');
    if (!/^[a-z0-9][a-z0-9_.-]{0,33}[a-z0-9]$/.test(clean))
      return message(
        'Usá de 2 a 35 letras sin acentos o números. Podés incluir espacios, puntos y guiones.',
      );
    if (!mp.mods.length)
      return message('SyncApp requiere al menos un mod. Agregá uno compatible arriba.');
    const pack = { nombre, version: mp.v, loader: mp.loader, server: '' };
    const selected = mp.mods.map((m) => m.slug);
    // SyncApp normaliza el nombre al crear la instancia y convierte guiones en guiones bajos al leer el archivo.
    const id = 'pack-' + clean;
    const file = 'sync_' + crypto.randomUUID().replaceAll('-', '').slice(0, 20);
    if (
      pending() &&
      !confirm(
        'Hay una instalación pendiente. ¿Reemplazar su acceso rápido? El archivo anterior se conserva.',
      )
    )
      return;
    byId('privateDetails').hidden = true;
    running = true;
    mp.busy = true;
    byId('privateCreate').disabled = true;
    byId('privateFolder').disabled = true;
    try {
      let root = null;
      if (hasPicker && !state.test) {
        root = await connect();
        try {
          await registry(root);
        } catch (e) {
          if (e.name !== 'NotFoundError') throw e;
        }

        try {
          const instances = await root.getDirectoryHandle('instances');
          await instances.getDirectoryHandle(id);
          throw Error('Ya existe esa carpeta de instancia. Elegí otro nombre.');
        } catch (e) {
          if (e.name !== 'NotFoundError') throw e;
        }
      }
      if (installed().some((i) => i.id === id) || state.insts?.some((i) => i.id === id))
        throw Error('Ya existe una instancia con ese nombre. Elegí otro.');
      pack.mods = await builds(pack, selected);
      if (state.test)
        return message(
          'Prueba de compatibilidad completa. ' + pack.mods.length + ' archivos. No se instaló nada.',
        );
      const json = JSON.stringify(pack, null, 2);
      if (root) {
        const dir = await root.getDirectoryHandle('packs', { create: true });
        const handle = await dir.getFileHandle(file + '.json', { create: true });
        const writer = await handle.createWritable();
        await writer.write(json);
        await writer.close();
        if ((await (await handle.getFile()).text()) !== json)
          throw Error('Error al verificar el archivo.');
      } else {
        const link = document.createElement('a');
        link.download = file + '.json';
        link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      }
      localStorage.setItem(
        pendingKey,
        JSON.stringify({ file, id, nombre, version: pack.version, loader: pack.loader }),
      );
      showPending();
      if (root) {
        openInstaller();
      } else {
        message('Guardá el JSON en AppSync/packs y pulsá Instalar con SyncApp.');
      }
    } catch (e) {
      message(e.name === 'AbortError' ? 'Selección cancelada.' : e.message);
    } finally {
      running = false;
      mp.busy = false;
      byId('privateCreate').disabled = false;
      byId('privateFolder').disabled = false;
    }
  }

  function init() {
    byId('restorePacks').onclick = () => {
      localStorage.removeItem(hiddenKey);
      merge();
    };
    if (hasPicker && !state.test) {
      byId('privateCreate').textContent = 'Crear e instalar';
      byId('privateFolder').hidden = false;
      byId('privateAccess').textContent =
        'Autorizá la carpeta de Sync la primera vez. Si el navegador ofrece permitir siempre, podés elegirlo.';
      byId('privateFolder').onclick = async () => {
        if (running) return;
        try {
          await connect(true);
          message('Carpeta lista. Al crear la instancia se abrirá SyncApp.');
        } catch (error) {
          message(error.name === 'AbortError' ? 'Selección cancelada.' : error.message);
        }
      };
      restoreAccess().catch(() => {});
    }
    if (!hasPicker)
      byId('privateCreate').closest('.private-actions').querySelector('p').textContent =
        'Agregá al menos un mod. El JSON se descarga para guardarlo en AppSync/packs. Solo se usa en tu PC.';
    byId('privateCreate').onclick = prepare;
    byId('privateVerify').onclick = verify;
    byId('privateRegistry').onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (file)
        try {
          await importRegistry(file);
        } catch (err) {
          message(err.message);
        }
    };
    byId('privateInstall').onclick = openInstaller;
    showPending();
  }

  function openInstaller() {
    const p = pending();
    if (!p || state.test) return message('Instalación desactivada en modo prueba.');
    message(
      folder
        ? 'Pack guardado. Si SyncApp no se abre, pulsá Instalar con SyncApp.'
        : 'Esperá a que SyncApp termine y pulsá Verificar instalación.',
    );
    clearInterval(timer);
    if (folder) {
      let checks = 0;
      timer = setInterval(async () => {
        if (++checks > 120 || !pending()) return clearInterval(timer);
        try {
          await registry(folder);
        } catch {}
      }, 3000);
    }
    location.href = 'mcq://modpackfile?id=' + p.file;
  }
  return { init, merge, renderPill };
})();
