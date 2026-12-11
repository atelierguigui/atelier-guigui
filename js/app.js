// Atelier Guigui — démarrage, navigation et écrans principaux.
import { Sortable } from './vendor/libs.js';
import { store, sb, DEMO, status, onStatus, sync, loadLocal, startSyncLoop, saveImage, imageUrl } from './store.js';
import { esc, icon, $, $$, toast, sheet, menu, promptBox, confirmBox, fdate, daysUntil, ago, pickFiles } from './ui.js';
import {
  STATUS, statusLabel, LIST_TYPES, PROJECT_TEMPLATES, itemTitle, itemRow, itemActions, hydrateImages, listProgress,
  projectProgress, bar, pathOf, routeOf, placeLabel, plainText, pickDestination,
} from './model.js';
import { renderList } from './list.js';
import { renderNote } from './note.js';
import { VERSION } from './config.js';

const main = () => $('#main');
let current = { cleanup: null, route: '' };

/* =================== Démarrage =================== */
async function boot() {
  applyTheme();
  if ('serviceWorker' in navigator && !DEMO) navigator.serviceWorker.register('./sw.js').catch(() => {});
  if (DEMO) {
    status.user = { id: 'demo', email: 'demo@atelier' };
    await loadLocal();
    return startApp();
  }
  const { data } = await sb.auth.getSession();
  if (data.session) { status.user = data.session.user; await loadLocal(); startApp(); startSyncLoop(); }
  else showLogin();
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'SIGNED_OUT') { status.user = null; showLogin(); }
    if (session) status.user = session.user;
  });
}

function applyTheme() {
  const t = localStorage.getItem('theme') || 'dark';
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#171717' : '#F7F7F7');
}

/* =================== Connexion =================== */
function showLogin() {
  document.body.classList.remove('app-on');
  $('#app').innerHTML = `<div class="login">
    <div class="login-card">
      <img src="icons/icon-192.png" alt="" class="login-logo">
      <h1 class="brand-title">Atelier <b>Guigui</b></h1>
      <p class="muted">Carnet d'atelier</p>
      <form id="login-form" autocomplete="on">
        <label class="field"><span>E-mail</span><input class="input" type="email" name="email" autocomplete="username" required></label>
        <label class="field"><span>Mot de passe</span><input class="input" type="password" name="password" autocomplete="current-password" minlength="8" required></label>
        <button class="btn primary big" type="submit" id="login-go">Se connecter</button>
        <p class="login-msg" id="login-msg"></p>
      </form>
      <button class="link" id="login-mode">Première fois ? Créer le compte</button>
    </div></div>`;
  let mode = 'in';
  const msg = (t, ok) => { const m = $('#login-msg'); m.textContent = t; m.classList.toggle('ok', !!ok); };
  $('#login-mode').onclick = () => {
    mode = mode === 'in' ? 'up' : 'in';
    $('#login-go').textContent = mode === 'in' ? 'Se connecter' : 'Créer le compte';
    $('#login-mode').textContent = mode === 'in' ? 'Première fois ? Créer le compte' : 'J\'ai déjà un compte';
    msg('');
  };
  $('#login-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const email = f.get('email').trim(), password = f.get('password');
    $('#login-go').disabled = true; msg('Un instant…', true);
    try {
      if (mode === 'up') {
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
        if (error) throw error;
        if (!data.session) { msg('Compte créé. Ouvrez l\'e-mail de confirmation reçu, puis revenez vous connecter.', true); return; }
        status.user = data.session.user;
      } else {
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        status.user = data.user;
      }
      await loadLocal(); startApp(); startSyncLoop();
    } catch (err) {
      msg(/invalid login/i.test(err.message) ? 'E-mail ou mot de passe incorrect.' : /confirm/i.test(err.message) ? 'Adresse pas encore confirmée : ouvrez l\'e-mail de confirmation.' : err.message);
    } finally { $('#login-go').disabled = false; }
  };
}

/* =================== Structure de l'appli =================== */
const NAV = [
  { r: '#/', label: 'Accueil', icon: 'home' },
  { r: '#/projets', label: 'Projets', icon: 'projects' },
  { r: 'new', label: 'Créer', icon: 'plus' },
  { r: '#/notes', label: 'Carnet', icon: 'note' },
  { r: '#/inbox', label: 'À classer', icon: 'inbox' },
];
const SIDE = [
  { r: '#/', label: 'Tableau de bord', icon: 'home' },
  { r: '#/projets', label: 'Mes projets', icon: 'projects' },
  { r: '#/notes', label: 'Mon carnet de notes', icon: 'note' },
  { r: '#/listes', label: 'Mes listes', icon: 'list' },
  { r: '#/photos', label: 'Mes photos', icon: 'photo' },
  { r: '#/inbox', label: 'Éléments à classer', icon: 'inbox' },
  { r: '#/recherche', label: 'Recherche', icon: 'search' },
];

function startApp() {
  document.body.classList.add('app-on');
  $('#app').innerHTML = `
    <aside class="side">
      <a class="side-brand" href="#/"><img src="icons/icon-192.png" alt=""><span>Atelier <b>Guigui</b></span></a>
      <button class="btn primary side-new" data-new>${icon('plus')}<span>Créer</span></button>
      <nav>${SIDE.map((n) => `<a href="${n.r}" data-nav="${n.r}">${icon(n.icon)}<span>${n.label}</span><em data-count="${n.r}"></em></a>`).join('')}</nav>
      <div class="side-foot"><a href="#/reglages" data-nav="#/reglages">${icon('settings')}<span>Réglages</span></a></div>
    </aside>
    <header class="top">
      <a class="top-brand" href="#/"><img src="icons/icon-192.png" alt=""><span>Atelier <b>Guigui</b></span></a>
      <div class="top-actions">
        <span class="sync" id="sync" title=""></span>
        <a class="icon-btn" href="#/recherche" aria-label="Rechercher">${icon('search')}</a>
        <a class="icon-btn" href="#/reglages" aria-label="Réglages">${icon('settings')}</a>
      </div>
    </header>
    <main id="main"></main>
    <nav class="tabbar">${NAV.map((n) => n.r === 'new'
      ? `<button class="tab-new" data-new aria-label="Créer">${icon('plus')}</button>`
      : `<a href="${n.r}" data-nav="${n.r}">${icon(n.icon)}<span>${n.label}</span><em data-count="${n.r}"></em></a>`).join('')}</nav>`;
  $$('[data-new]').forEach((b) => b.onclick = () => quickCreate());
  onStatus(renderSync);
  window.onhashchange = route;
  store.subscribe(() => { updateCounts(); if (current.live !== false) route(true); });
  route();
  updateCounts();
}

function renderSync(s) {
  const el = $('#sync');
  if (!el) return;
  let cls = 'ok', label = 'Synchronisé';
  if (DEMO) { cls = 'demo'; label = 'Mode démo (rien n\'est envoyé)'; }
  else if (!s.online) { cls = 'off'; label = s.pending ? `Hors connexion · ${s.pending} en attente` : 'Hors connexion · enregistré sur l\'appareil'; }
  else if (s.error) { cls = 'err'; label = 'Synchronisation en échec, nouvel essai bientôt'; }
  else if (s.syncing || s.pending) { cls = 'busy'; label = 'Synchronisation…'; }
  el.className = 'sync ' + cls;
  el.title = label;
  el.innerHTML = `${icon(cls === 'off' ? 'cloudOff' : 'cloud')}<span>${cls === 'off' ? 'Hors ligne' : cls === 'busy' ? 'Envoi' : ''}</span>`;
}

function updateCounts() {
  const n = store.list((it) => it.data?.inbox).length;
  $$('[data-count="#/inbox"]').forEach((e) => { e.textContent = n || ''; });
}

/* =================== Navigation =================== */
const ROUTES = [
  [/^#\/?$/, viewDashboard],
  [/^#\/projets$/, viewProjects],
  [/^#\/p\/([\w-]+)$/, viewProject],
  [/^#\/f\/([\w-]+)$/, viewFolder],
  [/^#\/l\/([\w-]+)$/, (id) => renderList(main(), id, ctx)],
  [/^#\/n\/([\w-]+)$/, (id) => renderNote(main(), id, ctx)],
  [/^#\/photo\/([\w-]+)$/, viewPhoto],
  [/^#\/notes$/, viewNotes],
  [/^#\/listes$/, viewLists],
  [/^#\/photos(\?.*)?$/, viewPhotos],
  [/^#\/inbox$/, viewInbox],
  [/^#\/recherche$/, viewSearch],
  [/^#\/reglages$/, viewSettings],
  [/^#\/corbeille$/, viewTrash],
  [/^#\/modeles$/, viewTemplates],
];
const ctx = { go: (h) => { location.hash = h; }, back, setLive: (v) => { current.live = v; }, addPhotos: (...a) => addPhotos(...a) };

function back(fallback = '#/') {
  if (history.length > 1 && current.prev) history.back(); else location.hash = fallback;
}

function route(refresh = false) {
  const h = location.hash || '#/';
  const same = refresh === true && h === current.route;
  if (!same) { current.cleanup?.(); current.cleanup = null; current.live = true; current.prev = current.route; }
  const scroll = same ? window.scrollY : 0;
  for (const [re, fn] of ROUTES) {
    const m = h.match(re);
    if (m) {
      if (same && current.live === false) return;
      current.route = h;
      const r = fn(...m.slice(1));
      if (typeof r === 'function') current.cleanup = r;
      hydrateImages(main());
      bindRows(main());
      $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === h || (a.dataset.nav !== '#/' && h.startsWith(a.dataset.nav))
        || (a.dataset.nav === '#/projets' && /^#\/(p|f)\//.test(h))));
      window.scrollTo(0, scroll);
      return;
    }
  }
  location.hash = '#/';
}

function bindRows(root) {
  root.querySelectorAll('[data-more]').forEach((b) => b.onclick = (e) => {
    e.preventDefault();
    const it = store.get(b.dataset.more);
    if (it) itemActions(it);
  });
}

function makeSortable(container) {
  if (!container) return;
  Sortable.create(container, {
    handle: '.grip', animation: 160, ghostClass: 'drag-ghost',
    onEnd: async () => {
      const ids = [...container.querySelectorAll(':scope > .row')].map((r) => r.dataset.id);
      current.live = false;
      for (let i = 0; i < ids.length; i++) {
        const it = store.get(ids[i]);
        if (it && it.position !== i) await store.update(ids[i], { position: i });
      }
      current.live = true;
    },
  });
}

/* =================== Création rapide =================== */
function currentPlace() {
  const h = location.hash;
  let m = h.match(/^#\/p\/([\w-]+)/);
  if (m) return { project_id: m[1], parent_id: null };
  m = h.match(/^#\/f\/([\w-]+)/);
  if (m) { const f = store.get(m[1]); if (f) return { project_id: f.project_id, parent_id: f.id }; }
  return null;
}

async function quickCreate() {
  const place = currentPlace();
  const where = place ? ` dans « ${itemTitle(store.get(place.parent_id || place.project_id))} »` : '';
  const choice = await menu('Créer' + where, [
    { label: 'Nouvelle note', icon: 'note', value: 'note' },
    { label: 'Nouvelle photo', icon: 'camera', value: 'photo' },
    { label: 'Nouvelle liste', icon: 'list', value: 'list' },
    { label: 'Nouveau projet', icon: 'projects', value: 'project' },
    place && { label: 'Nouveau dossier', icon: 'folder', value: 'folder' },
  ]);
  if (choice) createKind(choice, place);
}

export async function createKind(kind, place) {
  const target = place || { parent_id: null, project_id: null };
  const inbox = !place;
  if (kind === 'project') return projectForm();
  if (kind === 'note') {
    const it = await store.create('note', { ...target, data: { title: '', body: '', inbox } });
    location.hash = '#/n/' + it.id;
  } else if (kind === 'folder') {
    const name = await promptBox('Nouveau dossier', { placeholder: 'Ex. Plans techniques' });
    if (name) await store.create('folder', { ...target, data: { name } });
  } else if (kind === 'list') {
    const it = await newListDialog(target, inbox);
    if (it) location.hash = '#/l/' + it.id;
  } else if (kind === 'photo') {
    await addPhotos(target, inbox);
  }
}

async function addPhotos(target, inbox, { capture } = {}) {
  let mode = capture;
  if (mode === undefined) {
    mode = await menu('Ajouter des photos', [
      { label: 'Prendre une photo', icon: 'camera', value: 'cam' },
      { label: 'Choisir dans la galerie', icon: 'image', value: 'lib' },
    ]);
    if (!mode) return;
  }
  const files = await pickFiles({ multiple: mode !== 'cam', capture: mode === 'cam' });
  if (!files.length) return;
  toast(files.length > 1 ? `Ajout de ${files.length} photos…` : 'Ajout de la photo…');
  for (const f of files) {
    const path = await saveImage(f);
    await store.create('photo', { ...target, data: { path, caption: '', inbox } });
  }
  toast(inbox ? 'Photo ajoutée dans « À classer »' : 'Photo ajoutée');
}

function newListDialog(target, inbox) {
  const tpls = store.list((it) => it.kind === 'list' && it.data.template);
  return new Promise((resolve) => {
    let done = false;
    const s = sheet({
      title: 'Nouvelle liste',
      body: `<label class="field"><span>Nom</span><input class="input" id="nl-name" placeholder="Ex. Pièces bibliothèque"></label>
        <div class="field"><span>Type</span><div class="choice">${LIST_TYPES.map((t, i) => `
          <label class="choice-item"><input type="radio" name="nl-type" value="${t.v}" ${i === 0 ? 'checked' : ''}>
          <span>${icon(t.icon)}<b>${t.label}</b><small>${t.hint}</small></span></label>`).join('')}</div></div>
        ${tpls.length ? `<label class="field"><span>Partir d'un modèle (facultatif)</span><select class="input" id="nl-tpl"><option value="">Aucun modèle</option>${tpls.map((t) => `<option value="${t.id}">${esc(itemTitle(t))}</option>`).join('')}</select></label>` : ''}`,
      actions: '<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="nl-go">Créer la liste</button>',
      onOpen: (el, api) => {
        setTimeout(() => el.querySelector('#nl-name').focus(), 60);
        el.querySelector('#nl-tpl')?.addEventListener('change', (e) => {
          const t = store.get(e.target.value);
          if (t) { el.querySelector('#nl-name').value ||= itemTitle(t); el.querySelector(`[value=${t.data.type}]`).checked = true; }
        });
        el.querySelector('#nl-go').onclick = async () => {
          const tpl = store.get(el.querySelector('#nl-tpl')?.value);
          const type = el.querySelector('[name=nl-type]:checked').value;
          const name = el.querySelector('#nl-name').value.trim() || (tpl ? itemTitle(tpl) : 'Nouvelle liste');
          const entries = tpl ? tpl.data.entries.map((e) => ({ ...e, id: crypto.randomUUID() })) : [];
          const it = await store.create('list', { ...target, data: { name, type, entries, inbox, hideDone: false } });
          done = true; api.close(); resolve(it);
        };
      },
    });
    s.onClose = () => { if (!done) resolve(null); };
  });
}

/* =================== Fiche projet (création / modification) =================== */
export function projectForm(existing) {
  const d = existing?.data || { status: 'preparer' };
  let cover = d.cover || null;
  sheet({
    title: existing ? 'Modifier le projet' : 'Nouveau projet', wide: true,
    body: `<form id="pf" class="form-grid">
      <div class="cover-pick ${cover ? '' : 'empty'}" id="pf-cover" data-img="${esc(cover || '')}">
        <button type="button" class="btn ghost small" id="pf-cover-btn">${icon('camera')}<span>${cover ? 'Changer la photo' : 'Photo de couverture'}</span></button>
      </div>
      <label class="field span2"><span>Nom du projet *</span><input class="input" name="name" required value="${esc(d.name || '')}" placeholder="Ex. Bibliothèque sur mesure salon"></label>
      <label class="field"><span>Statut</span><select class="input" name="status">${STATUS.map((s) => `<option value="${s.v}" ${d.status === s.v ? 'selected' : ''}>${s.label}</option>`).join('')}</select></label>
      <label class="field"><span>Client</span><input class="input" name="client" value="${esc(d.client || '')}"></label>
      <label class="field"><span>Téléphone</span><input class="input" type="tel" name="phone" value="${esc(d.phone || '')}"></label>
      <label class="field"><span>E-mail</span><input class="input" type="email" name="email" value="${esc(d.email || '')}"></label>
      <label class="field span2"><span>Adresse du chantier</span><input class="input" name="address" value="${esc(d.address || '')}"></label>
      <label class="field"><span>Date de début</span><input class="input" type="date" name="start" value="${esc(d.start || '')}"></label>
      <label class="field"><span>Livraison prévue</span><input class="input" type="date" name="due" value="${esc(d.due || '')}"></label>
      <label class="field span2"><span>Description</span><textarea class="input" name="description" rows="3">${esc(d.description || '')}</textarea></label>
      <label class="field span2"><span>Notes générales</span><textarea class="input" name="notes" rows="3">${esc(d.notes || '')}</textarea></label>
      ${existing ? '' : `<label class="field span2"><span>Organisation de départ</span><select class="input" name="tpl">${Object.entries(PROJECT_TEMPLATES).map(([k, t]) => `<option value="${k}" ${k === 'standard' ? 'selected' : ''}>${t.label}</option>`).join('')}${store.list((p) => p.kind === 'project' && p.data.isTemplate).map((p) => `<option value="p:${p.id}">Modèle : ${esc(itemTitle(p))}</option>`).join('')}</select><small class="muted">Les dossiers restent modifiables à tout moment.</small></label>`}
    </form>`,
    actions: `<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="pf-save">${existing ? 'Enregistrer' : 'Créer le projet'}</button>`,
    onOpen: (el, api) => {
      hydrateImages(el);
      el.querySelector('#pf-cover-btn').onclick = async () => {
        const [f] = await pickFiles({});
        if (!f) return;
        cover = await saveImage(f);
        const c = el.querySelector('#pf-cover');
        c.classList.remove('empty'); c.style.backgroundImage = `url("${await imageUrl(cover)}")`;
      };
      el.querySelector('#pf-save').onclick = async () => {
        const form = el.querySelector('#pf');
        if (!form.reportValidity()) return;
        const f = Object.fromEntries(new FormData(form));
        const tpl = f.tpl; delete f.tpl;
        const data = { ...d, ...f, cover };
        if (existing) {
          await store.setData(existing.id, data);
          api.close(); toast('Projet enregistré');
        } else {
          let p;
          if (tpl?.startsWith('p:')) {
            p = await store.duplicate(tpl.slice(2), { suffix: '' });
            await store.setData(p.id, { ...data, isTemplate: false });
          } else {
            p = await store.create('project', { data });
            let i = 0;
            for (const name of PROJECT_TEMPLATES[tpl || 'vide'].folders) await store.create('folder', { project_id: p.id, data: { name }, position: i++ });
          }
          api.close(); location.hash = '#/p/' + p.id;
        }
      };
    },
  });
}

/* =================== Tableau de bord =================== */
const RUBRIQUES = [
  { r: '#/projets', label: 'Mes projets', icon: 'projects' },
  { r: '#/notes', label: 'Mon carnet de notes', icon: 'note' },
  { r: '#/listes', label: 'Mes listes', icon: 'list' },
  { r: '#/photos', label: 'Mes photos', icon: 'photo' },
  { r: '#/inbox', label: 'Éléments à classer', icon: 'inbox' },
  { label: 'Mes plans', icon: 'plan', soon: 2 },
  { label: 'Mes relevés de cotes', icon: 'ruler', soon: 2 },
  { label: 'Mes achats et justificatifs', icon: 'receipt', soon: 2 },
  { label: 'Mes matériaux', icon: 'material', soon: 3 },
  { label: 'Mes tâches', icon: 'tasks', soon: 3 },
  { label: 'Idées et inspirations', icon: 'idea', soon: 3 },
  { label: 'Mon temps de travail', icon: 'clock', soon: 3 },
];
const QUICK = [
  { k: 'note', label: 'Note', icon: 'note' },
  { k: 'photo', label: 'Photo', icon: 'camera' },
  { k: 'list', label: 'Liste', icon: 'list' },
  { k: 'project', label: 'Projet', icon: 'projects' },
  { label: 'Relevé de cotes', icon: 'ruler', soon: 2 },
  { label: 'Croquis', icon: 'pencil', soon: 2 },
  { label: 'Plan', icon: 'plan', soon: 2 },
  { label: 'Ticket de caisse', icon: 'receipt', soon: 2 },
];

function projectCard(p) {
  const pr = projectProgress(p.id);
  const dd = daysUntil(p.data.due);
  const due = p.data.due ? `<span class="due ${dd !== null && dd < 0 ? 'late' : dd !== null && dd <= 7 ? 'soon' : ''}">${icon('calendar')}${fdate(p.data.due)}</span>` : '';
  return `<a class="pcard" href="#/p/${p.id}">
    <div class="pcard-img" data-img="${esc(p.data.cover || '')}">${p.data.cover ? '' : `<div class="pcard-ph">${icon('projects')}</div>`}<span class="chip st-${p.data.status || 'preparer'}">${statusLabel(p.data.status)}</span></div>
    <div class="pcard-body">
      <div class="pcard-title">${esc(itemTitle(p))}</div>
      <div class="pcard-meta">${p.data.client ? `<span>${esc(p.data.client)}</span>` : '<span class="muted">Sans client</span>'}${due}</div>
      ${pr.total ? `<div class="pcard-prog">${bar(pr.pct)}<small>${pr.done}/${pr.total}</small></div>` : ''}
    </div></a>`;
}

function viewDashboard() {
  const projects = store.byKind('project').filter((p) => !p.data.isTemplate);
  const active = projects.filter((p) => p.data.status === 'en_cours' || p.data.status === 'preparer' || p.data.status === 'attente')
    .sort((a, b) => (a.data.status === 'en_cours' ? -1 : 0) - (b.data.status === 'en_cours' ? -1 : 0) || b.updated_at.localeCompare(a.updated_at));
  const deadlines = projects.filter((p) => p.data.due && !['termine', 'archive'].includes(p.data.status))
    .sort((a, b) => a.data.due.localeCompare(b.data.due)).slice(0, 5);
  const lists = store.list((it) => it.kind === 'list' && !it.data.template).map((l) => ({ l, p: listProgress(l) }))
    .filter((x) => x.p.left > 0).sort((a, b) => b.l.updated_at.localeCompare(a.l.updated_at)).slice(0, 5);
  const notes = store.byKind('note').sort((a, b) => (b.data.pinned ? 1 : 0) - (a.data.pinned ? 1 : 0) || b.updated_at.localeCompare(a.updated_at)).slice(0, 4);
  const recent = store.list((it) => ['photo', 'note', 'list'].includes(it.kind) && !it.data.template).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 6);
  const inbox = store.list((it) => it.data?.inbox).length;
  const today = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  main().innerHTML = `<div class="page dash">
    <div class="dash-head"><div><p class="eyebrow">${esc(today)}</p><h1 class="h1">Atelier</h1></div>
      ${inbox ? `<a class="inbox-pill" href="#/inbox">${icon('inbox')}<span>${inbox} à classer</span></a>` : ''}</div>

    <section class="quick">${QUICK.map((q) => `<button class="quick-btn ${q.soon ? 'soon' : ''}" ${q.k ? `data-quick="${q.k}"` : 'disabled'}>${icon(q.icon)}<span>${q.label}</span>${q.soon ? `<em>Étape ${q.soon}</em>` : ''}</button>`).join('')}</section>

    <section class="block"><div class="block-head"><h2>Projets en cours</h2><a href="#/projets" class="more">Tous ${icon('chevron')}</a></div>
      ${active.length ? `<div class="hscroll">${active.slice(0, 8).map(projectCard).join('')}</div>`
        : `<div class="empty-card"><p>Aucun projet en cours.</p><button class="btn primary" data-quick="project">${icon('plus')}<span>Créer un projet</span></button></div>`}
    </section>

    <div class="cols">
      <section class="block"><div class="block-head"><h2>Prochaines échéances</h2></div>
        ${deadlines.length ? `<div class="card-list">${deadlines.map((p) => { const dd = daysUntil(p.data.due); return `<a class="line" href="#/p/${p.id}"><span class="line-date ${dd < 0 ? 'late' : dd <= 7 ? 'soon' : ''}"><b>${new Date(p.data.due + 'T12:00').getDate()}</b>${new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(new Date(p.data.due + 'T12:00'))}</span><span class="line-main"><b>${esc(itemTitle(p))}</b><small>${dd < 0 ? `En retard de ${-dd} j` : dd === 0 ? 'Aujourd\'hui' : `Dans ${dd} j`} · ${statusLabel(p.data.status)}</small></span></a>`; }).join('')}</div>`
          : '<p class="muted small">Aucune date de livraison à venir.</p>'}
      </section>
      <section class="block"><div class="block-head"><h2>Listes à terminer</h2><a href="#/listes" class="more">Toutes ${icon('chevron')}</a></div>
        ${lists.length ? `<div class="card-list">${lists.map(({ l, p }) => `<a class="line" href="#/l/${l.id}"><span class="line-ic">${icon('list')}</span><span class="line-main"><b>${esc(itemTitle(l))}</b><small>${esc(placeLabel(l))} · reste ${p.left}</small>${bar(p.pct, 'mini')}</span></a>`).join('')}</div>`
          : '<p class="muted small">Rien en attente.</p>'}
      </section>
    </div>

    <div class="cols">
      <section class="block"><div class="block-head"><h2>Dernières notes</h2><a href="#/notes" class="more">Carnet ${icon('chevron')}</a></div>
        ${notes.length ? `<div class="rows">${notes.map((n) => itemRow(n, { showPlace: true })).join('')}</div>` : '<p class="muted small">Pas encore de note.</p>'}
      </section>
      <section class="block"><div class="block-head"><h2>Derniers ajouts</h2></div>
        ${recent.length ? `<div class="rows">${recent.map((n) => itemRow(n, { showPlace: true })).join('')}</div>` : '<p class="muted small">Rien pour l\'instant.</p>'}
      </section>
    </div>

    <section class="block"><div class="block-head"><h2>Rubriques</h2></div>
      <div class="rubs">${RUBRIQUES.map((r) => r.soon
        ? `<div class="rub soon">${icon(r.icon)}<span>${r.label}</span><em>Étape ${r.soon}</em></div>`
        : `<a class="rub" href="${r.r}">${icon(r.icon)}<span>${r.label}</span></a>`).join('')}</div>
    </section>
  </div>`;
  $$('[data-quick]').forEach((b) => b.onclick = () => createKind(b.dataset.quick, null));
}

/* =================== Projets =================== */
let projFilter = 'actifs', projQuery = '';
function viewProjects() {
  const all = store.byKind('project');
  const filters = [['actifs', 'En cours et à venir'], ...STATUS.map((s) => [s.v, s.label]), ['modeles', 'Modèles'], ['tous', 'Tous']];
  let list = all.filter((p) => projFilter === 'modeles' ? p.data.isTemplate : !p.data.isTemplate);
  if (projFilter === 'actifs') list = list.filter((p) => !['termine', 'archive'].includes(p.data.status));
  else if (!['tous', 'modeles'].includes(projFilter)) list = list.filter((p) => (p.data.status || 'preparer') === projFilter);
  else if (projFilter === 'tous') list = list.filter((p) => p.data.status !== 'archive' || true);
  const q = projQuery.toLowerCase();
  if (q) list = list.filter((p) => [p.data.name, p.data.client, p.data.address].join(' ').toLowerCase().includes(q));
  list.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  main().innerHTML = `<div class="page">
    <div class="page-head"><h1 class="h1">Mes projets</h1><button class="btn primary" id="np">${icon('plus')}<span>Nouveau projet</span></button></div>
    <div class="toolbar"><div class="searchbox">${icon('search')}<input class="input" id="pq" placeholder="Nom, client, adresse…" value="${esc(projQuery)}"></div></div>
    <div class="chips">${filters.map(([v, l]) => `<button class="chip-btn ${projFilter === v ? 'on' : ''}" data-f="${v}">${l}</button>`).join('')}</div>
    ${list.length ? `<div class="pgrid">${list.map(projectCard).join('')}</div>` : `<div class="empty-card"><p>${projFilter === 'modeles' ? 'Aucun modèle. Ouvrez un projet, puis « Enregistrer comme modèle ».' : 'Aucun projet ici.'}</p></div>`}
  </div>`;
  $('#np').onclick = () => projectForm();
  $$('[data-f]').forEach((b) => b.onclick = () => { projFilter = b.dataset.f; route(true); });
  const inp = $('#pq');
  inp.oninput = () => { projQuery = inp.value; route(true); const i = $('#pq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
}

function contentsBlock(parentId, projectId) {
  const kids = store.children(parentId, projectId);
  const folders = kids.filter((k) => k.kind === 'folder');
  return `<div class="add-bar">
      <button class="btn ghost small" data-add="folder">${icon('folder')}<span>Dossier</span></button>
      <button class="btn ghost small" data-add="list">${icon('list')}<span>Liste</span></button>
      <button class="btn ghost small" data-add="note">${icon('note')}<span>Note</span></button>
      <button class="btn ghost small" data-add="photo">${icon('camera')}<span>Photo</span></button>
    </div>
    ${kids.length ? `<div class="rows sortable" id="kids">${kids.map((k) => itemRow(k, { handle: true })).join('')}</div>`
      : '<div class="empty-card"><p>Ce dossier est vide. Ajoutez un dossier, une liste, une note ou une photo.</p></div>'}
    ${folders.length > 1 ? '' : ''}`;
}
function bindAdd(place) {
  $$('[data-add]').forEach((b) => b.onclick = () => createKind(b.dataset.add, place));
  makeSortable($('#kids'));
}

function viewProject(id) {
  const p = store.alive(id);
  if (!p || p.kind !== 'project') { main().innerHTML = notFound(); return; }
  const d = p.data;
  const pr = projectProgress(id);
  const photos = store.list((it) => it.kind === 'photo' && it.project_id === id).length;
  main().innerHTML = `<div class="page project">
    <div class="hero ${d.cover ? '' : 'no-cover'}" data-img="${esc(d.cover || '')}">
      <div class="hero-bar"><a class="icon-btn glass" href="#/projets" aria-label="Retour">${icon('back')}</a>
        <div><button class="icon-btn glass" id="p-edit" aria-label="Modifier">${icon('edit')}</button><button class="icon-btn glass" id="p-more" aria-label="Actions">${icon('more')}</button></div></div>
      <div class="hero-text"><button class="chip st-${d.status || 'preparer'} big" id="p-status">${statusLabel(d.status)} ${icon('down', 'tiny')}</button><h1 class="h1">${esc(itemTitle(p))}</h1>
        ${d.client ? `<p class="hero-sub">${esc(d.client)}</p>` : ''}</div>
    </div>
    <div class="facts">
      ${d.due ? `<div class="fact">${icon('calendar')}<span><small>Livraison</small>${fdate(d.due)}</span></div>` : ''}
      ${d.start ? `<div class="fact">${icon('calendar')}<span><small>Début</small>${fdate(d.start)}</span></div>` : ''}
      ${d.phone ? `<a class="fact" href="tel:${esc(d.phone)}">${icon('phone')}<span><small>Appeler</small>${esc(d.phone)}</span></a>` : ''}
      ${d.email ? `<a class="fact" href="mailto:${esc(d.email)}">${icon('mail')}<span><small>E-mail</small>${esc(d.email)}</span></a>` : ''}
      ${d.address ? `<a class="fact" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.address)}">${icon('mapPin')}<span><small>Chantier</small>${esc(d.address)}</span></a>` : ''}
      <div class="fact">${icon('list')}<span><small>Listes</small>${pr.total ? `${pr.done}/${pr.total} · ${pr.pct} %` : 'Aucune'}</span></div>
      <a class="fact" href="#/photos?p=${id}">${icon('photo')}<span><small>Photos</small>${photos}</span></a>
    </div>
    ${pr.total ? `<div class="proj-prog">${bar(pr.pct)}</div>` : ''}
    ${d.description || d.notes ? `<details class="info" ${d.description || d.notes ? '' : ''}><summary>${icon('info')}<span>Description et notes générales</span></summary>
      ${d.description ? `<p>${esc(d.description).replace(/\n/g, '<br>')}</p>` : ''}${d.notes ? `<p class="muted">${esc(d.notes).replace(/\n/g, '<br>')}</p>` : ''}</details>` : ''}
    <section class="block">${contentsBlock(null, id)}</section>
  </div>`;
  bindAdd({ project_id: id, parent_id: null });
  $('#p-edit').onclick = () => projectForm(p);
  $('#p-status').onclick = async () => {
    const v = await menu('Statut du projet', STATUS.map((s) => ({ label: s.label, icon: s.v === d.status ? 'check' : 'projects', value: s.v })));
    if (v) store.update(id, {}, { status: v });
  };
  $('#p-more').onclick = async () => {
    const c = await menu(itemTitle(p), [
      { label: 'Modifier les informations', icon: 'edit', value: 'edit' },
      { label: 'Dupliquer le projet', icon: 'copy', value: 'dup' },
      { label: d.isTemplate ? 'Ne plus utiliser comme modèle' : 'Enregistrer comme modèle', icon: 'template', value: 'tpl' },
      { label: d.status === 'archive' ? 'Désarchiver' : 'Archiver', icon: 'download', value: 'arch' },
      { label: 'Mettre à la corbeille', icon: 'trash', value: 'del', danger: true },
    ]);
    if (c === 'edit') projectForm(p);
    if (c === 'dup') { const n = await store.duplicate(id); location.hash = '#/p/' + n.id; }
    if (c === 'tpl') {
      if (d.isTemplate) await store.update(id, {}, { isTemplate: false });
      else { const n = await store.duplicate(id, { suffix: '' }); await store.update(n.id, {}, { isTemplate: true, name: 'Modèle – ' + itemTitle(p), client: '', phone: '', email: '', address: '' }); toast('Modèle créé : il apparaîtra à la création d\'un projet'); }
    }
    if (c === 'arch') store.update(id, {}, { status: d.status === 'archive' ? 'termine' : 'archive' });
    if (c === 'del' && await confirmBox(`Mettre le projet « ${itemTitle(p)} » et tout son contenu à la corbeille ?`, { ok: 'Mettre à la corbeille', danger: true })) {
      await store.remove(id); location.hash = '#/projets';
      toast('Projet mis à la corbeille', { action: 'Annuler', onAction: () => store.restore(id) });
    }
  };
}

function crumbs(it) {
  const path = pathOf(it);
  return `<nav class="crumbs">${path.map((x) => `<a href="${routeOf(x)}">${esc(itemTitle(x))}</a>`).join(icon('chevron', 'tiny'))}</nav>`;
}

function viewFolder(id) {
  const f = store.alive(id);
  if (!f || f.kind !== 'folder') { main().innerHTML = notFound(); return; }
  const up = f.parent_id ? '#/f/' + f.parent_id : f.project_id ? '#/p/' + f.project_id : '#/notes';
  main().innerHTML = `<div class="page">
    <div class="page-head sub"><a class="icon-btn" href="${up}" aria-label="Retour">${icon('back')}</a>
      <div class="grow">${crumbs(f)}<h1 class="h1">${icon('folder', 'h-ic')}${esc(itemTitle(f))}</h1></div>
      <button class="icon-btn" data-more="${f.id}" aria-label="Actions">${icon('more')}</button></div>
    <section class="block">${contentsBlock(f.id, f.project_id)}</section></div>`;
  bindAdd({ project_id: f.project_id, parent_id: f.id });
}

/* =================== Carnet, listes, photos, à classer =================== */
let noteQuery = '', noteFilter = 'toutes';
function viewNotes() {
  let notes = store.byKind('note');
  const folders = store.list((it) => it.kind === 'folder' && !it.project_id && !it.parent_id);
  if (noteFilter === 'epinglees') notes = notes.filter((n) => n.data.pinned);
  else if (noteFilter === 'carnet') notes = notes.filter((n) => !n.project_id && !n.data.inbox);
  else if (noteFilter === 'projets') notes = notes.filter((n) => n.project_id);
  else if (noteFilter.startsWith('f:')) notes = notes.filter((n) => n.parent_id === noteFilter.slice(2));
  const q = noteQuery.toLowerCase();
  if (q) notes = notes.filter((n) => (itemTitle(n) + ' ' + plainText(n.data.body)).toLowerCase().includes(q));
  notes.sort((a, b) => (b.data.pinned ? 1 : 0) - (a.data.pinned ? 1 : 0) || b.updated_at.localeCompare(a.updated_at));
  main().innerHTML = `<div class="page">
    <div class="page-head"><h1 class="h1">Mon carnet</h1><button class="btn primary" id="nn">${icon('plus')}<span>Nouvelle note</span></button></div>
    <div class="toolbar"><div class="searchbox">${icon('search')}<input class="input" id="nq" placeholder="Rechercher dans les notes…" value="${esc(noteQuery)}"></div></div>
    <div class="chips">${[['toutes', 'Toutes'], ['epinglees', 'Épinglées'], ['carnet', 'Carnet'], ['projets', 'Dans un projet']].map(([v, l]) => `<button class="chip-btn ${noteFilter === v ? 'on' : ''}" data-f="${v}">${l}</button>`).join('')}
      ${folders.map((f) => `<button class="chip-btn ${noteFilter === 'f:' + f.id ? 'on' : ''}" data-f="f:${f.id}">${icon('folder', 'tiny')}${esc(itemTitle(f))}</button>`).join('')}
      <button class="chip-btn add" id="nf">${icon('plus', 'tiny')}Dossier</button></div>
    ${notes.length ? `<div class="rows">${notes.map((n) => itemRow(n, { showPlace: true })).join('')}</div>` : '<div class="empty-card"><p>Aucune note ici.</p></div>'}
  </div>`;
  $('#nn').onclick = async () => {
    const parent = noteFilter.startsWith('f:') ? noteFilter.slice(2) : null;
    const it = await store.create('note', { parent_id: parent, data: { title: '', body: '', inbox: false } });
    location.hash = '#/n/' + it.id;
  };
  $('#nf').onclick = async () => { const name = await promptBox('Nouveau dossier du carnet'); if (name) { const f = await store.create('folder', { data: { name } }); noteFilter = 'f:' + f.id; route(true); } };
  $$('[data-f]').forEach((b) => b.onclick = () => { noteFilter = b.dataset.f; route(true); });
  $$('[data-f^="f:"]').forEach((b) => b.oncontextmenu = (e) => { e.preventDefault(); itemActions(store.get(b.dataset.f.slice(2))); });
  const inp = $('#nq');
  inp.oninput = () => { noteQuery = inp.value; route(true); const i = $('#nq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
}

function viewLists() {
  const lists = store.list((it) => it.kind === 'list' && !it.data.template)
    .sort((a, b) => listProgress(a).left === 0 ? 1 : listProgress(b).left === 0 ? -1 : b.updated_at.localeCompare(a.updated_at));
  main().innerHTML = `<div class="page">
    <div class="page-head"><h1 class="h1">Mes listes</h1><button class="btn primary" id="nl">${icon('plus')}<span>Nouvelle liste</span></button></div>
    <p class="muted small">Toutes les listes de tous les projets. <a href="#/modeles">Gérer les modèles de listes</a></p>
    ${lists.length ? `<div class="rows">${lists.map((n) => itemRow(n, { showPlace: true })).join('')}</div>` : '<div class="empty-card"><p>Aucune liste pour l\'instant.</p></div>'}
  </div>`;
  $('#nl').onclick = () => createKind('list', { parent_id: null, project_id: null });
}

function viewTemplates() {
  const tpls = store.list((it) => it.kind === 'list' && it.data.template);
  main().innerHTML = `<div class="page">
    <div class="page-head sub"><a class="icon-btn" href="#/listes">${icon('back')}</a><h1 class="h1 grow">Modèles de listes</h1></div>
    <p class="muted small">Un modèle se crée depuis une liste (menu ⋮ › Enregistrer comme modèle). Il est ensuite proposé à chaque nouvelle liste.</p>
    ${tpls.length ? `<div class="rows">${tpls.map((n) => itemRow(n)).join('')}</div>` : '<div class="empty-card"><p>Aucun modèle de liste.</p></div>'}
  </div>`;
}

function viewPhotos() {
  const pid = new URLSearchParams(location.hash.split('?')[1] || '').get('p');
  let photos = store.byKind('photo');
  if (pid) photos = photos.filter((p) => p.project_id === pid);
  photos.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const proj = pid && store.get(pid);
  const groups = new Map();
  photos.forEach((p) => {
    const k = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(new Date(p.created_at));
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  });
  main().innerHTML = `<div class="page">
    <div class="page-head">${proj ? `<a class="icon-btn" href="#/p/${pid}">${icon('back')}</a>` : ''}<h1 class="h1 grow">${proj ? 'Photos · ' + esc(itemTitle(proj)) : 'Mes photos'}</h1>
      <button class="btn primary" id="ap">${icon('camera')}<span>Ajouter</span></button></div>
    ${photos.length ? [...groups].map(([k, arr]) => `<h3 class="group-title">${esc(k)}</h3><div class="pgallery">${arr.map((p) => `<a class="ph" href="#/photo/${p.id}" data-img="${esc(p.data.path)}"><span>${esc(p.project_id ? itemTitle(store.get(p.project_id)) : p.data.inbox ? 'À classer' : '')}</span></a>`).join('')}</div>`).join('')
      : '<div class="empty-card"><p>Aucune photo.</p></div>'}
  </div>`;
  $('#ap').onclick = () => addPhotos(proj ? { project_id: pid, parent_id: null } : { project_id: null, parent_id: null }, !proj);
}

function viewPhoto(id) {
  const ph = store.alive(id);
  if (!ph) { main().innerHTML = notFound(); return; }
  main().innerHTML = `<div class="page photo-view">
    <div class="page-head sub"><button class="icon-btn" id="pb">${icon('back')}</button><div class="grow"><p class="eyebrow">${esc(placeLabel(ph))}</p></div>
      <a class="icon-btn" id="pdl" download aria-label="Télécharger">${icon('download')}</a><button class="icon-btn" data-more="${id}">${icon('more')}</button></div>
    <div class="photo-big"><img data-img="${esc(ph.data.path)}" alt=""></div>
    <label class="field"><span>Description</span><textarea class="input" id="pcap" rows="2" placeholder="Ex. Mur côté fenêtre, prise à 1,20 m">${esc(ph.data.caption || '')}</textarea></label>
    <button class="btn ghost" id="pmove">${icon('move')}<span>${ph.data.inbox || !ph.project_id ? 'Ranger dans un projet' : 'Déplacer'}</span></button>
  </div>`;
  current.live = false;
  $('#pb').onclick = () => back('#/photos');
  imageUrl(ph.data.path).then((u) => { if (u) $('#pdl').href = u; });
  $('#pcap').onchange = (e) => store.update(id, {}, { caption: e.target.value });
  $('#pmove').onclick = async () => { const d = await pickDestination(ph); if (d) { await store.move(id, d); toast('Photo rangée'); current.live = true; route(true); } };
}

function viewInbox() {
  const items = store.list((it) => it.data?.inbox).sort((a, b) => b.created_at.localeCompare(a.created_at));
  main().innerHTML = `<div class="page">
    <div class="page-head"><h1 class="h1">À classer</h1></div>
    <p class="muted small">Tout ce qui est créé rapidement arrive ici. Rangez-le quand vous avez le temps.</p>
    ${items.length ? `<div class="rows">${items.map((it) => `<div class="inbox-row">${itemRow(it)}<button class="btn small" data-file="${it.id}">${icon('move')}<span>Ranger</span></button></div>`).join('')}</div>`
      : `<div class="empty-card done">${icon('check')}<p>Tout est rangé.</p></div>`}
  </div>`;
  $$('[data-file]').forEach((b) => b.onclick = async () => {
    const it = store.get(b.dataset.file);
    const d = await pickDestination(it);
    if (d) { await store.move(it.id, d); toast('Rangé dans ' + placeLabel(store.get(it.id))); }
  });
}

/* =================== Recherche =================== */
let searchQ = '';
function viewSearch() {
  const q = searchQ.trim().toLowerCase();
  let res = [];
  if (q.length >= 2) {
    res = store.list((it) => !it.data?.template).filter((it) => {
      const d = it.data || {};
      const hay = [itemTitle(it), d.client, d.address, d.description, d.notes, d.caption, plainText(d.body || ''),
        ...(d.entries || []).map((e) => [e.text, e.ref, e.supplier, e.notes, e.material, e.dims].join(' '))].join(' ').toLowerCase();
      return hay.includes(q);
    }).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 80);
  }
  const groups = [['project', 'Projets'], ['folder', 'Dossiers'], ['list', 'Listes'], ['note', 'Notes'], ['photo', 'Photos']];
  main().innerHTML = `<div class="page">
    <div class="searchbox big">${icon('search')}<input class="input" id="sq" placeholder="Rechercher partout : projet, client, note, pièce, référence…" value="${esc(searchQ)}" autofocus></div>
    ${q.length < 2 ? '<p class="muted small">Tapez au moins deux lettres.</p>' : !res.length ? '<p class="muted">Aucun résultat.</p>'
      : groups.map(([k, l]) => { const r = res.filter((x) => x.kind === k); return r.length ? `<h3 class="group-title">${l}</h3><div class="rows">${r.map((x) => k === 'project' ? `<a class="line" href="#/p/${x.id}"><span class="line-ic">${icon('projects')}</span><span class="line-main"><b>${esc(itemTitle(x))}</b><small>${esc(x.data.client || '')} · ${statusLabel(x.data.status)}</small></span></a>` : itemRow(x, { showPlace: true })).join('')}</div>` : ''; }).join('')}
  </div>`;
  const inp = $('#sq');
  inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
  inp.oninput = () => { searchQ = inp.value; route(true); };
}

/* =================== Réglages et corbeille =================== */
function viewSettings() {
  const theme = document.documentElement.dataset.theme;
  const s = status;
  main().innerHTML = `<div class="page narrow">
    <div class="page-head"><h1 class="h1">Réglages</h1></div>
    <section class="block"><h2>Affichage</h2>
      <div class="seg"><button data-theme="dark" class="${theme === 'dark' ? 'on' : ''}">${icon('moon')}<span>Sombre</span></button><button data-theme="light" class="${theme === 'light' ? 'on' : ''}">${icon('sun')}<span>Clair</span></button></div>
    </section>
    <section class="block"><h2>Synchronisation</h2>
      <div class="card-list"><div class="line"><span class="line-ic">${icon(s.online ? 'cloud' : 'cloudOff')}</span><span class="line-main"><b>${DEMO ? 'Mode démo' : s.online ? 'Connecté' : 'Hors connexion'}</b><small>${s.pending ? `${s.pending} modification(s) en attente d'envoi` : 'Tout est enregistré'}${s.lastSync ? ' · dernière synchro ' + ago(s.lastSync.toISOString()) : ''}${s.error ? ' · ' + esc(s.error) : ''}</small></span><button class="btn small" id="sync-now">Synchroniser</button></div></div>
    </section>
    <section class="block"><h2>Données</h2>
      <div class="card-list">
        <a class="line" href="#/corbeille"><span class="line-ic">${icon('trash')}</span><span class="line-main"><b>Corbeille</b><small>${store.trash().length} élément(s)</small></span>${icon('chevron')}</a>
        <a class="line" href="#/modeles"><span class="line-ic">${icon('template')}</span><span class="line-main"><b>Modèles de listes</b></span>${icon('chevron')}</a>
        <button class="line" id="export"><span class="line-ic">${icon('download')}</span><span class="line-main"><b>Exporter mes données</b><small>Fichier de sauvegarde (projets, listes, notes)</small></span></button>
      </div>
    </section>
    <section class="block"><h2>Compte</h2>
      <div class="card-list"><div class="line"><span class="line-ic">${icon('user')}</span><span class="line-main"><b>${esc(s.user?.email || '')}</b></span><button class="btn small ghost" id="logout">${icon('logout')}<span>Déconnexion</span></button></div></div>
    </section>
    <p class="muted small center">Atelier Guigui · version ${VERSION} · étape 1</p>
  </div>`;
  $$('[data-theme]').forEach((b) => b.onclick = () => { localStorage.setItem('theme', b.dataset.theme); applyTheme(); route(true); });
  $('#sync-now').onclick = async () => { await sync(); toast(status.error ? 'Échec : ' + status.error : 'Synchronisé'); route(true); };
  $('#export').onclick = () => {
    const blob = new Blob([JSON.stringify({ app: 'Atelier Guigui', exported: new Date().toISOString(), items: store.exportAll() }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `atelier-guigui-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  };
  $('#logout').onclick = async () => {
    if (status.pending && !await confirmBox(`${status.pending} modification(s) ne sont pas encore envoyées et seront perdues. Se déconnecter quand même ?`, { ok: 'Se déconnecter', danger: true })) return;
    if (DEMO) return;
    await store.clearLocal(); await sb.auth.signOut(); location.hash = '#/';
  };
}

function viewTrash() {
  const t = store.trash();
  main().innerHTML = `<div class="page narrow">
    <div class="page-head sub"><a class="icon-btn" href="#/reglages">${icon('back')}</a><h1 class="h1 grow">Corbeille</h1></div>
    ${t.length ? `<div class="rows">${t.map((it) => `<div class="row"><div class="row-main"><div class="row-ic k-${it.kind}">${icon({ project: 'projects', folder: 'folder', list: 'list', note: 'note', photo: 'photo' }[it.kind])}</div><div class="row-text"><div class="row-title">${esc(itemTitle(it))}</div><div class="row-meta"><span>Supprimé ${ago(it.deleted_at)}</span></div></div></div>
      <button class="btn small" data-restore="${it.id}">${icon('restore')}<span>Restaurer</span></button><button class="icon-btn" data-purge="${it.id}" aria-label="Supprimer définitivement">${icon('trash')}</button></div>`).join('')}</div>`
      : '<div class="empty-card"><p>La corbeille est vide.</p></div>'}
  </div>`;
  $$('[data-restore]').forEach((b) => b.onclick = async () => { await store.restore(b.dataset.restore); toast('Restauré'); });
  $$('[data-purge]').forEach((b) => b.onclick = async () => {
    const it = store.get(b.dataset.purge);
    if (!await confirmBox(`Supprimer définitivement « ${itemTitle(it)} » ? Cette action est irréversible.`, { ok: 'Supprimer définitivement', danger: true })) return;
    try { await store.purge(it.id); toast('Supprimé définitivement'); } catch { toast('Connexion nécessaire pour supprimer définitivement'); }
  });
}

const notFound = () => `<div class="page"><div class="empty-card"><p>Cet élément n'existe plus (peut-être à la corbeille).</p><a class="btn" href="#/">Retour à l'accueil</a></div></div>`;

boot();
