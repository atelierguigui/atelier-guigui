// Temps de travail : chrono (démarrer / arrêter) ou saisie manuelle, par projet et par catégorie.
// Estimé vs réel, tarif horaire facultatif et coût de main-d'œuvre.
import { store } from './store.js';
import { esc, icon, $, $$, toast, sheet, fdate, promptBox, confirmBox } from './ui.js';
import { itemTitle } from './model.js';

export const TIME_CATS = ['Conception', 'Relevé de cotes', 'Achats', 'Fabrication', 'Finitions', 'Déplacement', 'Livraison', 'Pose'];
const extraCats = () => { try { return JSON.parse(localStorage.getItem('timeCats') || '[]'); } catch { return []; } };
export const timeCats = () => [...new Set([...TIME_CATS, ...extraCats(), ...logs().map((l) => l.data.category).filter(Boolean)])];
const realProjects = () => store.byKind('project').filter((p) => !p.data.isTemplate && p.data.status !== 'archive').sort((a, b) => itemTitle(a).localeCompare(itemTitle(b)));
export const logs = () => store.byKind('timelog').filter((l) => !store.get(l.project_id)?.data?.isTemplate);
export const running = () => logs().find((l) => l.data.running);
const today = () => new Date().toISOString().slice(0, 10);
export const minsOf = (l) => l.data.running ? Math.max(0, Math.round((Date.now() - new Date(l.data.start)) / 60000)) : +l.data.minutes || 0;
export const hm = (m) => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return h ? `${h} h${r ? ' ' + String(r).padStart(2, '0') : ''}` : `${r} min`; };
const clock = (ms) => { const s = Math.floor(ms / 1000); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((x) => String(x).padStart(2, '0')).join(':'); };
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : 0; };
const euro = (n) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

export function projectTime(pid) {
  const p = store.get(pid); const ls = logs().filter((l) => l.project_id === pid);
  const mins = ls.reduce((s, l) => s + minsOf(l), 0);
  const est = num(p?.data.estHours) * 60, rate = num(p?.data.rate);
  return { mins, est, rate, cost: rate ? (mins / 60) * rate : 0, n: ls.length };
}

/* ---------- Chrono ---------- */
export async function startTimer({ project_id = null } = {}) {
  const r = running();
  if (r) { toast('Un chrono tourne déjà'); return; }
  const v = await pickCat('Démarrer le chrono', project_id);
  if (!v) return;
  if ('Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch {} }
  await store.create('timelog', { project_id: v.project_id, data: { running: true, start: new Date().toISOString(), date: today(), category: v.category, note: '' } });
  toast('Chrono démarré');
  timerNotif(true);
}

/* ---------- Notification épinglée du chrono (avec bouton « Arrêter ») ---------- */
let notifFor = null;
export async function timerNotif(force = false) {
  try {
    if (!('serviceWorker' in navigator) || !('Notification' in window) || Notification.permission !== 'granted') return;
    const r = running();
    if (!force && (r?.id || null) === notifFor) return;
    notifFor = r?.id || null;
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return;
    const old = await reg.getNotifications({ tag: 'chrono' });
    if (!r) { old.forEach((n) => { if (!n.data?.done) n.close(); }); return; }
    if (!force && old.some((n) => n.data?.id === r.id)) return;
    const start = new Date(r.data.start);
    const proj = r.project_id ? itemTitle(store.get(r.project_id)) : '';
    await reg.showNotification(`Chrono en cours · ${r.data.category || 'Temps'}`, {
      body: `${proj ? proj + ' · ' : ''}démarré à ${start.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`,
      tag: 'chrono', renotify: false, silent: true, requireInteraction: true,
      timestamp: start.getTime(), icon: 'icons/icon-192.png',
      actions: [{ action: 'stop', title: 'Arrêter le chrono' }],
      data: { id: r.id },
    });
  } catch {}
}
export function watchTimerNotif() {
  if (!('serviceWorker' in navigator)) return;
  // le chrono a été arrêté depuis la notification : on reprend la version enregistrée
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'item') store.reloadFromDisk(e.data.id);
    if (e.data?.type === 'go') location.hash = e.data.hash;
  });
  store.subscribe(() => timerNotif());
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    const r = running(); if (r) await store.reloadFromDisk(r.id);
    timerNotif(true);
  });
  timerNotif(true);
}
export async function stopTimer() {
  const r = running(); if (!r) return;
  const minutes = Math.max(1, minsOf(r));
  await store.update(r.id, {}, { running: false, minutes, end: new Date().toISOString() });
  timerNotif(true);
  toast(`${hm(minutes)} enregistrées`, { action: 'Ajouter une note', onAction: async () => { const n = await promptBox('Note sur ce temps', { placeholder: 'Ex. Montage des caissons' }); if (n) store.update(r.id, {}, { note: n }); } });
}
function catSelect(cur) {
  return `<select class="input" id="tl-cat">${timeCats().map((c) => `<option ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('')}<option value="__new">+ Nouvelle catégorie…</option></select>`;
}
function projSelect(pid) {
  return `<select class="input" id="tl-proj"><option value="">Sans projet</option>${realProjects().map((p) => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>${esc(itemTitle(p))}</option>`).join('')}</select>`;
}
function bindCat(el, fallback) {
  const sel = el.querySelector('#tl-cat');
  sel.onchange = async () => {
    if (sel.value !== '__new') return;
    const c = await promptBox('Nouvelle catégorie', { placeholder: 'Ex. Atelier, Devis' });
    if (c) { try { localStorage.setItem('timeCats', JSON.stringify([...new Set([...extraCats(), c])])); } catch {} sel.insertAdjacentHTML('afterbegin', `<option>${esc(c)}</option>`); sel.value = c; }
    else sel.value = fallback;
  };
}
function pickCat(title, pid) {
  return new Promise((resolve) => {
    let done = false;
    const last = (() => { try { return localStorage.getItem('lastTimeCat'); } catch { return null; } })() || 'Fabrication';
    const s = sheet({
      title,
      body: `<label class="field"><span>Projet</span>${projSelect(pid)}</label><label class="field"><span>Catégorie</span>${catSelect(last)}</label>`,
      actions: `<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="tl-go">${icon('play')}<span>Démarrer</span></button>`,
      onOpen: (el, api) => {
        bindCat(el, last);
        el.querySelector('#tl-go').onclick = () => {
          const category = el.querySelector('#tl-cat').value; try { localStorage.setItem('lastTimeCat', category); } catch {}
          done = true; resolve({ project_id: el.querySelector('#tl-proj').value || null, category }); api.close();
        };
      },
    });
    s.onClose = () => { if (!done) resolve(null); };
  });
}
// Bandeau du chrono en cours (accueil, projet, écran Temps)
export function timerBanner(pid) {
  const r = running();
  if (!r || (pid && r.project_id !== pid)) return '';
  return `<div class="timer-on"><span class="tdot"></span><span class="grow"><b data-clock="${esc(r.data.start)}">${clock(Date.now() - new Date(r.data.start))}</b><small>${esc(r.data.category || '')}${r.project_id ? ' · ' + esc(itemTitle(store.get(r.project_id))) : ''}</small></span><button class="btn" data-tstop>${icon('stop')}<span>Arrêter</span></button></div>`;
}
let tickIv = null;
export function bindTimer(root, after) {
  clearInterval(tickIv);
  $$('[data-tstop]', root).forEach((b) => b.onclick = async () => { await stopTimer(); after?.(); });
  const tick = () => $$('[data-clock]', root).forEach((e) => { e.textContent = clock(Date.now() - new Date(e.dataset.clock)); });
  const iv = tickIv = setInterval(() => { if (!root.isConnected || !root.querySelector('[data-clock]')) return; tick(); }, 1000);
  return () => clearInterval(iv);
}

/* ---------- Saisie manuelle / modification ---------- */
export function timeForm(l, { project_id = null, onSave } = {}) {
  const d = l?.data || { date: today(), minutes: '', category: (() => { try { return localStorage.getItem('lastTimeCat'); } catch { return null; } })() || 'Fabrication', note: '' };
  const pid = l ? l.project_id : project_id;
  const m = +d.minutes || 0;
  sheet({
    title: l ? 'Temps de travail' : 'Ajouter du temps',
    body: `<div class="form-2"><label class="field"><span>Date</span><input class="input" type="date" id="tl-date" value="${esc(d.date || today())}"></label>
        <div class="field"><span>Durée</span><div class="tl-dur"><input class="input" id="tl-h" inputmode="numeric" value="${l ? Math.floor(m / 60) : ''}" placeholder="0"><b>h</b><input class="input" id="tl-m" inputmode="numeric" value="${l ? m % 60 : ''}" placeholder="00"><b>min</b></div></div></div>
      <div class="chips tl-quick">${[30, 60, 120, 240, 480].map((x) => `<button type="button" class="chip-btn" data-q="${x}">${hm(x)}</button>`).join('')}</div>
      <label class="field"><span>Projet</span>${projSelect(pid)}</label>
      <label class="field"><span>Catégorie</span>${catSelect(d.category)}</label>
      <label class="field"><span>Note</span><input class="input" id="tl-note" value="${esc(d.note || '')}" placeholder="Ex. Montage des caissons"></label>`,
    actions: `${l ? `<button class="icon-btn" id="tl-del" aria-label="Supprimer">${icon('trash')}</button><span class="grow"></span>` : ''}<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="tl-ok">${l ? 'Enregistrer' : 'Ajouter'}</button>`,
    onOpen: (el, api) => {
      bindCat(el, d.category);
      el.querySelectorAll('[data-q]').forEach((b) => b.onclick = () => { const q = +b.dataset.q; el.querySelector('#tl-h').value = Math.floor(q / 60); el.querySelector('#tl-m').value = q % 60; });
      el.querySelector('#tl-ok').onclick = async () => {
        const minutes = Math.round(num(el.querySelector('#tl-h').value) * 60 + num(el.querySelector('#tl-m').value));
        if (!minutes) return el.querySelector('#tl-h').focus();
        const data = { ...d, running: false, date: el.querySelector('#tl-date').value || today(), minutes, category: el.querySelector('#tl-cat').value, note: el.querySelector('#tl-note').value.trim() };
        const project_id = el.querySelector('#tl-proj').value || null;
        if (l) { await store.setData(l.id, data); if (project_id !== l.project_id) await store.update(l.id, { project_id, parent_id: null }); }
        else await store.create('timelog', { project_id, data });
        api.close(); toast(l ? 'Temps enregistré' : `${hm(minutes)} ajoutées`); onSave?.();
      };
      el.querySelector('#tl-del')?.addEventListener('click', async () => { api.close(); await store.remove(l.id); toast('Temps supprimé', { action: 'Annuler', onAction: () => store.restore(l.id) }); onSave?.(); });
    },
  });
}
function estimateForm(p, onSave) {
  sheet({
    title: 'Estimation et tarif',
    body: `<p class="muted small">Facultatif. Sert à comparer le temps prévu au temps réel et à calculer le coût de main-d'œuvre.</p>
      <div class="form-2"><label class="field"><span>Temps estimé (heures)</span><input class="input" id="es-h" inputmode="decimal" value="${esc(p.data.estHours || '')}" placeholder="Ex. 40"></label>
      <label class="field"><span>Tarif horaire (€)</span><input class="input" id="es-r" inputmode="decimal" value="${esc(p.data.rate || '')}" placeholder="Ex. 45"></label></div>`,
    actions: '<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="es-ok">Enregistrer</button>',
    onOpen: (el, api) => { el.querySelector('#es-ok').onclick = async () => { await store.update(p.id, {}, { estHours: el.querySelector('#es-h').value.trim(), rate: el.querySelector('#es-r').value.trim() }); api.close(); onSave?.(); }; },
  });
}

/* ---------- Écran « Temps » ---------- */
const PERIODS = [['semaine', 'Cette semaine'], ['mois', 'Ce mois'], ['tout', 'Tout']];
let period = 'tout';
function inPeriod(dt) {
  if (period === 'tout') return true;
  const now = new Date();
  if (period === 'mois') return dt.startsWith(now.toISOString().slice(0, 7));
  const mon = new Date(now); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  return new Date(dt + 'T12:00') >= mon;
}
export function viewTime(root, query = '') {
  const pf = new URLSearchParams(query).get('p') || '';
  let stop = null;
  const draw = () => {
    stop?.();
    let list = logs().filter((l) => !l.data.running && inPeriod(l.data.date || l.created_at.slice(0, 10)));
    if (pf === 'aucun') list = list.filter((l) => !l.project_id); else if (pf) list = list.filter((l) => l.project_id === pf);
    list.sort((a, b) => (b.data.date || '').localeCompare(a.data.date || '') || b.created_at.localeCompare(a.created_at));
    const total = list.reduce((s, l) => s + minsOf(l), 0);
    const proj = pf && pf !== 'aucun' ? store.get(pf) : null;
    const pt = proj ? projectTime(pf) : null;
    const byCat = new Map(); list.forEach((l) => byCat.set(l.data.category || 'Autre', (byCat.get(l.data.category || 'Autre') || 0) + minsOf(l)));
    const byProj = new Map(); list.forEach((l) => byProj.set(l.project_id || '', (byProj.get(l.project_id || '') || 0) + minsOf(l)));
    const days = new Map(); list.forEach((l) => { const k = l.data.date || l.created_at.slice(0, 10); if (!days.has(k)) days.set(k, []); days.get(k).push(l); });
    const r = running();
    root.innerHTML = `<div class="page narrow">
      <div class="page-head ${proj ? 'sub' : ''}">${proj ? `<a class="icon-btn" href="#/p/${pf}" aria-label="Retour">${icon('back')}</a>` : ''}<h1 class="h1 grow">Temps</h1>
        <button class="icon-btn bordered" id="tl-exp" aria-label="Exporter">${icon('download')}</button><button class="btn" id="tl-add">${icon('plus')}<span>Saisir</span></button></div>
      ${r ? timerBanner() : `<button class="timer-start" id="tl-start">${icon('play')}<span><b>Démarrer le chrono</b><small>${proj ? esc(itemTitle(proj)) : 'Choisir le projet et la catégorie'}</small></span></button>`}
      <div class="rc-filters">
        <div class="chips">${PERIODS.map(([v, l]) => `<button class="chip-btn ${period === v ? 'on' : ''}" data-per="${v}">${l}</button>`).join('')}</div>
        <select class="input rc-pf" id="tl-pf"><option value="">Tous les projets</option><option value="aucun" ${pf === 'aucun' ? 'selected' : ''}>Sans projet</option>${realProjects().map((p) => `<option value="${p.id}" ${p.id === pf ? 'selected' : ''}>${esc(itemTitle(p))}</option>`).join('')}</select>
      </div>
      <div class="rc-total"><div><small>Temps ${period === 'tout' ? 'total' : PERIODS.find((x) => x[0] === period)[1].toLowerCase()}${proj ? ' · ' + esc(itemTitle(proj)) : ''}</small><b>${hm(total)}</b></div><span>${list.length} saisie${list.length > 1 ? 's' : ''}</span></div>
      ${pt ? `<section class="block tl-est"><div class="block-head"><h2>Estimé / réel</h2><button class="btn small ghost" id="tl-estb">${icon('edit')}<span>${pt.est || pt.rate ? 'Modifier' : 'Estimer'}</span></button></div>
        ${pt.est ? `<div class="tl-vs"><span>Réel <b>${hm(pt.mins)}</b></span><span>Estimé <b>${hm(pt.est)}</b></span></div>
          <div class="tl-gauge ${pt.mins > pt.est ? 'over' : ''}"><i style="width:${Math.min(100, Math.round((pt.mins / pt.est) * 100))}%"></i></div>
          <p class="small ${pt.mins > pt.est ? 'late' : 'muted'}">${pt.mins > pt.est ? `Dépassement de ${hm(pt.mins - pt.est)}` : `Reste ${hm(pt.est - pt.mins)} sur l'estimation`}</p>`
          : '<p class="muted small">Indiquez un temps estimé pour suivre le dépassement.</p>'}
        ${pt.rate ? `<p class="tl-cost">Main-d'œuvre : <b>${euro(pt.cost)}</b> <span class="muted small">(${hm(pt.mins)} × ${euro(pt.rate)}/h${pt.est ? ` · prévu ${euro((pt.est / 60) * pt.rate)}` : ''})</span></p>` : ''}</section>` : ''}
      ${byCat.size ? `<section class="block"><div class="block-head"><h2>Par catégorie</h2></div><dl class="rc-proj tl-cats">${[...byCat].sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd><span class="tl-mini"><i style="width:${Math.round((v / total) * 100)}%"></i></span>${hm(v)}</dd></div>`).join('')}</dl></section>` : ''}
      ${!pf && byProj.size > 1 ? `<section class="block"><div class="block-head"><h2>Par projet</h2></div><dl class="rc-proj">${[...byProj].sort((a, b) => b[1] - a[1]).map(([k, v]) => `<a href="#/temps?p=${k || 'aucun'}"><dt>${k ? esc(itemTitle(store.get(k))) : 'Sans projet'}</dt><dd>${hm(v)}</dd></a>`).join('')}</dl></section>` : ''}
      ${list.length ? [...days].map(([k, arr]) => `<h3 class="group-title">${esc(new Date(k + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))}<span class="grow"></span><span class="rc-mt">${hm(arr.reduce((s, l) => s + minsOf(l), 0))}</span></h3>
        <div class="rows">${arr.map((l) => `<div class="row"><button class="row-main tl-row" data-tl="${l.id}"><div class="row-ic k-timelog">${icon('clock')}</div>
          <div class="row-text"><div class="row-title">${esc(l.data.category || 'Temps')}${l.data.note ? ' · ' + esc(l.data.note) : ''}</div><div class="row-meta"><span>${l.project_id ? esc(itemTitle(store.get(l.project_id))) : 'Sans projet'}</span></div></div>
          <b class="rc-amt">${hm(minsOf(l))}</b></button></div>`).join('')}</div>`).join('')
        : '<div class="empty-card"><p>Aucun temps saisi sur cette période.</p></div>'}
    </div>`;
    $('#tl-start')?.addEventListener('click', async () => { await startTimer({ project_id: proj ? pf : null }); draw(); });
    $('#tl-add').onclick = () => timeForm(null, { project_id: proj ? pf : null, onSave: draw });
    $('#tl-estb')?.addEventListener('click', () => estimateForm(proj, draw));
    $$('[data-per]').forEach((b) => b.onclick = () => { period = b.dataset.per; draw(); });
    $('#tl-pf').onchange = (e) => { location.hash = '#/temps' + (e.target.value ? '?p=' + e.target.value : ''); };
    $$('[data-tl]').forEach((b) => b.onclick = () => timeForm(store.get(b.dataset.tl), { onSave: draw }));
    $('#tl-exp').onclick = () => exportTime(list, proj);
    stop = bindTimer(root, draw);
  };
  draw();
  return () => stop?.();
}
function exportTime(list, proj) {
  if (!list.length) return toast('Rien à exporter');
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Date', 'Projet', 'Catégorie', 'Note', 'Durée (h)', 'Durée'].map(q).join(';')];
  list.forEach((l) => rows.push([(l.data.date || '').split('-').reverse().join('/'), l.project_id ? itemTitle(store.get(l.project_id)) : '', l.data.category, l.data.note, (minsOf(l) / 60).toFixed(2).replace('.', ','), hm(minsOf(l))].map(q).join(';')));
  const tot = list.reduce((s, l) => s + minsOf(l), 0);
  rows.push(['', '', '', 'Total', (tot / 60).toFixed(2).replace('.', ','), hm(tot)].map(q).join(';'));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = `temps${proj ? '-' + itemTitle(proj).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').toLowerCase() : ''}-${today()}.csv`; a.click();
}
