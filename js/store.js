// Données de l'appli : tout est d'abord enregistré sur l'appareil (fonctionne hors connexion),
// puis envoyé à Supabase dès que la connexion le permet.
import { createClient } from './vendor/libs.js';
import { SUPABASE_URL, SUPABASE_KEY, BUCKET } from './config.js';

export const DEMO = new URLSearchParams(location.search).has('demo');
export const sb = DEMO ? null : createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/* ---------- Petite base locale (IndexedDB) ---------- */
const DB_NAME = DEMO ? 'atelier-guigui-demo' : 'atelier-guigui';
let dbp;
function openDb() {
  return dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('items', { keyPath: 'id' });
      db.createObjectStore('meta');
      db.createObjectStore('blobs');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(store, mode, fn) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req && 'result' in req ? req.result : undefined);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
const idb = {
  all: (s) => tx(s, 'readonly', (o) => o.getAll()),
  keys: (s) => tx(s, 'readonly', (o) => o.getAllKeys()),
  get: (s, k) => tx(s, 'readonly', (o) => o.get(k)),
  put: (s, v, k) => tx(s, 'readwrite', (o) => (k === undefined ? o.put(v) : o.put(v, k))),
  putMany: (s, arr) => tx(s, 'readwrite', (o) => { arr.forEach((v) => o.put(v)); }),
  del: (s, k) => tx(s, 'readwrite', (o) => o.delete(k)),
  clear: (s) => tx(s, 'readwrite', (o) => o.clear()),
};

/* ---------- État en mémoire ---------- */
const items = new Map();
const listeners = new Set();
let notifyTimer;
function notify() {
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => listeners.forEach((fn) => fn()), 30);
}
export const status = { online: navigator.onLine, syncing: false, pending: 0, lastSync: null, error: null, user: null };
const statusListeners = new Set();
function setStatus(p) { Object.assign(status, p); statusListeners.forEach((fn) => fn(status)); }
export const onStatus = (fn) => { statusListeners.add(fn); fn(status); return () => statusListeners.delete(fn); };

export const uid = () => crypto.randomUUID();
// identifiant de cet appareil : sert à ne pas se notifier soi-même
export const DEVICE = (() => { try { let d = localStorage.getItem('device'); if (!d) { d = crypto.randomUUID().slice(0, 8); localStorage.setItem('device', d); } return d; } catch { return 'x'; } })();
const nowIso = () => new Date().toISOString();
const clone = (o) => JSON.parse(JSON.stringify(o));

function publicRow(it) {
  const { _dirty, _ts, user_id, ...row } = it;
  return row;
}

async function persist(it) {
  it._dirty = !DEMO;
  it._ts = Date.now();
  if (DEMO) it.updated_at = nowIso();
  items.set(it.id, it);
  await idb.put('items', it);
  countPending();
  notify();
  schedulePush();
  return it;
}

function countPending() {
  let n = 0;
  items.forEach((it) => { if (it._dirty) n++; });
  setStatus({ pending: n + pendingBlobs });
}

/* ---------- API des données ---------- */
export const store = {
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  get: (id) => items.get(id),
  // reprend un élément modifié hors de l'appli (ex. chrono arrêté depuis la notification)
  async reloadFromDisk(id) {
    const disk = await idb.get('items', id);
    const mem = items.get(id);
    if (!disk || (mem && (mem._ts || 0) >= (disk._ts || 0))) return;
    items.set(id, disk); countPending(); notify(); schedulePush();
  },
  alive: (id) => { const it = items.get(id); return it && !it.deleted_at ? it : null; },
  list(filter = () => true) {
    const out = [];
    items.forEach((it) => { if (!it.deleted_at && filter(it)) out.push(it); });
    return out;
  },
  byKind(kind) { return this.list((it) => it.kind === kind); },
  children(parentId, projectId) {
    return this.list((it) => (parentId ? it.parent_id === parentId : (!it.parent_id && it.project_id === projectId && it.kind !== 'project')))
      .filter((it) => !it.data?.template && !['task', 'timelog', 'idea', 'course'].includes(it.kind))
      .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
  },
  descendants(id) {
    const out = [];
    const walk = (pid) => items.forEach((it) => {
      if (it.parent_id === pid || (it.project_id === pid && it.kind !== 'project' && !out.includes(it))) {
        if (!out.includes(it)) { out.push(it); walk(it.id); }
      }
    });
    walk(id);
    return out;
  },
  async create(kind, { data = {}, parent_id = null, project_id = null, position } = {}) {
    const siblings = this.children(parent_id, project_id);
    const it = {
      id: uid(), kind, parent_id, project_id, data: { ...data, by: DEVICE },
      position: position ?? (siblings.length ? Math.max(...siblings.map((s) => s.position)) + 1 : 0),
      created_at: nowIso(), updated_at: nowIso(), deleted_at: null,
    };
    return persist(it);
  },
  // insertion avec un identifiant fixé (modèles fournis)
  async insert(obj) {
    const t = nowIso();
    return persist({ parent_id: null, project_id: null, data: {}, position: 0, created_at: t, updated_at: t, deleted_at: null, ...obj });
  },
  async update(id, patch = {}, dataPatch) {
    const it = items.get(id);
    if (!it) return;
    const next = { ...it, ...patch, data: dataPatch ? { ...it.data, ...dataPatch } : (patch.data ?? it.data) };
    return persist(next);
  },
  async setData(id, data) { return this.update(id, { data }); },
  async move(id, { parent_id = null, project_id = null }) {
    const it = items.get(id);
    if (!it) return;
    const all = [it, ...this.descendants(id)];
    const siblings = this.children(parent_id, project_id);
    await persist({ ...it, parent_id: project_id ? parent_id : null, project_id, data: { ...it.data, inbox: !project_id }, position: siblings.length ? Math.max(...siblings.map((s) => s.position)) + 1 : 0 });
    for (const d of all.slice(1)) if (d.project_id !== project_id) await persist({ ...d, project_id });
  },
  async remove(id) {
    const stamp = nowIso();
    const it = items.get(id);
    if (!it) return;
    for (const d of [it, ...this.descendants(id)]) if (!d.deleted_at) await persist({ ...d, deleted_at: stamp });
  },
  async restore(id) {
    const it = items.get(id);
    if (!it) return;
    const stamp = it.deleted_at;
    const all = [it, ...this.descendantsAll(id)].filter((d) => d.deleted_at === stamp);
    for (const d of all) await persist({ ...d, deleted_at: null });
    // si le parent est encore à la corbeille, on remonte l'élément à la racine du projet
    if (it.parent_id && items.get(it.parent_id)?.deleted_at) await persist({ ...items.get(id), parent_id: null });
    if (it.project_id && it.kind !== 'project' && items.get(it.project_id)?.deleted_at) await persist({ ...items.get(id), project_id: null, parent_id: null, data: { ...items.get(id).data, inbox: true } });
  },
  descendantsAll(id) {
    const out = [];
    const walk = (pid) => items.forEach((it) => {
      if ((it.parent_id === pid || (it.project_id === pid && it.kind !== 'project')) && !out.includes(it)) { out.push(it); walk(it.id); }
    });
    walk(id);
    return out;
  },
  trash() {
    const out = [];
    items.forEach((it) => {
      if (!it.deleted_at) return;
      const p = it.parent_id ? items.get(it.parent_id) : (it.kind !== 'project' && it.project_id ? items.get(it.project_id) : null);
      if (!p || p.deleted_at !== it.deleted_at) out.push(it);
    });
    return out.sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));
  },
  async dropRow(id) {
    if (!DEMO) { const { error } = await sb.from('items').delete().eq('id', id); if (error) { await this.remove(id); return; } }
    items.delete(id); await idb.del('items', id); notify();
  },
  async purge(id) {
    const all = [items.get(id), ...this.descendantsAll(id)].filter(Boolean);
    if (!DEMO) {
      const { error } = await sb.from('items').delete().in('id', all.map((a) => a.id));
      if (error) throw error;
      const paths = all.flatMap(collectPaths);
      if (paths.length) await sb.storage.from(BUCKET).remove(paths);
    }
    for (const a of all) { items.delete(a.id); await idb.del('items', a.id); }
    notify();
  },
  async duplicate(id, { suffix = ' (copie)', target } = {}) {
    const src = items.get(id);
    if (!src) return;
    const map = new Map();
    const copyOne = (it, overrides) => {
      const n = clone(publicRow(it));
      n.id = uid(); map.set(it.id, n.id);
      Object.assign(n, overrides, { created_at: nowIso(), updated_at: nowIso(), deleted_at: null });
      return n;
    };
    const root = copyOne(src, {
      data: { ...clone(src.data), name: (src.data.name || src.data.title || 'Sans titre') + suffix, title: src.data.title ? src.data.title + suffix : src.data.title, template: false },
      position: src.position + 0.5,
      ...(target || {}),
    });
    const newProject = src.kind === 'project' ? root.id : root.project_id;
    const desc = this.descendants(id);
    const copies = desc.map((d) => copyOne(d, {}));
    copies.forEach((c, i) => {
      const d = desc[i];
      c.parent_id = d.parent_id ? (map.get(d.parent_id) || null) : null;
      if (c.parent_id === root.id && root.kind === 'project') c.parent_id = null;
      c.project_id = newProject;
    });
    await persist(root);
    for (const c of copies) await persist(c);
    return root;
  },
  async clearLocal() {
    items.clear();
    await idb.clear('items'); await idb.clear('meta'); await idb.clear('blobs');
    notify();
  },
  exportAll() { return [...items.values()].map(publicRow); },
  // Règle : tout élément est soit dans un projet, soit « À classer »
  async normalize() {
    const fix = [];
    items.forEach((it) => {
      if (it.deleted_at || !['note', 'list', 'photo', 'folder', 'sketch', 'plan', 'receipt'].includes(it.kind) || it.data?.template) return;
      if (!it.project_id && (!it.data?.inbox || it.parent_id)) {
        const parent = it.parent_id ? items.get(it.parent_id) : null;
        if (parent && !parent.project_id && parent.kind === 'folder' && !parent.deleted_at) return; // rangé dans un dossier déjà à classer
        fix.push(it);
      } else if (it.project_id && it.data?.inbox) fix.push(it);
    });
    for (const it of fix) await persist({ ...it, data: { ...it.data, inbox: !it.project_id } });
  },
};

function collectPaths(it) {
  const p = [];
  if (it.data?.path) p.push(it.data.path);
  if (it.data?.cover) p.push(it.data.cover);
  for (const k of ['photo', 'after']) if (typeof it.data?.[k] === 'string') p.push(it.data[k]);
  if (Array.isArray(it.data?.photos)) p.push(...it.data.photos);
  const html = it.data?.body || '';
  html.replace(/data-path="([^"]+)"/g, (_, x) => p.push(x));
  return p;
}

/* ---------- Synchronisation ---------- */
let pushTimer, syncing = false, pendingBlobs = 0;
function schedulePush() {
  if (DEMO) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => sync(), 800);
}

async function push() {
  const dirty = [...items.values()].filter((it) => it._dirty);
  for (let i = 0; i < dirty.length; i += 200) {
    const batch = dirty.slice(i, i + 200);
    const sent = new Map(batch.map((b) => [b.id, b._ts]));
    const { data, error } = await sb.from('items').upsert(batch.map(publicRow)).select();
    if (error) throw error;
    for (const row of data) {
      const local = items.get(row.id);
      if (local && local._ts === sent.get(row.id)) {
        const merged = { ...row, _dirty: false, _ts: local._ts };
        items.set(row.id, merged);
        await idb.put('items', merged);
      } else if (local) {
        local.updated_at = row.updated_at;
      }
    }
  }
}

async function pull() {
  let since = (await idb.get('meta', 'lastPull')) || '1970-01-01T00:00:00Z';
  const from = new Date(new Date(since).getTime() - 10000).toISOString();
  let max = since, changed = false;
  for (let page = 0; page < 50; page++) {
    const { data, error } = await sb.from('items').select('*').gt('updated_at', from)
      .order('updated_at', { ascending: true }).range(page * 1000, page * 1000 + 999);
    if (error) throw error;
    const write = [];
    for (const row of data) {
      if (row.updated_at > max) max = row.updated_at;
      const local = items.get(row.id);
      if (local && local._dirty) continue;
      if (local && local.updated_at === row.updated_at) continue;
      const it = { ...row, _dirty: false };
      items.set(row.id, it); write.push(it); changed = true;
    }
    if (write.length) await idb.putMany('items', write);
    if (data.length < 1000) break;
  }
  await idb.put('meta', max, 'lastPull');
  if (changed) notify();
}

async function pushBlobs() {
  const keys = await idb.keys('blobs');
  const todo = [];
  for (const path of keys) { const rec = await idb.get('blobs', path); if (rec && !rec.uploaded) todo.push([path, rec]); }
  pendingBlobs = todo.length;
  for (const [path, rec] of todo) {
    const { error } = await sb.storage.from(BUCKET).upload(path, rec.blob, { contentType: rec.type, upsert: true });
    if (error && !/exists/i.test(error.message)) throw error;
    await idb.put('blobs', { ...rec, uploaded: true }, path);
    pendingBlobs--;
  }
  pendingBlobs = 0;
}

export async function sync() {
  if (DEMO || syncing || !navigator.onLine || !status.user) { countPending(); return; }
  syncing = true;
  setStatus({ syncing: true, error: null });
  try {
    await pushBlobs();
    await push();
    await pull();
    setStatus({ lastSync: new Date(), error: null });
  } catch (e) {
    console.warn('sync', e);
    setStatus({ error: e.message || String(e) });
  } finally {
    syncing = false;
    setStatus({ syncing: false });
    countPending();
  }
}

/* ---------- Fichiers (photos) ---------- */
const urlCache = new Map();

export async function compressImage(file, max = 2000, quality = 0.82) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') return file;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
  return blob && blob.size < file.size ? blob : file;
}

// Enregistre l'image sur l'appareil tout de suite, puis l'envoie quand la connexion est là.
export async function saveImage(file) {
  const blob = await compressImage(file);
  const ext = blob.type === 'application/pdf' ? 'pdf' : blob.type === 'image/png' ? 'png' : 'jpg';
  const owner = status.user?.id || 'demo';
  const path = `${owner}/${uid()}.${ext}`;
  await idb.put('blobs', { blob, type: blob.type || 'image/jpeg', uploaded: false }, path);
  urlCache.set(path, URL.createObjectURL(blob));
  pendingBlobs++;
  countPending();
  schedulePush();
  return path;
}

export async function imageUrl(path) {
  if (!path) return null;
  if (urlCache.has(path)) return urlCache.get(path);
  const rec = await idb.get('blobs', path).catch(() => null);
  if (rec?.blob) { const u = URL.createObjectURL(rec.blob); urlCache.set(path, u); return u; }
  if (DEMO || !navigator.onLine) return null;
  const { data, error } = await sb.storage.from(BUCKET).download(path);
  if (error || !data) return null;
  // garde une copie locale pour la consultation hors connexion
  idb.put('blobs', { blob: data, type: data.type, uploaded: true }, path).catch(() => {});
  const u = URL.createObjectURL(data);
  urlCache.set(path, u);
  return u;
}

/* ---------- Démarrage ---------- */
export async function loadLocal() {
  const all = await idb.all('items');
  all.forEach((it) => items.set(it.id, it));
  pendingBlobs = ((await idb.all('blobs')) || []).filter((b) => !b.uploaded).length;
  countPending();
  notify();
}

export function startSyncLoop() {
  window.addEventListener('online', () => { setStatus({ online: true }); sync(); });
  window.addEventListener('offline', () => setStatus({ online: false }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
  setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 30000);
  sync();
}
