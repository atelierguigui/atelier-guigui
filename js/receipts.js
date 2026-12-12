// Tickets de caisse et justificatifs : photo ou PDF, date, fournisseur, montant TTC, projet.
// Totaux par projet et par période, export tableau (CSV) et tableau + fichiers (ZIP).
import { store, saveImage, imageUrl } from './store.js';
import { esc, icon, $, $$, toast, menu, confirmBox, pickFiles, fdate, sheet } from './ui.js';
import { itemTitle, placeLabel, pickDestination } from './model.js';
import { thumbFor, isPdf } from './plans.js';

export const amountOf = (r) => { const n = parseFloat(String(r.data.amount ?? '').replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
export const euro = (n) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const today = () => new Date().toISOString().slice(0, 10);
const dateOf = (r) => r.data.date || r.created_at.slice(0, 10);
const realProjects = () => store.byKind('project').filter((p) => !p.data.isTemplate).sort((a, b) => itemTitle(a).localeCompare(itemTitle(b)));
export const receipts = () => store.byKind('receipt').filter((r) => !store.get(r.project_id)?.data?.isTemplate);
export function projectReceipts(pid) { const rs = receipts().filter((r) => r.project_id === pid); return { n: rs.length, total: rs.reduce((s, r) => s + amountOf(r), 0) }; }

/* ---------- Ajout ---------- */
export async function addReceipt(target = {}) {
  const mode = await menu('Nouveau justificatif', [
    { label: 'Prendre le ticket en photo', icon: 'camera', value: 'cam' },
    { label: 'Choisir une photo ou un PDF', icon: 'image', value: 'lib' },
    { label: 'Saisir sans justificatif', icon: 'edit', value: 'none' }]);
  if (!mode) return;
  let file = null;
  if (mode !== 'none') {
    const [f] = await pickFiles({ capture: mode === 'cam', accept: mode === 'cam' ? 'image/*' : 'image/*,application/pdf' });
    if (!f) return;
    toast('Enregistrement du justificatif…');
    const { thumb } = await thumbFor(f);
    file = { path: await saveImage(f), type: f.type || 'image/jpeg', name: f.name || 'ticket', thumb };
  }
  receiptForm(null, { target, file });
}

export function receiptForm(r, { target = {}, file = null, onSave } = {}) {
  const d = r?.data || { date: today(), supplier: '', description: '', amount: '', notes: '' };
  let f = r ? d.file || null : file;
  const pid = r ? r.project_id : target.project_id || null;
  sheet({
    title: r ? 'Justificatif' : 'Nouveau justificatif',
    body: `<div class="rc-file" id="rc-file">${fileBox(f)}</div>
      <div class="form-2"><label class="field"><span>Date</span><input class="input" type="date" id="rc-date" value="${esc(d.date || today())}"></label>
        <label class="field"><span>Montant TTC (€)</span><input class="input rc-amount" id="rc-amount" inputmode="decimal" value="${esc(d.amount ?? '')}" placeholder="0,00"></label></div>
      <label class="field"><span>Fournisseur</span><input class="input" id="rc-sup" list="rc-sups" value="${esc(d.supplier || '')}" placeholder="Ex. Leroy Merlin, Würth…">
        <datalist id="rc-sups">${[...new Set(receipts().map((x) => x.data.supplier).filter(Boolean))].map((s) => `<option value="${esc(s)}">`).join('')}</datalist></label>
      <label class="field"><span>Description</span><input class="input" id="rc-desc" value="${esc(d.description || '')}" placeholder="Ex. Vis, colle, 2 panneaux CP 18 mm"></label>
      <label class="field"><span>Projet</span><select class="input" id="rc-proj"><option value="">À classer (pas encore de projet)</option>${realProjects().map((p) => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>${esc(itemTitle(p))}</option>`).join('')}</select></label>
      <label class="field"><span>Notes</span><textarea class="input" id="rc-notes" rows="2">${esc(d.notes || '')}</textarea></label>`,
    actions: `${r ? `<button class="icon-btn" id="rc-del" aria-label="Supprimer">${icon('trash')}</button><span class="grow"></span>` : ''}<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="rc-ok">${r ? 'Enregistrer' : 'Ajouter'}</button>`,
    onOpen: (el, api) => {
      const bindFile = () => el.querySelector('#rc-fbtn').onclick = async () => {
        const mode = await menu('Justificatif', [{ label: 'Prendre en photo', icon: 'camera', value: 'cam' }, { label: 'Choisir une photo ou un PDF', icon: 'image', value: 'lib' }]);
        if (!mode) return;
        const [x] = await pickFiles({ capture: mode === 'cam', accept: mode === 'cam' ? 'image/*' : 'image/*,application/pdf' }); if (!x) return;
        const { thumb } = await thumbFor(x);
        f = { path: await saveImage(x), type: x.type || 'image/jpeg', name: x.name || 'ticket', thumb };
        el.querySelector('#rc-file').innerHTML = fileBox(f); bindFile();
      };
      bindFile();
      if (!r) setTimeout(() => el.querySelector('#rc-amount').focus(), 80);
      el.querySelector('#rc-ok').onclick = async () => {
        const data = { ...d, file: f, date: el.querySelector('#rc-date').value || today(), amount: el.querySelector('#rc-amount').value.trim(),
          supplier: el.querySelector('#rc-sup').value.trim(), description: el.querySelector('#rc-desc').value.trim(), notes: el.querySelector('#rc-notes').value.trim() };
        const project_id = el.querySelector('#rc-proj').value || null;
        const keepParent = project_id && project_id === (r ? r.project_id : target.project_id) ? (r ? r.parent_id : target.parent_id) || null : null;
        data.inbox = !project_id;
        if (project_id && !keepParent) data.section = 'admin';
        if (r) { await store.setData(r.id, data); if (project_id !== r.project_id) await store.move(r.id, { project_id, parent_id: null }); }
        else await store.create('receipt', { project_id, parent_id: keepParent, data });
        api.close(); toast(r ? 'Justificatif enregistré' : project_id ? 'Justificatif ajouté au projet' : 'Justificatif ajouté (à classer)'); onSave?.();
      };
      el.querySelector('#rc-del')?.addEventListener('click', async () => { api.close(); await store.remove(r.id); toast('Justificatif mis à la corbeille', { action: 'Annuler', onAction: () => store.restore(r.id) }); });
    },
  });
}
function fileBox(f) {
  return f ? `<span class="rc-thumb" style="${f.thumb ? `background-image:url('${f.thumb}')` : ''}">${f.thumb ? '' : icon('receipt')}${isPdf(f) ? '<em class="pdf-tag">PDF</em>' : ''}</span><button type="button" class="btn small ghost" id="rc-fbtn">${icon('camera')}<span>Remplacer</span></button>`
    : `<span class="rc-thumb empty">${icon('receipt')}</span><button type="button" class="btn small" id="rc-fbtn">${icon('camera')}<span>Ajouter la photo du ticket</span></button>`;
}

/* ---------- Écran « Justificatifs » ---------- */
const PERIODS = [['mois', 'Ce mois'], ['moisprec', 'Mois dernier'], ['annee', 'Cette année'], ['tout', 'Tout']];
let period = 'tout';
function inPeriod(dt, p) {
  const now = new Date(); const y = now.getFullYear(), m = now.getMonth();
  const ym = (yy, mm) => `${yy}-${String(mm + 1).padStart(2, '0')}`;
  if (p === 'mois') return dt.startsWith(ym(y, m));
  if (p === 'moisprec') { const d = new Date(y, m - 1, 1); return dt.startsWith(ym(d.getFullYear(), d.getMonth())); }
  if (p === 'annee') return dt.startsWith(String(y));
  return true;
}
const monthLabel = (ym) => { const [y, m] = ym.split('-').map(Number); const s = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); };

export function viewReceipts(root, query = '') {
  const pf = new URLSearchParams(query).get('p') || '';
  const draw = () => {
    let list = receipts().filter((r) => inPeriod(dateOf(r), period));
    if (pf === 'aclasser') list = list.filter((r) => !r.project_id);
    else if (pf) list = list.filter((r) => r.project_id === pf);
    list.sort((a, b) => dateOf(b).localeCompare(dateOf(a)) || b.created_at.localeCompare(a.created_at));
    const total = list.reduce((s, r) => s + amountOf(r), 0);
    const todo = receipts().filter((r) => !r.project_id).length;
    const noFile = list.filter((r) => !r.data.file).length;
    const byProj = new Map();
    list.forEach((r) => { const k = r.project_id || ''; byProj.set(k, (byProj.get(k) || 0) + amountOf(r)); });
    const months = new Map();
    list.forEach((r) => { const k = dateOf(r).slice(0, 7); if (!months.has(k)) months.set(k, []); months.get(k).push(r); });
    const proj = pf && pf !== 'aclasser' ? store.get(pf) : null;
    root.innerHTML = `<div class="page">
      <div class="page-head ${proj ? 'sub' : ''}">${proj ? `<a class="icon-btn" href="#/p/${pf}" aria-label="Retour">${icon('back')}</a>` : ''}<h1 class="h1 grow">Justificatifs</h1>
        <button class="icon-btn bordered" id="rc-exp" aria-label="Exporter" title="Exporter">${icon('download')}</button><button class="btn primary" id="rc-add">${icon('plus')}<span>Ticket</span></button></div>
      <p class="muted small">Tickets de caisse, factures fournisseurs et reçus. Prenez-les en photo tout de suite, complétez et rangez-les ensuite.</p>
      <div class="rc-filters">
        <div class="chips">${PERIODS.map(([v, l]) => `<button class="chip-btn ${period === v ? 'on' : ''}" data-per="${v}">${l}</button>`).join('')}</div>
        <select class="input rc-pf" id="rc-pf"><option value="">Tous les projets</option><option value="aclasser" ${pf === 'aclasser' ? 'selected' : ''}>À classer${todo ? ` (${todo})` : ''}</option>${realProjects().map((p) => `<option value="${p.id}" ${p.id === pf ? 'selected' : ''}>${esc(itemTitle(p))}</option>`).join('')}</select>
      </div>
      <div class="rc-total"><div><small>Total TTC${pf ? (proj ? ' · ' + esc(itemTitle(proj)) : ' · à classer') : ''}</small><b>${euro(total)}</b></div><span>${list.length} justificatif${list.length > 1 ? 's' : ''}${noFile ? ` · ${noFile} sans photo` : ''}</span></div>
      ${todo && pf !== 'aclasser' ? `<button class="inbox-banner rc-todo" id="rc-todo">${icon('inbox')}<span><b>${todo} justificatif${todo > 1 ? 's' : ''} à classer</b><small>Pas encore rattaché${todo > 1 ? 's' : ''} à un projet</small></span>${icon('chevron')}</button>` : ''}
      ${!pf && byProj.size > 1 ? `<section class="block"><div class="block-head"><h2>Par projet</h2></div><dl class="rc-proj">${[...byProj].sort((a, b) => b[1] - a[1]).map(([k, v]) => `<a href="#/justificatifs?p=${k || 'aclasser'}"><dt>${k ? esc(itemTitle(store.get(k))) : 'À classer'}</dt><dd>${euro(v)}</dd></a>`).join('')}</dl></section>` : ''}
      ${list.length ? [...months].map(([m, arr]) => `<h3 class="group-title">${monthLabel(m)} <span class="grow"></span><span class="rc-mt">${euro(arr.reduce((s, r) => s + amountOf(r), 0))}</span></h3>
        <div class="rows">${arr.map(receiptRow).join('')}</div>`).join('')
        : `<button class="empty-card add-empty" id="rc-add2">${icon('receipt')}<p>Aucun justificatif sur cette période.<br>Prenez un ticket en photo.</p></button>`}
    </div>`;
    const add = () => addReceipt(proj ? { project_id: pf, parent_id: null } : {});
    $('#rc-add').onclick = add; $('#rc-add2')?.addEventListener('click', add);
    $$('[data-per]').forEach((b) => b.onclick = () => { period = b.dataset.per; draw(); });
    $('#rc-pf').onchange = (e) => { location.hash = '#/justificatifs' + (e.target.value ? '?p=' + e.target.value : ''); };
    $('#rc-todo')?.addEventListener('click', () => { location.hash = '#/justificatifs?p=aclasser'; });
    $('#rc-exp').onclick = () => exportReceipts(list, proj ? itemTitle(proj) : pf === 'aclasser' ? 'a-classer' : '');
  };
  draw();
}
export function receiptRow(r) {
  const f = r.data.file;
  return `<div class="row" data-id="${r.id}"><a class="row-main" href="#/ticket/${r.id}">
    ${f?.thumb ? `<div class="row-thumb" style="background-image:url('${f.thumb}')"></div>` : `<div class="row-ic k-receipt">${icon('receipt')}</div>`}
    <div class="row-text"><div class="row-title">${esc(itemTitle(r))}</div><div class="row-meta"><span>${fdate(dateOf(r))}${r.project_id ? ' · ' + esc(placeLabel(r)) : ' · <b class="todo-txt">À classer</b>'}${f ? '' : ' · sans photo'}</span></div></div>
    <b class="rc-amt">${euro(amountOf(r))}</b></a></div>`;
}

/* ---------- Un justificatif ---------- */
export function renderReceipt(root, id) {
  const r = store.alive(id);
  if (!r) { root.innerHTML = '<div class="page"><div class="empty-card"><p>Ce justificatif n\'existe plus.</p><a class="btn" href="#/justificatifs">Justificatifs</a></div></div>'; return; }
  const d = r.data, f = d.file;
  const up = r.project_id ? '#/justificatifs?p=' + r.project_id : '#/justificatifs';
  const row = (l, v) => v ? `<div class="fiche-row"><dt>${l}</dt><dd>${v}</dd></div>` : '';
  root.innerHTML = `<div class="page">
    <div class="page-head sub"><a class="icon-btn" href="${up}" aria-label="Retour">${icon('back')}</a>
      <div class="grow"><button class="place-btn ${r.project_id ? '' : 'todo-place'}" id="rc-place">${icon(r.project_id ? 'folder' : 'inbox', 'tiny')}<span>${r.project_id ? esc(placeLabel(r)) : 'À classer · Ranger'}</span></button>
        <h1 class="h1">${esc(itemTitle(r))}</h1></div>
      <button class="btn" id="rc-edit">${icon('edit')}<span>Modifier</span></button></div>
    <div class="rc-big">${euro(amountOf(r))}<small>TTC</small></div>
    <dl class="fiche">${row('Date', fdate(dateOf(r)))}${row('Fournisseur', esc(d.supplier || ''))}${row('Description', esc(d.description || ''))}${row('Projet', r.project_id ? esc(placeLabel(r)) : '<span class="muted">À classer</span>')}${row('Notes', esc(d.notes || '').replace(/\n/g, '<br>'))}</dl>
    ${f ? `<div class="rc-doc" id="rc-doc">${isPdf(f) && f.thumb ? `<img src="${f.thumb}" alt="">` : '<p class="muted center">Chargement…</p>'}</div>
      <div class="plbar"><span class="grow"></span><button class="btn small" id="rc-open">${icon('download')}<span>Ouvrir l'original</span></button></div>`
      : `<button class="empty-card add-empty" id="rc-addf">${icon('camera')}<p>Pas encore de photo du ticket.<br>Ajouter</p></button>`}
  </div>`;
  if (f && !isPdf(f)) imageUrl(f.path).then((u) => { const b = $('#rc-doc'); if (b) b.innerHTML = u ? `<img src="${u}" alt="Justificatif">` : '<p class="muted center">Disponible une fois connecté.</p>'; });
  $('#rc-open')?.addEventListener('click', async () => { const u = await imageUrl(f.path); if (!u) return toast('Disponible une fois connecté'); const a = document.createElement('a'); a.href = u; a.download = f.name || 'justificatif'; a.target = '_blank'; a.click(); });
  $('#rc-edit').onclick = () => receiptForm(r);
  $('#rc-addf')?.addEventListener('click', () => receiptForm(r));
  $('#rc-place').onclick = async () => { const dd = await pickDestination(r); if (dd) { await store.move(id, dd); toast('Justificatif rangé'); } };
}

/* ---------- Export ---------- */
async function exportReceipts(list, label) {
  if (!list.length) return toast('Rien à exporter sur cette sélection');
  const c = await menu('Exporter ' + list.length + ' justificatif' + (list.length > 1 ? 's' : ''), [
    { label: 'Tableau (CSV, s\'ouvre dans Excel)', icon: 'list', value: 'csv' },
    { label: 'Tableau + photos des tickets (ZIP)', icon: 'download', value: 'zip' }]);
  if (!c) return;
  const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  const base = `justificatifs${label ? '-' + slug(label) : ''}-${today()}`;
  const fileName = (r, i, f) => `${dateOf(r)}_${String(i + 1).padStart(3, '0')}_${slug(r.data.supplier || 'ticket').slice(0, 30)}.${isPdf(f) ? 'pdf' : 'jpg'}`;
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Date', 'Fournisseur', 'Description', 'Projet', 'Montant TTC', 'Notes', 'Fichier'].map(q).join(';')];
  list.forEach((r, i) => rows.push([dateOf(r).split('-').reverse().join('/'), r.data.supplier, r.data.description, r.project_id ? itemTitle(store.get(r.project_id)) : 'À classer',
    amountOf(r).toFixed(2).replace('.', ','), r.data.notes, r.data.file ? fileName(r, i, r.data.file) : ''].map(q).join(';')));
  rows.push(['', '', '', 'Total', list.reduce((s, r) => s + amountOf(r), 0).toFixed(2).replace('.', ','), '', ''].map(q).join(';'));
  const csv = new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  if (c === 'csv') return download(csv, base + '.csv');
  toast('Préparation du ZIP…');
  const { JSZip } = await import('./vendor/jszip.js');
  const zip = new JSZip(); zip.file(base + '.csv', csv);
  let missing = 0;
  for (const [i, r] of list.entries()) {
    const f = r.data.file; if (!f) continue;
    const u = await imageUrl(f.path); if (!u) { missing++; continue; }
    zip.file('tickets/' + fileName(r, i, f), await (await fetch(u)).blob());
  }
  download(await zip.generateAsync({ type: 'blob' }), base + '.zip');
  if (missing) toast(`${missing} photo(s) non disponible(s) hors connexion`);
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
