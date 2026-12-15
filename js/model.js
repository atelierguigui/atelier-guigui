// Règles métier partagées : statuts, types de listes, progression, rangement.
import { store, imageUrl } from './store.js';
import { esc, icon, menu, promptBox, confirmBox, toast, sheet, fdate } from './ui.js';
import { jobForm } from './home.js';
import { toolForm } from './tools.js';
import { materialForm } from './materials.js';

export const STATUS = [
  { v: 'preparer', label: 'À préparer' },
  { v: 'en_cours', label: 'En cours' },
  { v: 'attente', label: 'En attente' },
  { v: 'termine', label: 'Terminé' },
  { v: 'archive', label: 'Archivé' },
];
export const statusLabel = (v) => STATUS.find((s) => s.v === v)?.label || 'À préparer';

export const LIST_TYPES = [
  { v: 'simple', label: 'Liste simple', hint: 'Cases à cocher : appels, vérifications, étapes…', icon: 'list' },
  { v: 'materiel', label: 'Matériel et fournitures', hint: 'Quantité nécessaire / disponible, référence, fournisseur', icon: 'material' },
  { v: 'fabrication', label: 'Liste de fabrication', hint: 'Pièces à fabriquer avec compteur + / −', icon: 'ruler' },
  { v: 'outillage', label: 'Matériel à emporter', hint: 'Outils du chantier, choisis dans « Mon matériel »', icon: 'tasks' },
];
export const listTypeLabel = (v) => LIST_TYPES.find((t) => t.v === v)?.label || 'Liste';

export const PROJECT_TEMPLATES = {
  vide: { label: 'Projet vide', folders: [] },
  standard: {
    label: 'Modèle complet (12 dossiers)',
    folders: [['Informations générales', 'infos'], ['Tâches', 'infos'], ['Relevés de cotes', 'conception'], ['Croquis', 'conception'],
      ['Plans techniques', 'conception'], ['Photos avant travaux', 'conception'], ['Matériaux', 'fabrication'], ['Listes de fabrication', 'fabrication'],
      ['Photos de fabrication', 'fabrication'], ['Photos de pose', 'fabrication'], ['Achats et justificatifs', 'admin'], ['Temps de travail', 'admin']],
  },
  essentiel: { label: 'Modèle essentiel (4 dossiers)', folders: [['Relevés et plans', 'conception'], ['Fabrication', 'fabrication'], ['Photos', 'fabrication'], ['Achats', 'admin']] },
};

export const SECTIONS = [
  { v: 'infos', label: 'Infos', icon: 'info', hint: 'Client, chantier, notes générales' },
  { v: 'conception', label: 'Conception', icon: 'pencil', hint: 'Relevés de cotes, croquis, plans, idées' },
  { v: 'fabrication', label: 'Fabrication', icon: 'ruler', hint: 'Pièces, matériel, étapes, pose' },
  { v: 'admin', label: 'Admin', icon: 'receipt', hint: 'Achats, justificatifs, temps, documents' },
  { v: 'notes', label: 'Notes', icon: 'note', hint: 'Toutes les notes du projet' },
];
// Rubrique d'un élément : celle choisie, sinon devinée d'après son nom et son type
export function sectionOf(it) {
  if (it.kind === 'note') return 'notes';
  if (it.data?.section) return it.data.section;
  const n = (itemTitle(it) || '').toLowerCase();
  if (/achat|justif|factur|devis|temps|admin|ticket|document|contrat|paiement|compta/.test(n)) return 'admin';
  if (/relev|cote|croquis|plan|dessin|concept|inspir|idée|idee|avant travaux|implant|mesure|esquisse/.test(n)) return 'conception';
  if (/fabric|matéri|materi|pièce|piece|découp|decoup|assembl|finition|pose|outil|étape|etape|montage|livraison|chantier/.test(n)) return 'fabrication';
  if (/info|général|general|client|tâche|tache/.test(n)) return 'infos';
  if (it.kind === 'sketch' || it.kind === 'plan') return 'conception';
  if (it.kind === 'task') return d.title?.trim() || 'Tâche';
  if (it.kind === 'course') return d.text?.trim() || 'Article';
  if (it.kind === 'timelog') return (d.category || 'Temps') + (d.note ? ' · ' + d.note : '');
  if (it.kind === 'idea') return d.title?.trim() || (d.link ? d.link.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] : d.notes?.slice(0, 60)) || 'Idée';
  if (it.kind === 'receipt') return 'admin';
  if (it.kind === 'list') return 'fabrication';
  if (it.kind === 'photo') return 'fabrication';
  return 'infos';
}

export const KIND_ICON = { project: 'projects', folder: 'folder', list: 'list', note: 'note', photo: 'photo', tool: 'tool', homejob: 'house', material: 'material', sketch: 'pencil', plan: 'plan', receipt: 'receipt', task: 'tasks', idea: 'idea', timelog: 'clock', course: 'cart' };

export function itemTitle(it) {
  if (!it) return '';
  const d = it.data || {};
  if (it.kind === 'note') return d.title?.trim() || firstLine(d.body) || 'Note sans titre';
  if (it.kind === 'photo') return d.caption?.trim() || 'Photo du ' + fdate(it.created_at);
  if (it.kind === 'homejob') return d.title?.trim() || 'Finition';
  if (it.kind === 'task') return d.title?.trim() || 'Tâche';
  if (it.kind === 'course') return d.text?.trim() || 'Article';
  if (it.kind === 'timelog') return (d.category || 'Temps') + (d.note ? ' · ' + d.note : '');
  if (it.kind === 'idea') return d.title?.trim() || (d.link ? d.link.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] : d.notes?.slice(0, 60)) || 'Idée';
  if (it.kind === 'receipt') return d.supplier?.trim() || d.description?.trim() || 'Ticket du ' + fdate(d.date || it.created_at);
  if (it.kind === 'sketch') return d.title?.trim() || (d.photo ? 'Relevé du ' : 'Croquis du ') + fdate(it.created_at);
  return d.name?.trim() || 'Sans titre';
}
function firstLine(html = '') {
  const t = html.replace(/<(br|\/div|\/p|\/h[1-3]|\/li)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
  return t.split('\n').map((s) => s.trim()).find(Boolean)?.slice(0, 80) || '';
}
export const plainText = (html = '') => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/* ---------- Progression des listes ---------- */
export function entryDone(type, e) {
  if (e.section) return false;
  if (e.done) return true;
  if (type === 'fabrication') return (+e.total || 0) > 0 && (+e.made || 0) >= (+e.total || 0);
  if (type === 'materiel') return (+e.need || 0) > 0 && (+e.have || 0) >= (+e.need || 0);
  return false;
}
export function listProgress(list) {
  const type = list.data?.type || 'simple';
  const entries = (list.data?.entries || []).filter((e) => !e.section);
  const done = entries.filter((e) => entryDone(type, e)).length;
  return { done, total: entries.length, left: entries.length - done, pct: entries.length ? Math.round((done / entries.length) * 100) : 0 };
}
export function projectProgress(projectId) {
  const lists = store.list((it) => it.kind === 'list' && it.project_id === projectId && !it.data?.template);
  let done = 0, total = 0;
  lists.forEach((l) => { const p = listProgress(l); done += p.done; total += p.total; });
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0, lists: lists.length };
}
export const bar = (pct, cls = '') => `<div class="bar ${cls}" style="--p:${pct}%" role="progressbar" aria-valuenow="${pct}"></div>`;

/* ---------- Emplacement ---------- */
export function pathOf(it) {
  const out = [];
  let cur = it.parent_id ? store.get(it.parent_id) : null;
  let guard = 0;
  while (cur && guard++ < 30) { out.unshift(cur); cur = cur.parent_id ? store.get(cur.parent_id) : null; }
  const proj = it.kind !== 'project' && it.project_id ? store.get(it.project_id) : null;
  if (proj) out.unshift(proj);
  return out;
}
export function placeLabel(it) {
  if (it.kind === 'tool') return 'Mon matériel · ' + (it.data.category || '');
  if (it.kind === 'material') return 'Matériaux · ' + (it.data.category || '');
  if (it.kind === 'homejob') return 'Notre maison' + (it.data.room ? ' · ' + it.data.room : '');
  if (it.data?.inbox) return 'À classer';
  const p = pathOf(it);
  if (!p.length) return 'À classer';
  return p.map(itemTitle).join(' › ');
}
export function routeOf(it) {
  if (it.kind === 'tool') return '#/materiel';
  if (it.kind === 'course') return '#/achats';
  if (it.kind === 'task') return '#/taches' + (it.project_id ? '?p=' + it.project_id : '');
  if (it.kind === 'timelog') return '#/temps' + (it.project_id ? '?p=' + it.project_id : '');
  if (it.kind === 'idea') return '#/idees' + (it.project_id ? '?p=' + it.project_id : '');
  if (it.kind === 'material') return '#/materiel?t=mat';
  if (it.kind === 'homejob') return '#/maison';
  return { project: '#/p/', folder: '#/f/', list: '#/l/', note: '#/n/', photo: '#/photo/', sketch: '#/s/', plan: '#/plan/', receipt: '#/ticket/' }[it.kind] + it.id;
}

const planThumb = (p) => { const vs = p.data.versions || []; return (vs.find((v) => v.id === p.data.current) || vs[vs.length - 1])?.thumb; };

/* ---------- Ligne d'élément ---------- */
export function itemRow(it, { showPlace = false, handle = false, folderOnly = false } = {}) {
  let meta = '';
  if (it.kind === 'list') {
    const p = listProgress(it);
    meta = `<span>${esc(listTypeLabel(it.data.type))} · ${p.done}/${p.total}</span>${bar(p.pct, 'mini')}`;
  } else if (it.kind === 'folder') {
    const n = store.children(it.id).length;
    meta = `<span>${n} élément${n > 1 ? 's' : ''}</span>`;
  } else if (it.kind === 'note') {
    meta = `<span>${esc(plainText(it.data.body).slice(0, 90))}</span>`;
  } else if (it.kind === 'photo') {
    meta = `<span>${fdate(it.created_at)}</span>`;
  } else if (it.kind === 'task') {
    meta = `<span>${it.data.done ? 'Faite' : 'À faire'}${it.data.due ? ' · ' + fdate(it.data.due) : ''}</span>`;
  } else if (it.kind === 'idea') {
    meta = `<span>${esc(it.data.category || 'Idée')}</span>`;
  } else if (it.kind === 'receipt') {
    const a = parseFloat(String(it.data.amount ?? '').replace(/\s/g, '').replace(',', '.')) || 0;
    meta = `<span>${a.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })} · ${fdate(it.data.date || it.created_at)}${it.data.file ? '' : ' · sans photo'}</span>`;
  } else if (it.kind === 'plan') {
    const n = (it.data.versions || []).length;
    meta = `<span>Plan${n > 1 ? ` · ${n} versions` : ''}</span>`;
  } else if (it.kind === 'sketch') {
    meta = `<span>${it.data.photo ? 'Relevé sur photo' : 'Croquis'} · ${(it.data.strokes || []).filter((x) => x.t === 'dim').length} cote(s)</span>`;
  }
  if (showPlace) meta = `<span class="place">${esc(placeLabel(it))}</span>` + meta;
  if (folderOnly) {
    const f = pathOf(it).filter((x) => x.kind === 'folder');
    meta = (f.length ? `<span class="place">${icon('folder', 'tiny')} ${esc(f.map(itemTitle).join(' › '))}</span>` : `<span class="place muted-place">Non rangée</span>`) + meta;
  }
  const thumb = it.kind === 'photo'
    ? `<div class="row-thumb" data-img="${esc(it.data.path)}"></div>`
    : it.kind === 'plan' && planThumb(it) ? `<div class="row-thumb" style="background-image:url('${planThumb(it)}')"></div>`
    : it.kind === 'idea' && it.data.photo ? `<div class="row-thumb" data-img="${esc(it.data.photo)}"></div>`
    : it.kind === 'receipt' && it.data.file?.thumb ? `<div class="row-thumb" style="background-image:url('${it.data.file.thumb}')"></div>`
    : it.kind === 'sketch' && it.data.thumb ? `<div class="row-thumb" style="background-image:url('${it.data.thumb}')"></div>`
    : `<div class="row-ic k-${it.kind}">${icon(KIND_ICON[it.kind])}</div>`;
  return `<div class="row" data-id="${it.id}">
    ${handle ? `<div class="grip" aria-label="Déplacer">${icon('grip')}</div>` : ''}
    <a class="row-main" href="${routeOf(it)}">${thumb}
      <div class="row-text"><div class="row-title">${it.data?.pinned ? icon('pin', 'tiny red') : ''}${esc(itemTitle(it))}</div><div class="row-meta">${meta}</div></div>
    </a>
    <button class="icon-btn" data-more="${it.id}" aria-label="Actions">${icon('more')}</button>
  </div>`;
}

// Charge les vignettes d'images présentes dans un bloc
export function hydrateImages(root) {
  root.querySelectorAll('[data-img]').forEach(async (el) => {
    const path = el.dataset.img;
    if (!path || el.dataset.loaded) return;
    el.dataset.loaded = '1';
    const u = await imageUrl(path);
    if (u) {
      if (el.tagName === 'IMG') el.src = u; else el.style.backgroundImage = `url("${u}")`;
      el.classList.add('has-img');
    } else el.classList.add('no-img');
  });
}

/* ---------- Actions sur un élément ---------- */
export async function itemActions(it, { go } = {}) {
  const isNote = it.kind === 'note';
  const choice = await menu(itemTitle(it), [
    it.kind !== 'photo' && { label: 'Renommer', icon: 'edit', value: 'rename' },
    isNote && { label: it.data.pinned ? 'Désépingler' : 'Épingler', icon: 'pin', value: 'pin' },
    { label: 'Ranger / déplacer', icon: 'move', value: 'move' },
    it.project_id && !it.parent_id && { label: 'Changer de rubrique', icon: 'projects', value: 'section' },
    it.kind !== 'photo' && { label: 'Dupliquer', icon: 'copy', value: 'dup' },
    it.kind === 'list' && { label: 'Enregistrer comme modèle', icon: 'template', value: 'tpl' },
    { label: 'Mettre à la corbeille', icon: 'trash', value: 'del', danger: true },
  ]);
  if (!choice) return;
  if (choice === 'rename') {
    const key = isNote ? 'title' : 'name';
    const v = await promptBox('Renommer', { value: itemTitle(it) });
    if (v) await store.update(it.id, {}, { [key]: v });
  } else if (choice === 'section') {
    const cur = sectionOf(it);
    const v = await menu('Rubrique du projet', SECTIONS.map((x) => ({ label: x.label, icon: x.v === cur ? 'check' : x.icon, value: x.v })));
    if (v) { await store.update(it.id, {}, { section: v }); toast('Déplacé dans « ' + SECTIONS.find((x) => x.v === v).label + ' »'); }
  } else if (choice === 'pin') {
    await store.update(it.id, {}, { pinned: !it.data.pinned });
  } else if (choice === 'move') {
    const dest = await pickDestination(it);
    if (dest) { await store.move(it.id, dest); toast('Élément rangé'); }
  } else if (choice === 'dup') {
    await store.duplicate(it.id);
    toast('Copie créée');
  } else if (choice === 'tpl') {
    await saveListTemplate(it);
  } else if (choice === 'del') {
    await store.remove(it.id);
    toast('Mis à la corbeille', { action: 'Annuler', onAction: () => store.restore(it.id) });
    if (go) go();
  }
}

export async function saveListTemplate(list) {
  const name = await promptBox('Nom du modèle', { value: itemTitle(list) });
  if (!name) return;
  const entries = (list.data.entries || []).map((e) => ({ ...e, id: crypto.randomUUID(), done: false, made: 0, have: 0 }));
  await store.create('list', { data: { name, type: list.data.type, entries, template: true } });
  toast('Modèle enregistré');
}

/* ---------- Choisir un emplacement ---------- */
export function pickDestination(moving, { extra = [] } = {}) {
  const blocked = new Set(moving ? [moving.id, ...store.descendantsAll(moving.id).map((d) => d.id)] : []);
  const subFolders = (parentId, projectId) => store.children(parentId, projectId).filter((c) => c.kind === 'folder' && !blocked.has(c.id));
  // un niveau = une ligne ; la flèche déplie ce qu'il y a dedans
  const node = (it, projectId, depth) => {
    const kids = subFolders(it.kind === 'project' ? null : it.id, projectId);
    return `<div class="dnode">
      <div class="drow" style="--d:${depth}">
        <button class="dpick ${it.kind === 'project' ? 'strong' : ''}" data-p="${it.kind === 'project' ? '' : it.id}" data-proj="${projectId}">${icon(it.kind === 'project' ? 'projects' : 'folder')}<span>${esc(itemTitle(it))}</span></button>
        ${kids.length ? `<button class="dtoggle" aria-label="Voir les dossiers"><small>${kids.length}</small>${icon('down')}</button>` : ''}
      </div>
      ${kids.length ? `<div class="dkids" hidden>${kids.map((k) => node(k, projectId, depth + 1)).join('')}</div>` : ''}
    </div>`;
  };
  const projects = store.byKind('project').filter((p) => !p.data.isTemplate && p.data.status !== 'archive')
    .sort((a, b) => (a.data.status === 'termine') - (b.data.status === 'termine') || b.updated_at.localeCompare(a.updated_at));
  const convertible = moving && ['photo', 'note'].includes(moving.kind);
  // une photo peut aussi rejoindre une finition ou une note déjà écrite (au lieu d'en créer une deuxième)
  const isPhoto = moving?.kind === 'photo';
  const openJobs = isPhoto ? store.byKind('homejob').filter((j) => !j.data.done).sort((a, b) => b.updated_at.localeCompare(a.updated_at)) : [];
  const notes = isPhoto ? store.byKind('note').filter((n) => !n.data.template).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 40) : [];
  const toggle = (n) => `<button class="dtoggle" aria-label="Voir la liste"><small>${n}</small>${icon('down')}</button>`;
  const attachRow = (it, sub) => `<div class="drow" style="--d:1"><button class="dpick" data-attach="${it.id}">${icon(it.kind === 'note' ? 'note' : 'plus')}<span>${esc(itemTitle(it))}${sub ? `<small>${esc(sub)}</small>` : ''}</span></button></div>`;
  const body = `<div class="dest-list">
    <div class="drow"><button class="dpick" data-inbox="1">${icon('inbox')}<span>À classer</span></button></div>
    ${convertible ? `<div class="dest-sep">Espaces</div>
      <div class="dnode">
        <div class="drow"><button class="dpick strong" data-special="home">${icon('house')}<span>Notre maison<small>${openJobs.length ? 'Nouvelle finition · ou flèche : ajouter à une finition existante' : 'En faire une finition à faire'}</small></span></button>${openJobs.length ? toggle(openJobs.length) : ''}</div>
        ${openJobs.length ? `<div class="dkids" hidden>${openJobs.map((j) => attachRow(j, ['Ajouter la photo', j.data.room].filter(Boolean).join(' · '))).join('')}</div>` : ''}
      </div>
      <div class="drow"><button class="dpick strong" data-special="tool">${icon('tool')}<span>Mon matériel<small>Un outil que j'ai</small></span></button></div>
      <div class="drow"><button class="dpick strong" data-special="toolwish">${icon('cart')}<span>Matériel à acheter<small>Une machine à acheter plus tard</small></span></button></div>
      <div class="drow"><button class="dpick strong" data-special="mat">${icon('material')}<span>Matériaux<small>Une idée, un matériau repéré</small></span></button></div>` : ''}
    ${notes.length ? `<div class="dest-sep">Notes</div>
      <div class="dnode">
        <div class="drow"><button class="dpick strong dopen">${icon('note')}<span>Ajouter à une note<small>La photo s'ajoute à la fin du texte</small></span></button>${toggle(notes.length)}</div>
        <div class="dkids" hidden>${notes.map((n) => attachRow(n, placeLabel(n))).join('')}</div>
      </div>` : ''}
    ${projects.length ? '<div class="dest-sep">Projets</div>' : '<p class="muted small">Aucun projet pour l\'instant.</p>'}
    ${projects.map((p) => node(p, p.id, 0)).join('')}
  </div>`;
  return new Promise((resolve) => {
    let done = false;
    const s = sheet({
      title: 'Ranger dans…', body,
      onOpen: (el, api) => {
        el.querySelectorAll('.dtoggle').forEach((t) => t.onclick = () => {
          const kids = t.closest('.dnode').querySelector(':scope > .dkids');
          kids.hidden = !kids.hidden; t.classList.toggle('open', !kids.hidden);
        });
        el.querySelectorAll('.dopen').forEach((b) => b.onclick = () => b.closest('.drow').querySelector('.dtoggle').click());
        el.querySelectorAll('.dpick:not(.dopen)').forEach((b) => b.onclick = async () => {
          done = true; api.close();
          if (b.dataset.attach) { await attachPhotos([moving, ...extra], store.get(b.dataset.attach)); resolve(null); }
          else if (b.dataset.inbox) { await store.move(moving.id, { parent_id: null, project_id: null }); resolve(null); }
          else if (b.dataset.special) { setTimeout(() => convertTo(moving, b.dataset.special), 230); resolve(null); }
          else resolve({ parent_id: b.dataset.p || null, project_id: b.dataset.proj || null });
        });
      },
    });
    s.onClose = () => { if (!done) resolve(null); };
  });
}

// Ajoute des photos à une finition ou à une note existante : une seule fiche au lieu de deux
export async function attachPhotos(photos, target) {
  photos = photos.filter(Boolean);
  if (!target || !photos.length) return;
  const paths = photos.map((p) => p.data.path).filter(Boolean);
  if (target.kind === 'homejob') {
    let photo = target.data.photo || null;
    const more = [...(target.data.photos || [])];
    for (const p of paths) { if (!photo) photo = p; else more.push(p); }
    await store.update(target.id, {}, { photo, photos: more });
  } else if (target.kind === 'note') {
    const add = paths.map((p) => `<div class="n-img"><img data-path="${esc(p)}" alt=""></div><div><br></div>`).join('');
    await store.update(target.id, {}, { body: (target.data.body || '') + add });
  } else return;
  for (const p of photos) await store.dropRow(p.id);
  toast(`${photos.length > 1 ? photos.length + ' photos ajoutées' : 'Photo ajoutée'} à « ${itemTitle(target)} »`);
}

// Transforme une photo ou une note en finition, outil ou matériau (la photo est reprise telle quelle)
function convertTo(it, target) {
  const isPhoto = it.kind === 'photo';
  const title = isPhoto ? (it.data.caption || '') : itemTitle(it).replace('Note sans titre', '');
  const text = isPhoto ? '' : plainText(it.data.body || '').slice(0, 500);
  const photo = isPhoto ? it.data.path : null;
  const done = (label) => async () => { await store.dropRow(it.id); toast(`${isPhoto ? 'Photo rangée' : 'Note rangée'} dans « ${label} »`); };
  if (target === 'home') jobForm(null, { prefill: { title, notes: text, photo }, onSave: done('Notre maison') });
  if (target === 'tool') toolForm(null, null, false, { prefill: { name: title, notes: text, photo }, onSave: done('Mon matériel') });
  if (target === 'toolwish') toolForm(null, null, true, { prefill: { name: title, notes: text, photo }, onSave: done('Matériel à acheter') });
  if (target === 'mat') materialForm(null, { prefill: { name: title, notes: text, photo }, onSave: done('Matériaux') });
}

export async function confirmDelete(it) {
  const ok = await confirmBox(`Mettre « ${itemTitle(it)} » à la corbeille ? Vous pourrez le restaurer depuis les réglages.`, { ok: 'Mettre à la corbeille', danger: true });
  if (ok) await store.remove(it.id);
  return ok;
}
