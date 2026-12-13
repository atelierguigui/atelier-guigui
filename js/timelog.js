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

/* ---------- Étapes (découpe, rabotage…) ---------- */
// nom affiché d'un temps : l'étape si elle est nommée, sinon la catégorie
export const stepOf = (l) => (l.data.step || '').trim() || l.data.category || 'Sans nom';
const keyOf = (n) => String(n || '').trim().toLowerCase();
// étapes déjà utilisées (celles du projet d'abord), pour les proposer en un toucher
export function knownSteps(pid) {
  const seen = new Map();
  const add = (n) => { const k = keyOf(n); if (k && !seen.has(k)) seen.set(k, n.trim()); };
  const p = pid ? store.get(pid) : null;
  (p?.data.estSteps || []).forEach((x) => add(x.name));
  logs().filter((l) => pid && l.project_id === pid).forEach((l) => add(l.data.step));
  logs().sort((a, b) => b.created_at.localeCompare(a.created_at)).forEach((l) => add(l.data.step));
  store.byKind('project').forEach((pp) => (pp.data.estSteps || []).forEach((x) => add(x.name)));
  return [...seen.values()].slice(0, 16);
}
const stepChips = (pid, cur = '') => { const ks = knownSteps(pid); return ks.length ? `<div class="chips tl-steps">${ks.map((n) => `<button type="button" class="chip-btn ${keyOf(n) === keyOf(cur) ? 'on' : ''}" data-stp="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''; };
function bindStepChips(el) {
  el.querySelectorAll('[data-stp]').forEach((b) => b.onclick = () => {
    const inp = el.querySelector('#tl-step'); inp.value = b.dataset.stp;
    el.querySelectorAll('[data-stp]').forEach((x) => x.classList.toggle('on', x === b));
  });
}
// demander / changer le nom d'étape d'un temps
export function nameStep(l, after) {
  sheet({
    title: 'Nom de l\'étape',
    body: `<input class="input" id="tl-step" value="${esc(l.data.step || '')}" placeholder="Ex. Découpe, Rabotage, Ponçage" autocomplete="off" enterkeyhint="done">${stepChips(l.project_id, l.data.step)}
      <label class="field" style="margin-top:12px"><span>Note (facultatif)</span><input class="input" id="tl-note" value="${esc(l.data.note || '')}" placeholder="Ex. Montage des caissons"></label>`,
    actions: '<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="tl-sok">Enregistrer</button>',
    onOpen: (el, api) => {
      bindStepChips(el);
      const inp = el.querySelector('#tl-step'); setTimeout(() => inp.focus(), 60);
      const go = async () => { await store.update(l.id, {}, { step: inp.value.trim(), note: el.querySelector('#tl-note').value.trim() }); api.close(); toast('Étape enregistrée'); timerNotif(true); after?.(); };
      el.querySelector('#tl-sok').onclick = go;
      inp.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    },
  });
}
// estimé et réel par étape pour un projet
export function stepCompare(pid) {
  const p = store.get(pid);
  const rows = new Map();
  const row = (n) => { const k = keyOf(n); if (!rows.has(k)) rows.set(k, { name: n.trim(), est: 0, real: 0, hasEst: false }); return rows.get(k); };
  (p?.data.estSteps || []).forEach((x) => { if (!x.name?.trim()) return; const r = row(x.name); r.est += num(x.hours) * 60; r.hasEst = true; });
  logs().filter((l) => l.project_id === pid).forEach((l) => { row(stepOf(l)).real += minsOf(l); });
  return [...rows.values()];
}

export function projectTime(pid) {
  const p = store.get(pid); const ls = logs().filter((l) => l.project_id === pid);
  const mins = ls.reduce((s, l) => s + minsOf(l), 0);
  const stepEst = (p?.data.estSteps || []).reduce((n, x) => n + num(x.hours) * 60, 0);
  const est = num(p?.data.estHours) * 60 || stepEst, rate = num(p?.data.rate);
  return { mins, est, rate, cost: rate ? (mins / 60) * rate : 0, n: ls.length };
}

/* ---------- Chrono ---------- */
export async function startTimer({ project_id = null } = {}) {
  const r = running();
  if (r) { toast('Un chrono tourne déjà'); return; }
  const v = await pickCat('Démarrer le chrono', project_id);
  if (!v) return;
  if ('Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch {} }
  await store.create('timelog', { project_id: v.project_id, data: { running: true, start: new Date().toISOString(), date: today(), category: v.category, step: v.step || '', note: '' } });
  toast('Chrono démarré');
  timerNotif(true);
}

/* ---------- Notification épinglée du chrono (avec bouton « Arrêter ») ---------- */
let notifFor = null;
export async function timerNotif(force = false) {
  try {
    if (!('serviceWorker' in navigator) || !('Notification' in window) || Notification.permission !== 'granted') return;
    const r = running();
    const sig = r ? r.id + '|' + stepOf(r) : null;
    if (!force && sig === notifFor) return;
    notifFor = sig;
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return;
    const old = await reg.getNotifications({ tag: 'chrono' });
    if (!r) { old.forEach((n) => { if (!n.data?.done) n.close(); }); return; }
    if (!force && old.some((n) => n.data?.sig === sig)) return;
    const start = new Date(r.data.start);
    const proj = r.project_id ? itemTitle(store.get(r.project_id)) : '';
    await reg.showNotification(`Chrono en cours · ${stepOf(r)}`, {
      body: `${proj ? proj + ' · ' : ''}démarré à ${start.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`,
      tag: 'chrono', renotify: false, silent: true, requireInteraction: true,
      timestamp: start.getTime(), icon: 'icons/icon-192.png',
      actions: [{ action: 'stop', title: 'Arrêter le chrono' }],
      data: { id: r.id, sig },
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
  toast(`${hm(minutes)} enregistrées${r.data.step ? ' · ' + r.data.step : ''}`, { action: r.data.step ? 'Renommer' : 'Nommer l\'étape', ms: 7000, onAction: () => nameStep(store.get(r.id)) });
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
      body: `<label class="field"><span>Projet</span>${projSelect(pid)}</label>
        <div class="field"><span>Étape (facultatif, modifiable après)</span><input class="input" id="tl-step" placeholder="Ex. Découpe, Rabotage, Ponçage" autocomplete="off"><div id="tl-stc">${stepChips(pid)}</div></div>
        <label class="field"><span>Catégorie</span>${catSelect(last)}</label>`,
      actions: `<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="tl-go">${icon('play')}<span>Démarrer</span></button>`,
      onOpen: (el, api) => {
        bindCat(el, last);
        bindStepChips(el);
        el.querySelector('#tl-proj').onchange = (e) => { el.querySelector('#tl-stc').innerHTML = stepChips(e.target.value || null, el.querySelector('#tl-step').value); bindStepChips(el); };
        el.querySelector('#tl-go').onclick = () => {
          const category = el.querySelector('#tl-cat').value; try { localStorage.setItem('lastTimeCat', category); } catch {}
          done = true; resolve({ project_id: el.querySelector('#tl-proj').value || null, category, step: el.querySelector('#tl-step').value.trim() }); api.close();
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
  return `<div class="timer-on"><span class="tdot"></span><span class="grow"><b data-clock="${esc(r.data.start)}">${clock(Date.now() - new Date(r.data.start))}</b><button class="tl-name" data-tname="${r.id}">${r.data.step ? esc(r.data.step) : '<u>Nommer l\'étape</u>'} ${icon('edit', 'tiny')}</button><small>${esc(r.data.category || '')}${r.project_id ? ' · ' + esc(itemTitle(store.get(r.project_id))) : ''}</small></span><button class="btn" data-tstop>${icon('stop')}<span>Arrêter</span></button></div>`;
}
let tickIv = null;
export function bindTimer(root, after) {
  clearInterval(tickIv);
  $$('[data-tstop]', root).forEach((b) => b.onclick = async () => { await stopTimer(); after?.(); });
  $$('[data-tname]', root).forEach((b) => b.onclick = () => nameStep(store.get(b.dataset.tname), after));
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
      <div class="field"><span>Étape</span><input class="input" id="tl-step" value="${esc(d.step || '')}" placeholder="Ex. Découpe, Rabotage, Ponçage" autocomplete="off">${stepChips(pid, d.step)}</div>
      <label class="field"><span>Catégorie</span>${catSelect(d.category)}</label>
      <label class="field"><span>Note</span><input class="input" id="tl-note" value="${esc(d.note || '')}" placeholder="Ex. Montage des caissons"></label>`,
    actions: `${l ? `<button class="icon-btn" id="tl-del" aria-label="Supprimer">${icon('trash')}</button><span class="grow"></span>` : ''}<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="tl-ok">${l ? 'Enregistrer' : 'Ajouter'}</button>`,
    onOpen: (el, api) => {
      bindCat(el, d.category);
      bindStepChips(el);
      el.querySelectorAll('[data-q]').forEach((b) => b.onclick = () => { const q = +b.dataset.q; el.querySelector('#tl-h').value = Math.floor(q / 60); el.querySelector('#tl-m').value = q % 60; });
      el.querySelector('#tl-ok').onclick = async () => {
        const minutes = Math.round(num(el.querySelector('#tl-h').value) * 60 + num(el.querySelector('#tl-m').value));
        if (!minutes) return el.querySelector('#tl-h').focus();
        const data = { ...d, running: false, date: el.querySelector('#tl-date').value || today(), minutes, category: el.querySelector('#tl-cat').value, step: el.querySelector('#tl-step').value.trim(), note: el.querySelector('#tl-note').value.trim() };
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
  let steps = (p.data.estSteps || []).map((x) => ({ ...x }));
  sheet({
    title: 'Estimation et tarif',
    body: `<p class="muted small">Facultatif. Estimez le temps de chaque étape : vous verrez ensuite, étape par étape, si vous avez prévu trop ou pas assez.</p>
      <div class="field"><span>Temps estimé par étape</span>
        <div id="es-list"></div>
        <div class="jf-add es-add"><input class="input" id="es-n" placeholder="Étape (ex. Découpe)" autocomplete="off"><input class="input qty" id="es-v" inputmode="decimal" placeholder="h"><button type="button" class="btn small" id="es-plus">${icon('plus')}</button></div>
        ${stepChips(p.id).replace('tl-steps', 'tl-steps es-sugg')}
      </div>
      <div class="form-2"><label class="field"><span>Temps estimé total (h)</span><input class="input" id="es-h" inputmode="decimal" value="${esc(p.data.estHours || '')}" placeholder="Somme des étapes"></label>
      <label class="field"><span>Tarif horaire (€)</span><input class="input" id="es-r" inputmode="decimal" value="${esc(p.data.rate || '')}" placeholder="Ex. 45"></label></div>`,
    actions: '<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="es-ok">Enregistrer</button>',
    onOpen: (el, api) => {
      const draw = () => {
        const box = el.querySelector('#es-list');
        box.innerHTML = steps.map((x, i) => `<div class="jf-step es-row"><input class="input" data-en="${i}" value="${esc(x.name)}"><input class="input qty" data-eh="${i}" inputmode="decimal" value="${esc(x.hours)}"><b>h</b><button type="button" class="icon-btn dim" data-ex="${i}" aria-label="Retirer">${icon('close')}</button></div>`).join('');
        box.querySelectorAll('[data-en]').forEach((inp) => inp.oninput = () => { steps[+inp.dataset.en].name = inp.value; });
        box.querySelectorAll('[data-eh]').forEach((inp) => inp.oninput = () => { steps[+inp.dataset.eh].hours = inp.value; total(); });
        box.querySelectorAll('[data-ex]').forEach((b) => b.onclick = () => { steps.splice(+b.dataset.ex, 1); draw(); total(); });
      };
      const total = () => { const t = steps.reduce((n, x) => n + num(x.hours), 0); el.querySelector('#es-h').placeholder = t ? `Somme des étapes : ${String(+t.toFixed(2)).replace('.', ',')} h` : 'Ex. 40'; };
      const add = () => {
        const n = el.querySelector('#es-n'), v = el.querySelector('#es-v');
        if (!n.value.trim()) return n.focus();
        steps.push({ name: n.value.trim(), hours: v.value.trim() }); n.value = ''; v.value = ''; draw(); total(); n.focus();
      };
      el.querySelector('#es-plus').onclick = add;
      el.querySelector('#es-v').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
      el.querySelector('#es-n').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); el.querySelector('#es-v').focus(); } };
      el.querySelectorAll('[data-stp]').forEach((b) => b.onclick = () => { el.querySelector('#es-n').value = b.dataset.stp; el.querySelector('#es-v').focus(); });
      draw(); total();
      el.querySelector('#es-ok').onclick = async () => {
        const pend = el.querySelector('#es-n').value.trim(); if (pend) steps.push({ name: pend, hours: el.querySelector('#es-v').value.trim() });
        const estSteps = steps.filter((x) => x.name.trim()).map((x) => ({ name: x.name.trim(), hours: x.hours }));
        await store.update(p.id, {}, { estHours: el.querySelector('#es-h').value.trim(), rate: el.querySelector('#es-r').value.trim(), estSteps });
        api.close(); onSave?.();
      };
    },
  });
}

/* ---------- Tableaux récap ---------- */
const ecart = (est, real) => {
  if (!est) return '<span class="muted">—</span>';
  const d = real - est, pc = Math.round((d / est) * 100);
  if (Math.abs(pc) < 10) return `<span class="ok">≈ juste</span>`;
  return `<span class="${d > 0 ? 'late' : 'ok'}">${d > 0 ? '+' : '−'}${hm(Math.abs(d))}</span>`;
};
// projet : chaque étape, estimé / réel / écart
function projectStepTable(pid) {
  const rows = stepCompare(pid).sort((a, b) => b.real - a.real || b.est - a.est);
  if (!rows.length) return '';
  const tE = rows.reduce((n, r) => n + r.est, 0), tR = rows.reduce((n, r) => n + r.real, 0);
  return `<section class="block"><div class="block-head"><h2>Étapes · estimé / réel</h2></div>
    <table class="tl-table"><thead><tr><th>Étape</th><th>Estimé</th><th>Réel</th><th>Écart</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.hasEst ? hm(r.est) : '<span class="muted">—</span>'}</td><td><b>${hm(r.real)}</b></td><td>${r.hasEst ? ecart(r.est, r.real) : '<span class="muted small">non estimé</span>'}</td></tr>`).join('')}
    </tbody>${rows.length > 1 ? `<tfoot><tr><td>Total</td><td>${tE ? hm(tE) : '—'}</td><td><b>${hm(tR)}</b></td><td>${tE ? ecart(tE, tR) : ''}</td></tr></tfoot>` : ''}</table>
    ${rows.some((r) => r.hasEst) ? '' : '<p class="muted small">Touchez « Estimer » pour prévoir le temps de chaque étape.</p>'}</section>`;
}
// tous les temps : par étape (total, nombre de fois, moyenne)
function stepRecap(list) {
  const m = new Map();
  list.forEach((l) => { const k = keyOf(stepOf(l)); if (!m.has(k)) m.set(k, { name: stepOf(l), mins: 0, n: 0, projs: new Set() }); const r = m.get(k); r.mins += minsOf(l); r.n++; if (l.project_id) r.projs.add(l.project_id); });
  const rows = [...m.values()].sort((a, b) => b.mins - a.mins);
  if (!rows.length) return '';
  const tot = rows.reduce((n, r) => n + r.mins, 0);
  return `<section class="block"><div class="block-head"><h2>Récap par étape</h2></div>
    <table class="tl-table"><thead><tr><th>Étape</th><th>Temps</th><th>Part</th><th>Projets</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(r.name)}</td><td><b>${hm(r.mins)}</b></td><td><span class="tl-mini"><i style="width:${Math.round((r.mins / tot) * 100)}%"></i></span> ${Math.round((r.mins / tot) * 100)} %</td><td>${r.projs.size || '—'}</td></tr>`).join('')}
    </tbody></table></section>`;
}
// bilan de mes estimations : sur tous les projets, chaque étape estimée puis réalisée
function estimateReview() {
  const m = new Map();
  store.byKind('project').filter((p) => !p.data.isTemplate).forEach((p) => {
    stepCompare(p.id).filter((r) => r.hasEst && r.est && r.real).forEach((r) => {
      const k = keyOf(r.name); if (!m.has(k)) m.set(k, { name: r.name, est: 0, real: 0, n: 0 });
      const x = m.get(k); x.est += r.est; x.real += r.real; x.n++;
    });
  });
  const rows = [...m.values()].sort((a, b) => Math.abs(b.real / b.est - 1) - Math.abs(a.real / a.est - 1));
  if (!rows.length) return '';
  const advice = (x) => {
    const pc = Math.round((x.real / x.est - 1) * 100);
    if (Math.abs(pc) < 10) return '<span class="ok">Estimation juste, gardez-la</span>';
    return pc > 0 ? `<span class="late">Prévoir +${pc} % la prochaine fois</span>` : `<span class="ok">Prévoir −${Math.abs(pc)} % la prochaine fois</span>`;
  };
  return `<section class="block"><div class="block-head"><h2>Mes estimations</h2></div>
    <p class="muted small">Pour chaque étape estimée puis chronométrée, sur tous les projets.</p>
    <table class="tl-table"><thead><tr><th>Étape</th><th>Estimé</th><th>Réel</th><th>Conseil</th></tr></thead><tbody>
    ${rows.map((x) => `<tr><td>${esc(x.name)}<small class="muted"> · ${x.n} projet${x.n > 1 ? 's' : ''}</small></td><td>${hm(x.est)}</td><td><b>${hm(x.real)}</b></td><td>${advice(x)}</td></tr>`).join('')}
    </tbody></table></section>`;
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
      ${proj ? projectStepTable(pf) : stepRecap(list) + (pf ? '' : estimateReview())}
      ${byCat.size > 1 ? `<section class="block"><div class="block-head"><h2>Par catégorie</h2></div><dl class="rc-proj tl-cats">${[...byCat].sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd><span class="tl-mini"><i style="width:${Math.round((v / total) * 100)}%"></i></span>${hm(v)}</dd></div>`).join('')}</dl></section>` : ''}
      ${!pf && byProj.size > 1 ? `<section class="block"><div class="block-head"><h2>Par projet</h2></div><dl class="rc-proj">${[...byProj].sort((a, b) => b[1] - a[1]).map(([k, v]) => `<a href="#/temps?p=${k || 'aucun'}"><dt>${k ? esc(itemTitle(store.get(k))) : 'Sans projet'}</dt><dd>${hm(v)}</dd></a>`).join('')}</dl></section>` : ''}
      ${list.length ? [...days].map(([k, arr]) => `<h3 class="group-title">${esc(new Date(k + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))}<span class="grow"></span><span class="rc-mt">${hm(arr.reduce((s, l) => s + minsOf(l), 0))}</span></h3>
        <div class="rows">${arr.map((l) => `<div class="row"><button class="row-main tl-row" data-tl="${l.id}"><div class="row-ic k-timelog">${icon('clock')}</div>
          <div class="row-text"><div class="row-title">${esc(stepOf(l))}${l.data.note ? ' · ' + esc(l.data.note) : ''}</div><div class="row-meta"><span>${[l.project_id ? itemTitle(store.get(l.project_id)) : 'Sans projet', l.data.step ? l.data.category : ''].filter(Boolean).map(esc).join(' · ')}</span></div></div>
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
  const rows = [['Date', 'Projet', 'Étape', 'Catégorie', 'Note', 'Durée (h)', 'Durée'].map(q).join(';')];
  list.forEach((l) => rows.push([(l.data.date || '').split('-').reverse().join('/'), l.project_id ? itemTitle(store.get(l.project_id)) : '', l.data.step || '', l.data.category, l.data.note, (minsOf(l) / 60).toFixed(2).replace('.', ','), hm(minsOf(l))].map(q).join(';')));
  const tot = list.reduce((s, l) => s + minsOf(l), 0);
  rows.push(['', '', '', '', 'Total', (tot / 60).toFixed(2).replace('.', ','), hm(tot)].map(q).join(';'));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = `temps${proj ? '-' + itemTitle(proj).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').toLowerCase() : ''}-${today()}.csv`; a.click();
}
