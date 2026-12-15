// Atelier Guigui — démarrage, navigation et écrans principaux.
import { Sortable } from './vendor/libs.js';
import { DEVICE, store, sb, DEMO, status, onStatus, sync, loadLocal, startSyncLoop, saveImage, imageUrl } from './store.js';
import { esc, icon, $, $$, toast, sheet, menu, promptBox, confirmBox, fdate, daysUntil, ago, pickFiles } from './ui.js';
import {
  STATUS, statusLabel, LIST_TYPES, PROJECT_TEMPLATES, SECTIONS, sectionOf, itemTitle, itemRow, itemActions, hydrateImages, listProgress,
  projectProgress, bar, pathOf, routeOf, placeLabel, plainText, pickDestination,
} from './model.js';
import { renderList } from './list.js';
import { renderNote } from './note.js';
import { renderSketch } from './sketch.js';
import { viewPlans, renderPlan, addPlans } from './plans.js';
import { viewTasks, taskForm, taskRow, bindTasks, openTasks, sortTasks } from './tasks.js';
import { viewTime, startTimer, timeForm, timerBanner, bindTimer, projectTime, hm, watchTimerNotif } from './timelog.js';
import { viewIdeas, addIdea } from './ideas.js';
import { exportProject } from './exports.js';
import { viewReceipts, renderReceipt, addReceipt, projectReceipts, euro } from './receipts.js';
import { VERSION } from './config.js';
import { seedTemplates, seedTools } from './seed.js';
import { viewTools, viewProjectTools, projectToolsStat } from './tools.js';
import { viewHome, jobs } from './home.js';
import { shoppingItems, updateEntry, noteTodos, checkNoteTodo, alerts, autoStatus , buyInfoBox, saveBuyInfo, courseForm } from './auto.js';

const main = () => $('#main');
let current = { cleanup: null, route: '' };

/* =================== Démarrage =================== */
async function boot() {
  applyTheme();
  if ('serviceWorker' in navigator && !DEMO) {
    // une nouvelle version prend la main : on recharge une fois pour l'afficher
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {});
  }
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
  const t = localStorage.getItem('theme') || 'light';
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#171717' : '#F7F7F5');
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
  { r: '#/maison', label: 'Maison', icon: 'house' },
  { r: 'new', label: 'Créer', icon: 'plus' },
  { r: '#/materiel', label: 'Matériel', icon: 'tool' },
  { r: '#/notes', label: 'Notes', icon: 'note' },
  { r: '#/inbox', label: 'Classer', icon: 'inbox' },
];
const SIDE = [
  { r: '#/', label: 'Accueil', icon: 'home' },
  { r: '#/projets', label: 'Mes projets', icon: 'projects' },
  { r: '#/notes', label: 'Mes notes', icon: 'note' },
  { r: '#/listes', label: 'Mes listes', icon: 'list' },
  { r: '#/achats', label: 'Courses', icon: 'cart' },
  { r: '#/materiel', label: 'Mon matériel', icon: 'tool' },
  { r: '#/maison', label: 'Notre maison', icon: 'house' },
  { r: '#/photos', label: 'Mes photos', icon: 'photo' },
  { r: '#/inbox', label: 'À classer', icon: 'inbox' },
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
    <main id="main"></main>
    <nav class="tabbar">${NAV.map((n) => n.r === 'new'
      ? `<button class="tab-new" data-new aria-label="Créer">${icon('plus')}</button>`
      : `<a href="${n.r}" data-nav="${n.r}">${icon(n.icon)}<span>${n.label}</span><em data-count="${n.r}"></em></a>`).join('')}</nav>`;
  $$('[data-new]').forEach((b) => b.onclick = () => quickCreate());
  onStatus(renderSync);
  window.onhashchange = route;
  let autoT;
  store.subscribe(() => { updateCounts(); if (current.live !== false) route(true); clearTimeout(autoT); autoT = setTimeout(autoStatus, 700); });
  route();
  updateCounts();
  quickAction();
  watchTimerNotif();
  store.normalize();
  setTimeout(() => store.normalize(), 6000);
  // modèles de départ : seulement une fois les données du compte reçues (jamais en double)
  if (DEMO) { seedTemplates(); seedTools(); }
  else { let off = null, done = false; off = onStatus((st) => { if (!done && st.lastSync && !st.error) { done = true; off?.(); seedTemplates(); seedTools(); } }); }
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
  const a = shoppingItems().length;
  $$('[data-count="#/achats"]').forEach((e) => { e.textContent = a || ''; });
}

/* =================== Navigation =================== */
const ROUTES = [
  [/^#\/?$/, viewDashboard],
  [/^#\/projets$/, viewProjects],
  [/^#\/p\/([\w-]+)$/, viewProject],
  [/^#\/f\/([\w-]+)$/, viewFolder],
  [/^#\/l\/([\w-]+)$/, (id) => renderList(main(), id, ctx)],
  [/^#\/n\/([\w-]+)$/, (id) => renderNote(main(), id, ctx)],
  [/^#\/s\/([\w-]+)$/, (id) => renderSketch(main(), id, ctx)],
  [/^#\/plans$/, () => viewPlans(main())],
  [/^#\/taches(?:\?(.*))?$/, (q) => viewTasks(main(), q || '')],
  [/^#\/temps(?:\?(.*))?$/, (q) => viewTime(main(), q || '')],
  [/^#\/idees(?:\?(.*))?$/, (q) => viewIdeas(main(), q || '')],
  [/^#\/justificatifs(?:\?(.*))?$/, (q) => viewReceipts(main(), q || '')],
  [/^#\/ticket\/([\w-]+)$/, (id) => renderReceipt(main(), id)],
  [/^#\/plan\/([\w-]+)$/, (id) => renderPlan(main(), id, ctx)],
  [/^#\/photo\/([\w-]+)$/, viewPhoto],
  [/^#\/notes$/, viewNotes],
  [/^#\/listes$/, viewLists],
  [/^#\/achats$/, viewShopping],
  [/^#\/materiel(\?t=(\w+))?$/, (_, t) => viewTools(main(), t)],
  [/^#\/pm\/([\w-]+)$/, (id) => viewProjectTools(main(), id, '#/p/' + id)],
  [/^#\/maison$/, () => viewHome(main())],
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
  if (m) return { project_id: m[1], parent_id: null, section: projTab.get(m[1]) || 'infos' };
  m = h.match(/^#\/f\/([\w-]+)/);
  if (m) { const f = store.get(m[1]); if (f) return { project_id: f.project_id, parent_id: f.id }; }
  return null;
}

function quickCreate(place = currentPlace()) {
  // On crée d'abord ; on range après (sauf si l'on est déjà dans un projet).
  const inFolder = place?.parent_id ? store.get(place.parent_id) : null;
  const here = place ? itemTitle(store.get(place.project_id)) + (inFolder ? ' › ' + itemTitle(inFolder) : '') : '';
  const TILES = [
    { k: 'note', icon: 'note', label: 'Note', hint: 'Écrire, noter des cotes' },
    { k: 'sketch', icon: 'pencil', label: 'Croquis', hint: 'Dessiner un plan à la main' },
    { k: 'releve', icon: 'ruler', label: 'Relevé', hint: 'Photo + cotes dessinées dessus' },
    { k: 'plan', icon: 'plan', label: 'Plan', hint: 'PDF ou photo d\'un plan' },
    { k: 'course', icon: 'cart', label: 'Course', hint: 'Article à acheter' },
    { k: 'ticket', icon: 'receipt', label: 'Ticket', hint: 'Ticket de caisse, facture' },
    { k: 'photo', icon: 'camera', label: 'Photo', hint: 'Prendre ou importer' },
    { k: 'tache', icon: 'tasks', label: 'Tâche', hint: 'À faire, avec échéance' },
    { k: 'chrono', icon: 'clock', label: 'Temps', hint: 'Chrono ou saisie d\'heures' },
    { k: 'idee', icon: 'idea', label: 'Idée', hint: 'Inspiration, photo, lien' },
    { k: 'list', icon: 'list', label: 'Liste', hint: 'À cocher, matériel, pièces' },
    place ? { k: 'folder', icon: 'folder', label: 'Dossier', hint: 'Pour organiser le projet' }
      : { k: 'project', icon: 'projects', label: 'Projet', hint: 'Chantier, meuble, commande' },
  ];
  sheet({
    title: place ? 'Ajouter' : 'Créer',
    body: `<div class="create-grid">${TILES.map((t) => `<button class="create-tile" data-k="${t.k}">${icon(t.icon)}<b>${t.label}</b><small>${t.hint}</small></button>`).join('')}</div>
      <p class="muted small create-hint">${place ? `Sera ajouté dans <b>${esc(here)}</b>.` : 'Vous choisirez où le ranger ensuite.'}</p>`,
    onOpen: (el, api) => el.querySelectorAll('[data-k]').forEach((t) => t.onclick = () => {
      api.close();
      setTimeout(() => createKind(t.dataset.k, place || null), 230);
    }),
  });
}

export async function createKind(kind, place) {
  const { section, ...target } = place || { parent_id: null, project_id: null };
  const inbox = !target.project_id;
  const sec = section && target.project_id && !target.parent_id ? { section } : {};
  if (kind === 'project') return projectForm();
  if (kind === 'note') {
    const it = await store.create('note', { ...target, data: { title: '', body: '', inbox, ...sec } });
    location.hash = '#/n/' + it.id;
  } else if (kind === 'tache') {
    taskForm(null, { project_id: target.project_id || null });
  } else if (kind === 'chrono') {
    const c = await menu('Temps de travail', [{ label: 'Démarrer le chrono', icon: 'play', value: 'go' }, { label: 'Saisir des heures', icon: 'edit', value: 'add' }]);
    if (c === 'go') { await startTimer({ project_id: target.project_id || null }); route(true); }
    if (c === 'add') timeForm(null, { project_id: target.project_id || null, onSave: () => route(true) });
  } else if (kind === 'idee') {
    await addIdea(target);
  } else if (kind === 'course') {
    courseForm(null, { project_id: target.project_id || null, onSave: () => route(true) });
  } else if (kind === 'ticket') {
    await addReceipt(target);
  } else if (kind === 'plan') {
    await addPlans(target, inbox);
  } else if (kind === 'releve') {
    const mode = await menu('Relevé de cotes', [{ label: 'Prendre une photo', icon: 'camera', value: 'cam' }, { label: 'Choisir dans la galerie', icon: 'image', value: 'lib' }]);
    if (!mode) return;
    const [f] = await pickFiles({ capture: mode === 'cam' });
    if (!f) return;
    const path = await saveImage(f);
    const it = await store.create('sketch', { ...target, data: { title: '', bg: 'photo', photo: path, strokes: [], inbox, ...(target.project_id && !target.parent_id ? { section: 'conception' } : {}) } });
    location.hash = '#/s/' + it.id;
  } else if (kind === 'sketch') {
    const it = await store.create('sketch', { ...target, data: { title: '', bg: 'grid', strokes: [], inbox, ...(target.project_id && !target.parent_id ? { section: 'conception' } : {}) } });
    location.hash = '#/s/' + it.id;
  } else if (kind === 'folder') {
    const name = await promptBox('Nouveau dossier', { placeholder: 'Ex. Plans techniques' });
    if (name) await store.create('folder', { ...target, data: { name, ...sec } });
  } else if (kind === 'list') {
    const it = await newListDialog(target, inbox, sec);
    if (it) location.hash = '#/l/' + it.id;
  } else if (kind === 'photo') {
    await addPhotos(target, inbox, { sec });
  }
}

async function addPhotos(target, inbox, { capture, sec = {} } = {}) {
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
  const created = [];
  for (const f of files) {
    const path = await saveImage(f);
    created.push(await store.create('photo', { ...target, data: { path, caption: '', inbox, ...sec } }));
  }
  if (inbox) {
    toast(created.length > 1 ? `${created.length} photos dans « À classer »` : 'Photo dans « À classer »', {
      action: 'Ranger', ms: 7000,
      onAction: async () => {
        const d = await pickDestination(created[0], { extra: created.slice(1) });
        if (d) { for (const c of created) await store.move(c.id, d); toast(created.length > 1 ? 'Photos rangées' : 'Photo rangée'); }
      },
    });
  } else toast('Photo ajoutée');
}

function newListDialog(target, inbox, sec = {}) {
  const tpls = store.list((it) => it.kind === 'list' && it.data.template);
  return new Promise((resolve) => {
    let done = false;
    const s = sheet({
      title: 'Nouvelle liste',
      body: `<label class="field"><span>Nom</span><input class="input" id="nl-name" placeholder="Ex. Pièces bibliothèque"></label>
        <div class="field"><span>Type</span><div class="choice">${LIST_TYPES.filter((t) => t.v !== 'outillage').map((t, i) => `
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
          const it = await store.create('list', { ...target, data: { name, type, entries, inbox, hideDone: false, ...sec } });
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
      ${existing ? '' : `<label class="field span2"><span>Organisation de départ</span><select class="input" name="tpl">${Object.entries(PROJECT_TEMPLATES).map(([k, t]) => `<option value="${k}" ${k === 'essentiel' ? 'selected' : ''}>${t.label}</option>`).join('')}${store.list((p) => p.kind === 'project' && p.data.isTemplate).map((p) => `<option value="p:${p.id}">${esc(itemTitle(p))}</option>`).join('')}</select><small class="muted">Les dossiers restent modifiables à tout moment.</small></label>`}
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
        el.querySelector('#pf-cover-btn span').textContent = 'Changer la photo';
        toast('Photo de couverture ajoutée');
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
            for (const [name, section] of PROJECT_TEMPLATES[tpl || 'vide'].folders) await store.create('folder', { project_id: p.id, data: { name, section }, position: i++ });
          }
          api.close(); location.hash = '#/p/' + p.id;
        }
      };
    },
  });
}

/* =================== Tableau de bord =================== */
function projectCard(p) {
  const pr = projectProgress(p.id);
  const dd = daysUntil(p.data.due);
  const dueTxt = p.data.due ? new Date(p.data.due + 'T12:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }).replace('/', '.') : '—';
  return `<a class="pcard" href="#/p/${p.id}">
    <div class="pcard-img" data-img="${esc(p.data.cover || '')}">${p.data.cover ? '' : `<div class="pcard-ph">${icon('projects')}</div>`}</div>
    <div class="pcard-body">
      <span class="chip st-${p.data.isTemplate ? 'termine' : p.data.status || 'preparer'}">${p.data.isTemplate ? 'Modèle' : statusLabel(p.data.status)}</span>
      <div class="pcard-title">${esc(itemTitle(p))}</div>
      <div class="pcard-sub">${p.data.client ? esc(p.data.client) : 'Sans client'}</div>
      <div class="kv"><span>Avancement<b>${pr.total ? `${pr.done}/${pr.total}` : '—'}</b></span><span>Livraison<b class="${dd !== null && dd <= 7 ? 'r' : ''}">${dueTxt}</b></span></div>
      ${pr.total ? bar(pr.pct, 'card-bar') : ''}
    </div></a>`;
}

function viewDashboard() {
  const projects = store.byKind('project').filter((p) => !p.data.isTemplate);
  const active = projects.filter((p) => ['en_cours', 'preparer', 'attente'].includes(p.data.status || 'preparer'))
    .sort((a, b) => (a.data.due || '9999').localeCompare(b.data.due || '9999') || b.updated_at.localeCompare(a.updated_at));
  const activeProject = (pid) => { const pr = pid && store.get(pid); return !pid || (pr && !pr.data.isTemplate && !['termine', 'archive'].includes(pr.data.status)); };
  const lists = store.list((it) => it.kind === 'list' && !it.data.template && activeProject(it.project_id)).map((l) => ({ l, p: listProgress(l) }))
    .filter((x) => x.p.left > 0 && x.p.total > 0).sort((a, b) => b.l.updated_at.localeCompare(a.l.updated_at)).slice(0, 4);
  const notes = store.byKind('note').filter((n) => !store.get(n.project_id)?.data?.isTemplate).sort((a, b) => (b.data.pinned ? 1 : 0) - (a.data.pinned ? 1 : 0) || b.updated_at.localeCompare(a.updated_at)).slice(0, 3);
  const inbox = store.list((it) => it.data?.inbox).length;
  const al = alerts();
  const todos = noteTodos();
  const buy = shoppingItems();
  const buyProjects = new Set(buy.map((b) => b.list.project_id)).size;
  const hj = jobs(); const hDone = hj.filter((j) => j.data.done).length;
  const homeStat = hj.length ? (hj.length - hDone ? `Encore ${hj.length - hDone} finition${hj.length - hDone > 1 ? 's' : ''}` : 'Tout est fini !') : 'Les finitions à faire';
  const homePct = hj.length ? Math.round((hDone / hj.length) * 100) : null;
  const toolCount = store.list((t) => t.kind === 'tool' && !t.data.wish).length;
  const wishCount = store.list((t) => t.kind === 'tool' && t.data.wish).length;
  const today = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  main().innerHTML = `<div class="page dash">
    <div class="dash-head"><button class="dash-menu" id="open-drawer" aria-label="Ouvrir le menu"><h1 class="dash-title">Atelier<br><em>Guigui</em></h1></button><div class="dash-side">
      <div class="dash-tools"><span class="sync" id="sync" title=""></span><a class="mini-btn" href="#/recherche" aria-label="Rechercher">${icon('search')}</a><a class="mini-btn" href="#/reglages" aria-label="Réglages">${icon('settings')}</a></div>
      <span class="ref">${esc(new Date().toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('/', '.'))}</span></div></div>
    <div class="rule"></div>
    ${timerBanner()}

    <div class="spaces">
      <a class="space" href="#/maison">${icon('house')}<span><b>Notre maison</b><small>${homeStat}</small></span>${homePct !== null ? `<div class="space-bar">${bar(homePct)}</div>` : ''}</a>
      <a class="space" href="#/materiel">${icon('tool')}<span><b>Mon matériel</b><small>${toolCount ? `${toolCount} outil${toolCount > 1 ? 's' : ''}` : 'Inventaire de l\'atelier'}${wishCount ? ` · ${wishCount} à acheter` : ''}</small></span></a>
    </div>

    ${al.length ? `<section class="alerts">${al.slice(0, 4).map((x) => `<a class="alert ${x.level}" href="#/p/${x.p.id}">${icon(x.level === 'idle' ? 'clock' : 'calendar')}<span><b>${esc(itemTitle(x.p))}</b><small>${esc(x.text)}</small></span>${icon('chevron')}</a>`).join('')}</section>` : ''}

    ${inbox ? `<a class="inbox-banner" href="#/inbox">${icon('inbox')}<span><b>${inbox} élément${inbox > 1 ? 's' : ''} à ranger</b><small>Notes et photos créées rapidement</small></span>${icon('chevron')}</a>` : ''}

    <section class="block"><div class="block-head"><h2>Projets en cours</h2>${active.length ? `<span class="n">${String(active.length).padStart(2, '0')}</span>` : ''}${active.length ? `<a href="#/projets" class="more">Tous ${icon('chevron')}</a>` : ''}</div>
      ${active.length ? `<div class="pstack">${active.slice(0, 6).map(projectCard).join('')}</div><button class="btn ghost new-line" data-newproj>${icon('plus')}<span>Nouveau projet</span></button>`
        : `<div class="welcome"><h3>Bienvenue dans l'atelier</h3><p>Commencez par créer un projet : un chantier, un meuble ou une commande. Vous y rangerez ensuite listes, notes et photos.</p><button class="btn primary" data-newproj>${icon('plus')}<span>Créer mon premier projet</span></button></div>`}
    </section>

    ${(() => { const ot = sortTasks(openTasks()).filter((t) => t.data.prio === 'haute' || (t.data.due && daysUntil(t.data.due) <= 7)); return ot.length ? `<section class="block"><div class="block-head"><h2>Tâches à venir</h2><span class="n">${String(ot.length).padStart(2, '0')}</span><a href="#/taches" class="more">Toutes ${icon('chevron')}</a></div>
      <div class="tasks">${ot.slice(0, 5).map((t) => taskRow(t)).join('')}</div></section>` : ''; })()}

    ${todos.length ? `<section class="block"><div class="block-head"><h2>À faire</h2><span class="n">${String(todos.length).padStart(2, '0')}</span></div>
      <div class="card-list">${todos.slice(0, 8).map((t) => `<div class="line todo-line"><button class="check" data-todo="${t.note.id}:${t.index}" aria-label="Fait">${icon('check')}</button><a class="line-main" href="#/n/${t.note.id}"><b>${esc(t.text)}</b><small>${esc(t.project ? itemTitle(t.project) : 'À classer')} · ${esc(itemTitle(t.note))}</small></a></div>`).join('')}</div>
      ${todos.length > 8 ? `<p class="muted small">… et ${todos.length - 8} autre(s) dans vos notes.</p>` : ''}</section>` : ''}

    <a class="buy-banner ${buy.length ? '' : 'empty'}" href="#/achats">${icon('cart')}<span><b>Courses${buy.length ? ` · ${buy.length} article${buy.length > 1 ? 's' : ''}` : ''}</b><small>${buy.length ? (buyProjects > 1 ? `Matériel à acheter sur ${buyProjects} projets` : 'Tout ce qu\'il reste à acheter') : 'Rien à acheter pour l\'instant'}</small></span>${icon('chevron')}</a>

    ${lists.length ? `<section class="block"><div class="block-head"><h2>Listes en cours</h2><a href="#/listes" class="more">Toutes ${icon('chevron')}</a></div>
      <p class="muted small block-hint">Les dernières listes de vos projets qui ne sont pas encore finies.</p>
      <div class="card-list">${lists.map(({ l, p }) => `<a class="line" href="#/l/${l.id}"><span class="line-ic">${icon('list')}</span><span class="line-main"><b>${esc(itemTitle(l))}</b><small>${esc(placeLabel(l))} · encore ${p.left}</small>${bar(p.pct, 'mini')}</span>${icon('chevron')}</a>`).join('')}</div></section>` : ''}

    ${notes.length ? `<section class="block"><div class="block-head"><h2>Dernières notes</h2><a href="#/notes" class="more">Toutes ${icon('chevron')}</a></div>
      <div class="rows">${notes.map((n) => itemRow(n, { showPlace: true })).join('')}</div></section>` : ''}
  </div>`;
  $$('[data-newproj]').forEach((b) => b.onclick = () => projectForm());
  renderSync(status);
  $('#open-drawer').onclick = openDrawer;
  $$('[data-todo]').forEach((b) => b.onclick = async () => {
    const [nid, i] = b.dataset.todo.split(':');
    b.classList.add('on'); if (navigator.vibrate) navigator.vibrate(12);
    setTimeout(() => checkNoteTodo(nid, +i), 250);
  });
  bindTasks(main(), () => route(true));
  return bindTimer(main(), () => route(true));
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

function contentsBlock(parentId, projectId, section, title = 'Contenu') {
  const kids = store.children(parentId, projectId).filter((k) => !section || sectionOf(k) === section);
  const folders = kids.filter((k) => k.kind === 'folder');
  const others = kids.filter((k) => k.kind !== 'folder');
  const tile = (f) => {
    const n = store.children(f.id).length;
    const nw = newInFolder(f.id);
    return `<div class="ftile" data-id="${f.id}"><a href="#/f/${f.id}">${nw ? `<em class="dot" title="Nouveau">${nw}</em>` : ''}${icon('folder')}<b>${esc(itemTitle(f))}</b><small>${n ? n + ' élément' + (n > 1 ? 's' : '') : 'Vide'}</small></a><button class="ftile-more" data-more="${f.id}" aria-label="Actions">${icon('more')}</button></div>`;
  };
  return `<div class="block-head"><h2>${esc(title)}</h2><button class="btn primary small" data-addhere>${icon('plus')}<span>Ajouter</span></button></div>
    ${folders.length ? `<div class="fgrid" id="fgrid">${folders.map(tile).join('')}</div>` : ''}
    ${others.length ? `<div class="rows sortable" id="kids">${others.map((k) => itemRow(k, { handle: true })).join('')}</div>` : ''}
    ${!kids.length ? `<button class="empty-card add-empty" data-addhere>${icon('plus')}<p>Rien ici pour l'instant.<br>Ajoutez une liste, une note, une photo ou un dossier.</p></button>` : ''}`;
}
function bindAdd(place) {
  $$('[data-addhere]').forEach((b) => b.onclick = () => quickCreate(place));
  makeSortable($('#kids'));
  const g = $('#fgrid');
  if (g) Sortable.create(g, {
    animation: 160, delay: 350, delayOnTouchOnly: true, ghostClass: 'drag-ghost', filter: '.ftile-more',
    onEnd: async () => {
      const ids = [...g.querySelectorAll('.ftile')].map((t) => t.dataset.id);
      current.live = false;
      for (let i = 0; i < ids.length; i++) { const it = store.get(ids[i]); if (it && it.position !== i) await store.update(ids[i], { position: i }); }
      current.live = true;
    },
  });
}

const projTab = new Map();
// « Nouveau » = ajouté depuis la dernière ouverture (mémorisé sur l'appareil)
const SEEN_BASE = (() => { try { let b = localStorage.getItem('seenBase'); if (!b) { b = new Date().toISOString(); localStorage.setItem('seenBase', b); } return b; } catch { return new Date().toISOString(); } })();
const seenGet = (k) => { try { return localStorage.getItem('seen:' + k) || SEEN_BASE; } catch { return SEEN_BASE; } };
const seenSet = (k) => { try { localStorage.setItem('seen:' + k, new Date().toISOString()); } catch {} };
const rootOf = (it, pid) => { let cur = it, g = 0; while (cur.parent_id && g++ < 30) { const up = store.get(cur.parent_id); if (!up) break; cur = up; } return cur.project_id === pid ? cur : null; };
function newIn(pid, tab) {
  const since = seenGet(pid + ':' + tab);
  return store.list((it) => it.project_id === pid && it.kind !== 'folder' && it.created_at > since && it.data?.by !== DEVICE).filter((it) => {
    if (tab === 'notes') return it.kind === 'note';
    if (it.kind === 'note') return false;
    const r = rootOf(it, pid); return r && sectionOf(r) === tab;
  }).length;
}
function newInFolder(fid) {
  const since = seenGet(fid);
  return store.descendants(fid).filter((d) => d.kind !== 'folder' && d.created_at > since && d.data?.by !== DEVICE).length;
}
function viewProject(id) {
  const p = store.alive(id);
  if (!p || p.kind !== 'project') { main().innerHTML = notFound(); return; }
  const d = p.data;
  const pr = projectProgress(id);
  const photos = store.list((it) => it.kind === 'photo' && it.project_id === id).length;
  const tab = projTab.get(id) || 'infos';
  const roots = store.children(null, id);
  const allNotes = store.list((it) => it.kind === 'note' && it.project_id === id);
  const count = (v) => v === 'notes' ? allNotes.length : roots.filter((r) => sectionOf(r) === v).length;
  const notesBlock = () => `<section class="block"><div class="block-head"><h2>Notes</h2><button class="btn primary small" id="p-newnote">${icon('plus')}<span>Nouvelle note</span></button></div>
    <p class="muted small">Une note peut être rangée dans un dossier du projet (bouton « Ranger » en haut de la note) : elle reste aussi visible ici.</p>
    ${allNotes.length ? `<div class="rows">${allNotes.sort((a, b) => (b.data.pinned ? 1 : 0) - (a.data.pinned ? 1 : 0) || b.updated_at.localeCompare(a.updated_at)).map((n) => itemRow(n, { folderOnly: true })).join('')}</div>`
      : `<button class="empty-card add-empty" id="p-newnote2">${icon('plus')}<p>Pas encore de note.<br>Cotes, idées, échanges avec le client…</p></button>`}</section>`;
  const cur = SECTIONS.find((x) => x.v === tab);
  // fiche : le texte simple est informatif, seuls les liens rouges se touchent
  const row = (label, value) => value ? `<div class="fiche-row"><dt>${label}</dt><dd>${value}</dd></div>` : '';
  const link = (href, text, ic, ext) => `<a class="lnk" href="${href}" ${ext ? 'target="_blank" rel="noopener"' : ''}>${icon(ic, 'tiny')}<span>${esc(text)}</span>${icon('chevron', 'tiny')}</a>`;
  const dd = daysUntil(d.due);
  const infos = `<dl class="fiche">
      ${row('Client', d.client ? esc(d.client) : '')}
      ${row('Téléphone', d.phone ? link('tel:' + esc(d.phone), d.phone, 'phone') : '')}
      ${row('E-mail', d.email ? link('mailto:' + esc(d.email), d.email, 'mail') : '')}
      ${row('Chantier', d.address ? link('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(d.address), d.address, 'mapPin', true) : '')}
      ${row('Début', d.start ? fdate(d.start) : '')}
      ${row('Livraison', d.due ? `${fdate(d.due)}${dd !== null && !['termine', 'archive'].includes(d.status) ? ` <span class="${dd < 0 ? 'late' : dd <= 7 ? 'soon' : 'muted'}">· ${dd < 0 ? `dépassée de ${-dd} j` : dd === 0 ? 'aujourd\'hui' : `dans ${dd} j`}</span>` : ''}` : '')}
      ${row('Photos', photos ? link('#/photos?p=' + id, photos + ' photo' + (photos > 1 ? 's' : ''), 'photo') : '<span class="muted">Aucune</span>')}
      ${row('Description', d.description ? esc(d.description).replace(/\n/g, '<br>') : '')}
      ${row('Notes générales', d.notes ? esc(d.notes).replace(/\n/g, '<br>') : '')}
    </dl>
    <button class="link-btn" id="p-edit2">${icon('edit', 'tiny')}<span>${!d.client && !d.phone && !d.address ? 'Compléter les infos du projet' : 'Modifier les infos'}</span></button>`;
  main().innerHTML = `<div class="page project">
    <div class="hero ${d.cover ? '' : 'no-cover'}" data-img="${esc(d.cover || '')}">
      <div class="hero-bar"><a class="icon-btn glass" href="#/projets" aria-label="Retour">${icon('back')}</a>
        <div><button class="icon-btn glass" id="p-edit" aria-label="Modifier">${icon('edit')}</button><button class="icon-btn glass" id="p-more" aria-label="Actions">${icon('more')}</button></div></div>
      <div class="hero-text">${d.isTemplate ? '<span class="chip big st-termine">Modèle</span>' : `<button class="chip st-${d.status || 'preparer'} big" id="p-status">${statusLabel(d.status)} ${icon('down', 'tiny')}</button>`}<h1 class="h1">${esc(itemTitle(p))}</h1>
        ${pr.total ? `<div class="hero-prog">${bar(pr.pct)}<small>${pr.pct} % des listes</small></div>` : ''}</div>
    </div>
    <nav class="ptabs">${SECTIONS.map((x) => `<button class="ptab ${x.v === tab ? 'on' : ''}" data-tab="${x.v}">${icon(x.icon)}<span>${x.label}</span>${x.v !== tab && newIn(id, x.v) ? `<em class="dot" title="Nouveau">${newIn(id, x.v)}</em>` : ''}</button>`).join('')}</nav>
    <p class="muted small tab-hint">${esc(cur.hint)}</p>
    ${tab === 'infos' ? infos : ''}
    ${tab === 'fabrication' && !d.isTemplate ? (() => { const ts = projectToolsStat(p); return `<a class="buy-banner pm-banner" href="#/pm/${id}">${icon('tool')}<span><b>Matériel du chantier</b><small>${ts.need ? `${ts.need} outil${ts.need > 1 ? 's' : ''} choisi${ts.need > 1 ? 's' : ''} · ${ts.packed} chargé${ts.packed > 1 ? 's' : ''}${ts.need - ts.packed ? ` · il en manque ${ts.need - ts.packed}` : ' · tout est chargé'}` : 'Choisir dans « Mon matériel » ce qu\'il faut pour ce chantier'}</small>${ts.need ? `<div class="space-bar">${bar(Math.round((ts.packed / ts.need) * 100))}</div>` : ''}</span>${icon('chevron')}</a>`; })() : ''}
    ${tab === 'infos' && !d.isTemplate ? (() => { const ot = sortTasks(openTasks(id)); return `<section class="block"><div class="block-head"><h2>Tâches</h2>${ot.length ? `<span class="n">${String(ot.length).padStart(2, '0')}</span>` : ''}<a href="#/taches?p=${id}" class="more">Toutes ${icon('chevron')}</a><button class="btn small primary" id="p-task">${icon('plus')}<span>Tâche</span></button></div>
      ${ot.length ? `<div class="tasks">${ot.slice(0, 6).map((t) => taskRow(t, { showProject: false })).join('')}</div>${ot.length > 6 ? `<a class="muted small" href="#/taches?p=${id}">… et ${ot.length - 6} autre(s)</a>` : ''}` : '<p class="muted small">Rien à faire pour l\'instant.</p>'}</section>`; })() : ''}
    ${tab === 'admin' && !d.isTemplate ? (() => { const t = projectTime(id); return `${timerBanner(id)}<div class="buy-banner pm-banner rc-banner"><a class="grow rc-bl" href="#/temps?p=${id}">${icon('clock')}<span><b>Temps passé · ${hm(t.mins)}${t.est ? ' / ' + hm(t.est) : ''}</b><small>${t.n ? `${t.rate ? 'Main-d\'œuvre ' + t.cost.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }) + ' · ' : ''}${t.est && t.mins > t.est ? 'estimation dépassée · ' : ''}récap par étape` : 'Chrono ou saisie manuelle'}</small></span></a><button class="btn small" id="p-chrono">${icon('play')}<span>Chrono</span></button></div>`; })() : ''}
    ${tab === 'admin' && !d.isTemplate ? (() => { const rc = projectReceipts(id); return `<div class="buy-banner pm-banner rc-banner"><a class="grow rc-bl" href="#/justificatifs?p=${id}">${icon('receipt')}<span><b>Justificatifs · ${euro(rc.total)}</b><small>${rc.n ? `${rc.n} justificatif${rc.n > 1 ? "s" : ""} · détail et export` : 'Aucun ticket pour ce projet'}</small></span></a><button class="btn small primary" id="p-ticket">${icon('plus')}<span>Ticket</span></button></div>`; })() : ''}
    ${tab === 'notes' ? notesBlock(id) : `<section class="block">${contentsBlock(null, id, tab, tab === 'infos' ? 'Documents' : cur.label)}</section>`}
  </div>`;
  ['#p-newnote', '#p-newnote2'].forEach((sel) => $(sel)?.addEventListener('click', () => createKind('note', { project_id: id, parent_id: null })));
  bindAdd({ project_id: id, parent_id: null, section: tab });
  seenSet(id + ':' + tab);
  $$('[data-tab]').forEach((b) => b.onclick = () => { projTab.set(id, b.dataset.tab); route(true); });
  $('#p-edit2')?.addEventListener('click', () => projectForm(p));
  $('#p-task')?.addEventListener('click', () => taskForm(null, { project_id: id, onSave: () => route(true) }));
  $('#p-chrono')?.addEventListener('click', async () => { await startTimer({ project_id: id }); route(true); });
  bindTasks(main(), () => route(true));
  const stopT = bindTimer(main(), () => route(true));
  $('#p-ticket')?.addEventListener('click', () => addReceipt({ project_id: id, parent_id: null }));
  $('#p-edit').onclick = () => projectForm(p);
  if ($('#p-status')) $('#p-status').onclick = async () => {
    const v = await menu('Statut du projet', STATUS.map((s) => ({ label: s.label, icon: s.v === d.status ? 'check' : 'projects', value: s.v })));
    if (v) store.update(id, {}, { status: v });
  };
  $('#p-more').onclick = async () => {
    const c = await menu(itemTitle(p), [
      { label: 'Modifier les informations', icon: 'edit', value: 'edit' },
      { label: 'Dupliquer le projet', icon: 'copy', value: 'dup' },
      { label: 'Exporter tout le projet (ZIP)', icon: 'download', value: 'zip' },
      { label: d.isTemplate ? 'Ne plus utiliser comme modèle' : 'Enregistrer comme modèle', icon: 'template', value: 'tpl' },
      { label: d.status === 'archive' ? 'Désarchiver' : 'Archiver', icon: 'download', value: 'arch' },
      { label: 'Mettre à la corbeille', icon: 'trash', value: 'del', danger: true },
    ]);
    if (c === 'edit') projectForm(p);
    if (c === 'dup') { const n = await store.duplicate(id); location.hash = '#/p/' + n.id; }
    if (c === 'zip') exportProject(id);
    if (c === 'tpl') {
      if (d.isTemplate) await store.update(id, {}, { isTemplate: false });
      else {
        const n = await store.duplicate(id, { suffix: '' });
        await store.update(n.id, {}, { isTemplate: true, status: 'preparer', name: 'Modèle – ' + itemTitle(p), client: '', phone: '', email: '', address: '', start: '', due: '', cover: null });
        // listes remises à zéro, photos non reprises
        for (const d of store.descendants(n.id)) {
          if (d.kind === 'list') await store.update(d.id, {}, { entries: (d.data.entries || []).map((e) => ({ ...e, done: false, made: 0, have: 0 })) });
          if (d.kind === 'photo') await store.remove(d.id);
        }
        toast('Modèle créé : il apparaîtra à la création d\'un projet');
      }
    }
    if (c === 'arch') store.update(id, {}, { status: d.status === 'archive' ? 'termine' : 'archive' });
    if (c === 'del' && await confirmBox(`Mettre le projet « ${itemTitle(p)} » et tout son contenu à la corbeille ?`, { ok: 'Mettre à la corbeille', danger: true })) {
      await store.remove(id); location.hash = '#/projets';
      toast('Projet mis à la corbeille', { action: 'Annuler', onAction: () => store.restore(id) });
    }
  };
  return stopT;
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
  seenSet(f.id);
}

/* =================== Carnet, listes, photos, à classer =================== */
let noteQuery = '', noteFilter = 'toutes';
function viewNotes() {
  let notes = store.list((n) => (n.kind === 'note' || n.kind === 'sketch') && !store.get(n.project_id)?.data?.isTemplate);
  if (noteFilter === 'epinglees') notes = notes.filter((n) => n.data.pinned);
  else if (noteFilter === 'aclasser') notes = notes.filter((n) => !n.project_id);
  else if (noteFilter === 'projets') notes = notes.filter((n) => n.project_id);
  const q = noteQuery.toLowerCase();
  if (q) notes = notes.filter((n) => (itemTitle(n) + ' ' + plainText(n.data.body || '')).toLowerCase().includes(q));
  notes.sort((a, b) => (b.data.pinned ? 1 : 0) - (a.data.pinned ? 1 : 0) || b.updated_at.localeCompare(a.updated_at));
  main().innerHTML = `<div class="page">
    <div class="page-head"><h1 class="h1">Mes notes</h1><button class="btn" id="nsk">${icon('pencil')}<span>Croquis</span></button><button class="btn primary" id="nn">${icon('plus')}<span>Note</span></button></div>
    <div class="toolbar"><div class="searchbox">${icon('search')}<input class="input" id="nq" placeholder="Rechercher dans les notes…" value="${esc(noteQuery)}"></div></div>
    <div class="chips">${[['toutes', 'Toutes'], ['epinglees', 'Épinglées'], ['projets', 'Dans un projet'], ['aclasser', 'À classer']].map(([v, l]) => `<button class="chip-btn ${noteFilter === v ? 'on' : ''}" data-f="${v}">${l}</button>`).join('')}</div>
    ${notes.length ? `<div class="rows">${notes.map((n) => itemRow(n, { showPlace: true })).join('')}</div>` : '<div class="empty-card"><p>Aucune note ici.</p></div>'}
  </div>`;
  $('#nn').onclick = () => createKind('note', null);
  $('#nsk').onclick = () => createKind('sketch', null);
  $$('[data-f]').forEach((b) => b.onclick = () => { noteFilter = b.dataset.f; route(true); });
  const inp = $('#nq');
  inp.oninput = () => { noteQuery = inp.value; route(true); const i = $('#nq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
}

function viewLists() {
  const lists = store.list((it) => it.kind === 'list' && !it.data.template && !store.get(it.project_id)?.data?.isTemplate)
    .sort((a, b) => listProgress(a).left === 0 ? 1 : listProgress(b).left === 0 ? -1 : b.updated_at.localeCompare(a.updated_at));
  main().innerHTML = `<div class="page">
    <div class="page-head"><h1 class="h1">Mes listes</h1><button class="btn primary" id="nl">${icon('plus')}<span>Nouvelle liste</span></button></div>
    <p class="muted small">Toutes les listes de tous les projets. <a href="#/achats"><b>Voir les courses</b></a> · <a href="#/modeles">Modèles de listes</a></p>
    ${lists.length ? `<div class="rows">${lists.map((n) => itemRow(n, { showPlace: true })).join('')}</div>` : '<div class="empty-card"><p>Aucune liste pour l\'instant.</p></div>'}
  </div>`;
  $('#nl').onclick = () => createKind('list', { parent_id: null, project_id: null });
}

let buyGroup = 'categorie';
function viewShopping() {
  const items = shoppingItems();
  const groups = new Map();
  items.forEach((x) => {
    const key = buyGroup === 'categorie' ? x.category
      : buyGroup === 'projet' ? (x.mat ? 'Matériaux' : x.tool ? 'Mon matériel' : x.home ? 'Notre maison' : x.project ? itemTitle(x.project) : 'À classer')
      : (x.entry.supplier?.trim() || 'Fournisseur non précisé');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  });
  main().innerHTML = `<div class="page narrow">
    <div class="page-head"><h1 class="h1 grow">${icon('cart', 'h-ic')}Courses</h1>${items.length ? `<button class="icon-btn bordered" id="buy-plan" aria-label="Planifier" title="Planifier">${icon('calendar')}</button>` : ''}<button class="btn primary" id="buy-add">${icon('plus')}<span>Article</span></button></div>
    <p class="muted small">Tout ce qui reste à acheter : articles ajoutés avec le +, matériel des projets, achats de « Notre maison » et machines prévues dans « Mon matériel ». Cocher ici coche aussi à la source.</p>
    <div class="chips"><button class="chip-btn ${buyGroup === 'categorie' ? 'on' : ''}" data-g="categorie">Par catégorie</button><button class="chip-btn ${buyGroup === 'fournisseur' ? 'on' : ''}" data-g="fournisseur">Par fournisseur</button><button class="chip-btn ${buyGroup === 'projet' ? 'on' : ''}" data-g="projet">Par projet</button></div>
    ${items.length ? [...groups].sort((a, b) => (a[0].startsWith('Fournisseur non') ? 1 : 0) - (b[0].startsWith('Fournisseur non') ? 1 : 0) || a[0].localeCompare(b[0])).map(([k, arr]) => `<h3 class="group-title">${esc(k)} <span class="n">${arr.length}</span>${buyGroup === 'fournisseur' ? `<span class="grow"></span><button class="btn small ghost" data-plan="${esc(k)}">${icon('calendar')}<span>Planifier</span></button>` : ''}</h3>
      <div class="entries">${arr.map((x) => `<div class="entry buy" data-l="${x.list.id}" data-e="${x.entry.id}">
        <button class="check" data-buy aria-label="Acheté">${icon('check')}</button>
        <a class="e-main e-name" ${x.course ? `href="#/achats" data-course="${x.list.id}"` : `href="${x.mat ? '#/materiel?t=mat' : x.tool ? '#/materiel' : x.home ? '#/maison' : '#/l/' + x.list.id}"`}><b>${esc(x.entry.text)}</b><small>${esc(
          x.course ? [x.entry.qty ? 'Qté ' + x.entry.qty : '', x.entry.price ? x.entry.price + ' €' : '', buyGroup !== 'fournisseur' ? x.entry.supplier : '', buyGroup !== 'projet' && x.project ? itemTitle(x.project) : ''].filter(Boolean).join(' · ')
          : x.mat ? [x.entry.qty, x.entry.price ? x.entry.price + ' €' : '', buyGroup !== 'fournisseur' ? x.entry.supplier : '', buyGroup !== 'categorie' ? x.category : 'Matériaux'].filter(Boolean).join(' · ')
          : x.tool ? [x.entry.brand, x.entry.price ? x.entry.price + ' €' : '', buyGroup !== 'fournisseur' ? x.entry.supplier : '', buyGroup !== 'categorie' ? x.category : 'Mon matériel'].filter(Boolean).join(' · ')
          : x.home ? ['Maison : ' + (x.list.data.title || ''), x.entry.qty ? 'Qté ' + x.entry.qty : '', x.entry.price ? x.entry.price + ' €' : '', buyGroup !== 'fournisseur' ? x.entry.supplier : ''].filter(Boolean).join(' · ')
          : [x.missing ? `Manque ${x.missing}` : '', x.entry.dims, x.entry.ref, buyGroup !== 'fournisseur' ? x.entry.supplier : '', buyGroup !== 'projet' && x.project ? itemTitle(x.project) : ''].filter(Boolean).join(' · '))}</small></a>
        ${x.entry.link ? `<a class="icon-btn dim" href="${esc(x.entry.link)}" target="_blank" rel="noopener" aria-label="Voir le produit">${icon('link')}</a>` : ''}
        <button class="icon-btn dim" data-where aria-label="Fournisseur, lien, prix">${icon('edit')}</button>
        ${x.home || x.tool || x.mat || x.course ? '' : `<span class="cval"><b>${+x.entry.have || 0}</b>/${+x.entry.need || 0}</span>`}
      </div>`).join('')}</div>`).join('')
      : `<div class="empty-card done">${icon('check')}<p>Rien à acheter pour l'instant.<br>Le matériel des listes « Matériel et fournitures » apparaît ici.</p></div>`}
  </div>`;
  $$('[data-g]').forEach((b) => b.onclick = () => { buyGroup = b.dataset.g; route(true); });
  $('#buy-plan')?.addEventListener('click', () => planShopTrip(items));
  $('#buy-add').onclick = () => courseForm(null, { onSave: () => route(true) });
  $$('[data-course]').forEach((a) => a.onclick = (e) => { e.preventDefault(); courseForm(store.get(a.dataset.course), { onSave: () => route(true) }); });
  $$('[data-plan]').forEach((b) => b.onclick = () => planShopTrip(items, b.dataset.plan));
  $$('[data-where]').forEach((b) => b.onclick = async () => {
    const row = b.closest('.entry');
    const x = items.find((i) => i.entry.id === row.dataset.e && i.list.id === row.dataset.l);
    const v = await buyInfoBox(x.entry.text, x.entry, { qty: !!(x.home || x.mat) });
    if (v) { await saveBuyInfo(x, v); toast('Enregistré'); route(true); }
  });
  $$('[data-buy]').forEach((b) => b.onclick = () => {
    const row = b.closest('.entry');
    const x = items.find((i) => i.entry.id === row.dataset.e);
    b.classList.add('on'); row.classList.add('done');
    setTimeout(async () => {
      await updateEntry(row.dataset.l, row.dataset.e, { done: true, have: Math.max(+x.entry.have || 0, +x.entry.need || 0) });
      toast(x.tool ? `« ${x.entry.text} » est dans votre matériel` : 'Marqué comme acheté', { action: 'Annuler', onAction: () => updateEntry(row.dataset.l, row.dataset.e, { done: false, have: x.home ? 0 : x.entry.have || 0 }) });
    }, 250);
  });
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
    <div class="photo-actions"><button class="btn primary" id="pannot">${icon('ruler')}<span>Coter / annoter</span></button>
    <button class="btn ghost" id="pmove">${icon('move')}<span>${ph.data.inbox || !ph.project_id ? 'Ranger' : 'Déplacer'}</span></button></div>
    <p class="muted small">« Coter / annoter » crée un relevé à part : la photo d'origine n'est jamais modifiée.</p>
  </div>`;
  current.live = false;
  $('#pb').onclick = () => back('#/photos');
  imageUrl(ph.data.path).then((u) => { if (u) $('#pdl').href = u; });
  $('#pcap').onchange = (e) => store.update(id, {}, { caption: e.target.value });
  $('#pannot').onclick = async () => {
    const it = await store.create('sketch', { parent_id: ph.parent_id, project_id: ph.project_id, data: { title: ph.data.caption || '', bg: 'photo', photo: ph.data.path, sourcePhoto: id, strokes: [], inbox: !ph.project_id, ...(ph.project_id && !ph.parent_id ? { section: 'conception' } : {}) } });
    location.hash = '#/s/' + it.id;
  };
  $('#pmove').onclick = async () => {
    const d = await pickDestination(ph);
    if (!store.get(id)) return back('#/photos'); // ajoutée à une finition ou une note
    if (d) { await store.move(id, d); toast('Photo rangée'); current.live = true; route(true); }
  };
}

/* =================== Planifier un passage en magasin (agenda du téléphone) =================== */
const NO_SHOP = 'Fournisseur non précisé';
const shopOf = (x) => x.entry.supplier?.trim() || NO_SHOP;
function buyLine(x) {
  const q = x.home || x.mat ? x.entry.qty : x.missing;
  const from = x.mat ? 'Matériaux' : x.tool ? 'Mon matériel' : x.home ? 'Maison : ' + (x.list.data.title || '') : x.project ? itemTitle(x.project) : '';
  return `${q ? q + ' × ' : ''}${x.entry.text}${x.entry.ref ? ' (réf. ' + x.entry.ref + ')' : ''}${from ? ' — ' + from : ''}`;
}
function nextFriday() {
  const d = new Date(); d.setDate(d.getDate() + (((5 - d.getDay()) + 7) % 7 || 7)); return d.toISOString().slice(0, 10);
}
function planShopTrip(items, shop) {
  const shops = [...new Set(items.map(shopOf))].sort((a, b) => (a === NO_SHOP) - (b === NO_SHOP) || a.localeCompare(b));
  if (!shop) shop = shops.find((s) => s !== NO_SHOP) || '';
  const pick = (s) => items.filter((x) => !s || s === '__all' || shopOf(x) === s);
  sheet({
    title: 'Planifier un passage',
    body: `<label class="field"><span>Magasin</span><select class="input" id="sp-shop">${shops.map((s) => `<option value="${esc(s)}" ${s === shop ? 'selected' : ''}>${esc(s === NO_SHOP ? 'Sans magasin précisé' : s)}</option>`).join('')}<option value="__all" ${!shop ? 'selected' : ''}>Toute la liste</option></select></label>
      <label class="field" id="sp-namef" style="display:none"><span>Nom du magasin</span><input class="input" id="sp-name" placeholder="Ex. Leroy Merlin"></label>
      <div class="form-2"><label class="field"><span>Jour</span><input class="input" type="date" id="sp-date" value="${nextFriday()}"></label>
      <label class="field"><span>Heure</span><input class="input" type="time" id="sp-time" value="17:30"></label></div>
      <div class="field"><span>À acheter</span><div class="sp-items" id="sp-items"></div></div>
      <p class="muted small">L'évènement s'ajoute à l'agenda du téléphone, avec la liste et un rappel 1 h avant.</p>`,
    actions: `<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="sp-ics">${icon('calendar')}<span>Ajouter à mon agenda</span></button>`,
    onOpen: (el, api) => {
      const sel = el.querySelector('#sp-shop');
      const draw = () => {
        const s = sel.value;
        el.querySelector('#sp-namef').style.display = s === NO_SHOP || s === '__all' ? '' : 'none';
        el.querySelector('#sp-items').innerHTML = pick(s).map((x, i) => `<label class="sp-item"><input type="checkbox" checked data-i="${i}"><span>${esc(buyLine(x))}</span></label>`).join('') || '<p class="muted small">Rien à acheter ici.</p>';
      };
      sel.onchange = draw; draw();
      const build = () => {
        const s = sel.value;
        const chosen = pick(s).filter((_, i) => el.querySelector(`[data-i="${i}"]`)?.checked);
        if (!chosen.length) { toast('Cochez au moins un article'); return null; }
        const name = s === NO_SHOP || s === '__all' ? el.querySelector('#sp-name').value.trim() : s;
        const date = el.querySelector('#sp-date').value; const time = el.querySelector('#sp-time').value || '17:30';
        if (!date) { toast('Choisissez le jour'); return null; }
        const start = new Date(`${date}T${time}`), end = new Date(start.getTime() + 45 * 60000);
        const appUrl = location.origin + location.pathname + '#/achats';
        const title = `Courses${name ? ' · ' + name : ''} (${chosen.length} article${chosen.length > 1 ? 's' : ''})`;
        const details = `À acheter${name ? ' chez ' + name : ''} :\n${chosen.map((x) => '• ' + buyLine(x)).join('\n')}\n\nListe à jour dans Atelier Guigui : ${appUrl}`;
        return { title, details, start, end, name };
      };
      el.querySelector('#sp-ics').onclick = () => {
        const e = build(); if (!e) return;
        const f = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
        const t = (v) => String(v).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
        const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Atelier Guigui//FR', 'BEGIN:VEVENT', `UID:${crypto.randomUUID()}@atelier-guigui`, `DTSTAMP:${f(new Date())}`,
          `DTSTART:${f(e.start)}`, `DTEND:${f(e.end)}`, `SUMMARY:${t(e.title)}`, `DESCRIPTION:${t(e.details)}`, e.name ? `LOCATION:${t(e.name)}` : '',
          'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${t(e.title)}`, 'TRIGGER:-PT1H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = `courses-${(e.name || 'magasin').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').toLowerCase()}.ics`; a.click();
        api.close(); toast('Touchez le fichier téléchargé : votre agenda l\'ajoute', { ms: 7000 });
      };
    },
  });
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
      const hay = [itemTitle(it), d.category, d.room, d.supplier, d.brand, d.client, d.address, d.description, d.notes, d.caption, plainText(d.body || ''),
        d.title, d.link, ...(d.sub || []).map((x) => x.text),
        ...(d.entries || []).map((e) => [e.text, e.ref, e.supplier, e.notes, e.material, e.dims].join(' '))].join(' ').toLowerCase();
      return hay.includes(q);
    }).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 80);
  }
  const groups = [['project', 'Projets'], ['folder', 'Dossiers'], ['list', 'Listes'], ['note', 'Notes'], ['photo', 'Photos'], ['sketch', 'Croquis'], ['task', 'Tâches'], ['idea', 'Idées'], ['plan', 'Plans'], ['receipt', 'Justificatifs'], ['course', 'Courses'], ['tool', 'Mon matériel'], ['material', 'Matériaux'], ['homejob', 'Notre maison']];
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
function exportData() {
  const blob = new Blob([JSON.stringify({ app: 'Atelier Guigui', exported: new Date().toISOString(), items: store.exportAll() }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `atelier-guigui-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`; a.click();
}

/* =================== Raccourcis du téléphone (appui long sur l'icône) =================== */
function quickAction() {
  const params = new URLSearchParams(location.search);
  const action = params.get('action');
  if (!action) return;
  params.delete('action');
  history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : '') + location.hash);
  if (action === 'note') return createKind('note', null);
  if (action !== 'photo') return;
  let count = 0, pending = [];
  const wrap = document.createElement('div');
  wrap.className = 'qp-wrap';
  wrap.innerHTML = `<div class="qp">
    <p class="eyebrow">Photo rapide · va dans « À classer »</p>
    <button class="qp-shot" id="qp-cam">${icon('camera')}<span>Prendre la photo</span></button>
    <p class="qp-count" id="qp-n"></p>
    <button class="btn primary qp-file" id="qp-file" hidden>${icon('move')}<span>Ranger…</span></button>
    <div class="qp-actions"><button class="btn ghost" id="qp-lib">${icon('image')}<span>Galerie</span></button><button class="btn" id="qp-done">${icon('check')}<span>Terminé</span></button></div>
  </div>`;
  document.body.appendChild(wrap);
  const take = async (capture) => {
    const files = await pickFiles({ multiple: !capture, capture });
    if (files.length) wrap.querySelector('#qp-n').textContent = 'Enregistrement…';
    for (const f of files) {
      const path = await saveImage(f);
      pending.push(await store.create('photo', { data: { path, caption: '', inbox: true } }));
      count++;
    }
    if (files.length && wrap.isConnected) {
      showCount();
      wrap.querySelector('#qp-cam span').textContent = 'Encore une photo';
      if (navigator.vibrate) navigator.vibrate(15);
    }
  };
  // « Ranger… » : les photos qu'on vient de prendre (pas encore rangées) vont dans une finition, une note ou un projet
  function showCount() {
    pending = pending.filter((p) => store.get(p.id)?.data?.inbox);
    const n = pending.length;
    wrap.querySelector('#qp-n').textContent = n ? `${n} photo${n > 1 ? 's' : ''} dans « À classer »` : (count ? 'Photos rangées' : '');
    const fb = wrap.querySelector('#qp-file');
    fb.hidden = !n;
    fb.querySelector('span').textContent = n > 1 ? `Ranger ces ${n} photos…` : 'Ranger cette photo…';
  }
  $('#qp-file').onclick = async () => {
    if (!pending.length) return;
    const d = await pickDestination(pending[0], { extra: pending.slice(1) });
    if (d) { for (const p of pending) await store.move(p.id, d); toast(pending.length > 1 ? 'Photos rangées' : 'Photo rangée'); }
    if (wrap.isConnected) showCount();
  };
  $('#qp-cam').onclick = () => take(true);
  $('#qp-lib').onclick = () => take(false);
  $('#qp-done').onclick = () => { wrap.remove(); location.hash = pending.some((p) => store.get(p.id)?.data?.inbox) ? '#/inbox' : '#/'; };
}

/* =================== Menu latéral =================== */
function openDrawer() {
  if (document.querySelector('.drawer-wrap')) return;
  const inbox = store.list((it) => it.data?.inbox).length;
  const buy = shoppingItems().length;
  const theme = document.documentElement.dataset.theme;
  const h = location.hash || '#/';
  const link = (r, ic, label, badge) => `<a class="dr-link ${h === r ? 'on' : ''}" href="${r}">${icon(ic)}<span>${label}</span>${badge ? `<em>${badge}</em>` : ''}</a>`;
  const wrap = document.createElement('div');
  wrap.className = 'drawer-wrap';
  wrap.innerHTML = `<aside class="drawer" role="dialog" aria-label="Menu">
    <div class="dr-head"><span>Atelier <b>Guigui</b></span><button class="icon-btn" data-close aria-label="Fermer">${icon('close')}</button></div>
    <button class="btn primary dr-new" id="dr-new">${icon('plus')}<span>Créer</span></button>
    <nav>
      <p class="dr-sec">Atelier</p>
      ${link('#/', 'home', 'Accueil')}
      ${link('#/projets', 'projects', 'Mes projets')}
      ${link('#/maison', 'house', 'Notre maison')}
      ${link('#/materiel', 'tool', 'Mon matériel')}
      ${link('#/materiel?t=mat', 'material', 'Matériaux')}
      ${link('#/achats', 'cart', 'Courses', buy)}
      <p class="dr-sec">Contenus</p>
      ${link('#/notes', 'note', 'Mes notes')}
      ${link('#/listes', 'list', 'Mes listes')}
      ${link('#/taches', 'tasks', 'Tâches')}
      ${link('#/temps', 'clock', 'Temps de travail')}
      ${link('#/idees', 'idea', 'Idées')}
      ${link('#/plans', 'plan', 'Mes plans')}
      ${link('#/justificatifs', 'receipt', 'Justificatifs')}
      ${link('#/photos', 'photo', 'Mes photos')}
      ${link('#/inbox', 'inbox', 'À classer', inbox)}
      ${link('#/recherche', 'search', 'Recherche')}
      <p class="dr-sec">Organisation</p>
      <a class="dr-link" href="#/projets" data-models>${icon('template')}<span>Modèles de projets</span></a>
      ${link('#/modeles', 'list', 'Modèles de listes')}
      ${link('#/corbeille', 'trash', 'Corbeille', store.trash().length || '')}
      <p class="dr-sec">Application</p>
      ${link('#/reglages', 'settings', 'Réglages')}
      <button class="dr-link" id="dr-theme">${icon(theme === 'dark' ? 'sun' : 'moon')}<span>${theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}</span></button>
      <button class="dr-link" id="dr-sync">${icon(status.online ? 'cloud' : 'cloudOff')}<span>Synchroniser maintenant</span><small>${status.pending ? status.pending + ' en attente' : status.online ? 'À jour' : 'Hors ligne'}</small></button>
      <button class="dr-link" id="dr-export">${icon('download')}<span>Sauvegarder mes données</span></button>
    </nav>
    <p class="dr-foot">${esc(status.user?.email || '')}<br>Version ${VERSION}</p>
  </aside>`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('in'));
  const close = () => { wrap.classList.remove('in'); setTimeout(() => wrap.remove(), 220); document.removeEventListener('keydown', esc_); };
  const esc_ = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc_);
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]') || e.target.closest('a.dr-link')) close(); });
  wrap.querySelector('[data-models]').addEventListener('click', () => { projFilter = 'modeles'; });
  wrap.querySelector('#dr-new').onclick = () => { close(); setTimeout(() => quickCreate(), 230); };
  wrap.querySelector('#dr-theme').onclick = () => { localStorage.setItem('theme', theme === 'dark' ? 'light' : 'dark'); applyTheme(); close(); route(true); };
  wrap.querySelector('#dr-sync').onclick = async () => { close(); await sync(); toast(status.error ? 'Synchronisation impossible pour l\'instant' : 'Tout est synchronisé'); };
  wrap.querySelector('#dr-export').onclick = () => { close(); exportData(); };
}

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
  $('#export').onclick = exportData;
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
    ${t.length ? `<div class="rows">${t.map((it) => `<div class="row"><div class="row-main"><div class="row-ic k-${it.kind}">${icon({ project: 'projects', folder: 'folder', list: 'list', note: 'note', photo: 'photo', tool: 'tool', homejob: 'house' }[it.kind])}</div><div class="row-text"><div class="row-title">${esc(itemTitle(it))}</div><div class="row-meta"><span>Supprimé ${ago(it.deleted_at)}</span></div></div></div>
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
