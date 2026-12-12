// Tâches : échéance, priorité, sous-tâches, notes ; rattachées à un projet ou indépendantes.
import { store } from './store.js';
import { esc, icon, $, $$, toast, sheet, fdate, daysUntil } from './ui.js';
import { itemTitle } from './model.js';

export const PRIOS = [{ v: 'haute', label: 'Urgente' }, { v: 'normale', label: 'Normale' }, { v: 'basse', label: 'Quand possible' }];
const PRANK = { haute: 0, normale: 1, basse: 2 };
const realProjects = () => store.byKind('project').filter((p) => !p.data.isTemplate && p.data.status !== 'archive').sort((a, b) => itemTitle(a).localeCompare(itemTitle(b)));
export const tasks = () => store.byKind('task').filter((t) => !store.get(t.project_id)?.data?.isTemplate);
export const openTasks = (pid) => tasks().filter((t) => !t.data.done && (pid === undefined || t.project_id === pid));
export function sortTasks(arr, by = 'echeance') {
  const due = (t) => t.data.due || '9999';
  return arr.sort((a, b) => (a.data.done ? 1 : 0) - (b.data.done ? 1 : 0)
    || (by === 'priorite' ? PRANK[a.data.prio || 'normale'] - PRANK[b.data.prio || 'normale'] || due(a).localeCompare(due(b))
      : by === 'projet' ? itemTitle(store.get(a.project_id)).localeCompare(itemTitle(store.get(b.project_id))) || due(a).localeCompare(due(b))
      : due(a).localeCompare(due(b)) || PRANK[a.data.prio || 'normale'] - PRANK[b.data.prio || 'normale'])
    || a.created_at.localeCompare(b.created_at));
}
export function dueText(t) {
  if (!t.data.due) return '';
  const n = daysUntil(t.data.due);
  if (t.data.done || n === null) return fdate(t.data.due);
  return n < 0 ? `En retard de ${-n} j` : n === 0 ? 'Aujourd\'hui' : n === 1 ? 'Demain' : n <= 7 ? `Dans ${n} j` : fdate(t.data.due);
}
export function taskRow(t, { showProject = true } = {}) {
  const d = t.data, st = d.sub || [], sd = st.filter((x) => x.done).length, n = d.due && !d.done ? daysUntil(d.due) : null;
  return `<div class="task ${d.done ? 'done' : ''} prio-${d.prio || 'normale'}" data-task="${t.id}">
    <button class="check ${d.done ? 'on' : ''}" data-tdone="${t.id}" aria-label="${d.done ? 'Remettre à faire' : 'Fait'}">${icon('check')}</button>
    <button class="task-main" data-topen="${t.id}"><b>${esc(d.title || 'Tâche')}</b><small>${[
      d.prio === 'haute' && !d.done ? '<em class="tprio">Urgent</em>' : '',
      d.due ? `<span class="${n !== null && n < 0 ? 'late' : n !== null && n <= 2 ? 'soon' : ''}">${icon('calendar', 'tiny')} ${esc(dueText(t))}</span>` : '',
      st.length ? `<span>${sd}/${st.length} étapes</span>` : '',
      showProject ? `<span>${t.project_id ? esc(itemTitle(store.get(t.project_id))) : 'Sans projet'}</span>` : ''].filter(Boolean).join('<i>·</i>')}</small></button></div>`;
}
export function bindTasks(root, rerender) {
  $$('[data-tdone]', root).forEach((b) => b.onclick = async () => {
    const t = store.get(b.dataset.tdone), done = !t.data.done;
    b.classList.toggle('on', done); b.closest('.task').classList.toggle('done', done);
    setTimeout(async () => {
      await store.update(t.id, {}, { done, doneAt: done ? new Date().toISOString() : null });
      if (done) toast('Tâche faite', { action: 'Annuler', onAction: () => store.update(t.id, {}, { done: false, doneAt: null }) });
      rerender?.();
    }, 250);
  });
  $$('[data-topen]', root).forEach((b) => b.onclick = () => taskForm(store.get(b.dataset.topen), { onSave: rerender }));
}

export function taskForm(t, { project_id = null, onSave } = {}) {
  const d = t?.data || { title: '', due: '', prio: 'normale', sub: [], notes: '', done: false };
  let prio = d.prio || 'normale', sub = (d.sub || []).map((x) => ({ ...x }));
  const pid = t ? t.project_id : project_id;
  sheet({
    title: t ? 'Tâche' : 'Nouvelle tâche',
    body: `<label class="field"><span>À faire</span><input class="input" id="tf-title" value="${esc(d.title)}" placeholder="Ex. Commander le plan de travail"></label>
      <div class="form-2"><label class="field"><span>Échéance</span><input class="input" type="date" id="tf-due" value="${esc(d.due || '')}"></label>
        <label class="field"><span>Projet</span><select class="input" id="tf-proj"><option value="">Sans projet</option>${realProjects().map((p) => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>${esc(itemTitle(p))}</option>`).join('')}</select></label></div>
      <div class="field"><span>Priorité</span><div class="tseg">${PRIOS.map((x) => `<button type="button" data-pr="${x.v}" class="${x.v === prio ? 'on' : ''}">${x.label}</button>`).join('')}</div></div>
      <div class="field"><span>Étapes</span><div class="jf-steps" id="tf-sub"></div>
        <div class="jf-add"><input class="input" id="tf-st" placeholder="Ajouter une étape"><button type="button" class="btn small" id="tf-sok">${icon('plus')}</button></div></div>
      <label class="field"><span>Notes</span><textarea class="input" id="tf-notes" rows="3">${esc(d.notes || '')}</textarea></label>`,
    actions: `${t ? `<button class="icon-btn" id="tf-del" aria-label="Supprimer">${icon('trash')}</button><span class="grow"></span>` : ''}<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="tf-ok">${t ? 'Enregistrer' : 'Ajouter'}</button>`,
    onOpen: (el, api) => {
      if (!t) setTimeout(() => el.querySelector('#tf-title').focus(), 80);
      el.querySelectorAll('[data-pr]').forEach((b) => b.onclick = () => { prio = b.dataset.pr; el.querySelectorAll('[data-pr]').forEach((x) => x.classList.toggle('on', x === b)); });
      const draw = () => {
        const box = el.querySelector('#tf-sub');
        box.innerHTML = sub.map((x, i) => `<div class="jf-step ${x.done ? 'done' : ''}"><button type="button" class="check ${x.done ? 'on' : ''}" data-si="${i}">${icon('check')}</button><span>${esc(x.text)}</span><button type="button" class="icon-btn dim" data-sx="${i}" aria-label="Retirer">${icon('close')}</button></div>`).join('');
        box.querySelectorAll('[data-si]').forEach((b) => b.onclick = () => { sub[+b.dataset.si].done = !sub[+b.dataset.si].done; draw(); });
        box.querySelectorAll('[data-sx]').forEach((b) => b.onclick = () => { sub.splice(+b.dataset.sx, 1); draw(); });
      };
      draw();
      const addSub = () => { const i = el.querySelector('#tf-st'); const v = i.value.trim(); if (!v) return i.focus(); sub.push({ id: crypto.randomUUID(), text: v, done: false }); i.value = ''; draw(); i.focus(); };
      el.querySelector('#tf-sok').onclick = addSub;
      el.querySelector('#tf-st').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addSub(); } };
      el.querySelector('#tf-ok').onclick = async () => {
        const title = el.querySelector('#tf-title').value.trim(); if (!title) return el.querySelector('#tf-title').focus();
        const pending = el.querySelector('#tf-st').value.trim(); if (pending) sub.push({ id: crypto.randomUUID(), text: pending, done: false });
        const data = { ...d, title, due: el.querySelector('#tf-due').value, prio, sub, notes: el.querySelector('#tf-notes').value.trim() };
        const project_id = el.querySelector('#tf-proj').value || null;
        if (t) { await store.setData(t.id, data); if (project_id !== t.project_id) await store.update(t.id, { project_id, parent_id: null }); }
        else await store.create('task', { project_id, data });
        api.close(); toast(t ? 'Tâche enregistrée' : 'Tâche ajoutée'); onSave?.();
      };
      el.querySelector('#tf-del')?.addEventListener('click', async () => { api.close(); await store.remove(t.id); toast('Tâche supprimée', { action: 'Annuler', onAction: () => store.restore(t.id) }); onSave?.(); });
    },
  });
}

/* ---------- Vue générale ---------- */
let tview = 'afaire', tsort = 'echeance';
export function viewTasks(root, query = '') {
  const pf = new URLSearchParams(query).get('p') || '';
  const draw = () => {
    let list = tasks();
    if (pf === 'aucun') list = list.filter((t) => !t.project_id); else if (pf) list = list.filter((t) => t.project_id === pf);
    const late = list.filter((t) => !t.data.done && t.data.due && daysUntil(t.data.due) < 0).length;
    const todo = list.filter((t) => !t.data.done);
    const shown = sortTasks(tview === 'faites' ? list.filter((t) => t.data.done) : todo, tsort);
    const proj = pf && pf !== 'aucun' ? store.get(pf) : null;
    let groups;
    if (tview === 'faites') groups = [['', shown.sort((a, b) => (b.data.doneAt || '').localeCompare(a.data.doneAt || ''))]];
    else if (tsort === 'projet') { const m = new Map(); shown.forEach((t) => { const k = t.project_id ? itemTitle(store.get(t.project_id)) : 'Sans projet'; if (!m.has(k)) m.set(k, []); m.get(k).push(t); }); groups = [...m]; }
    else if (tsort === 'echeance') {
      const b = { 'En retard': [], 'Aujourd\'hui': [], 'Cette semaine': [], 'Plus tard': [], 'Sans échéance': [] };
      shown.forEach((t) => { const n = t.data.due ? daysUntil(t.data.due) : null; (n === null ? b['Sans échéance'] : n < 0 ? b['En retard'] : n === 0 ? b['Aujourd\'hui'] : n <= 7 ? b['Cette semaine'] : b['Plus tard']).push(t); });
      groups = Object.entries(b).filter(([, a]) => a.length);
    } else groups = [['', shown]];
    root.innerHTML = `<div class="page narrow">
      <div class="page-head ${proj ? 'sub' : ''}">${proj ? `<a class="icon-btn" href="#/p/${pf}" aria-label="Retour">${icon('back')}</a>` : ''}<h1 class="h1 grow">Tâches</h1><button class="btn primary" id="t-add">${icon('plus')}<span>Tâche</span></button></div>
      <p class="muted small">${todo.length} à faire${late ? ` · <b class="late">${late} en retard</b>` : ''}${proj ? ' · ' + esc(itemTitle(proj)) : ''}</p>
      <div class="rc-filters">
        <div class="chips"><button class="chip-btn ${tview === 'afaire' ? 'on' : ''}" data-tv="afaire">À faire</button><button class="chip-btn ${tview === 'faites' ? 'on' : ''}" data-tv="faites">Faites</button></div>
        <select class="input rc-pf" id="t-pf"><option value="">Tous les projets</option><option value="aucun" ${pf === 'aucun' ? 'selected' : ''}>Sans projet</option>${realProjects().map((p) => `<option value="${p.id}" ${p.id === pf ? 'selected' : ''}>${esc(itemTitle(p))}</option>`).join('')}</select>
      </div>
      ${tview === 'afaire' ? `<div class="chips tsort"><span class="muted small">Trier :</span>${[['echeance', 'Échéance'], ['priorite', 'Priorité'], ['projet', 'Projet']].map(([v, l]) => `<button class="chip-btn ${tsort === v ? 'on' : ''}" data-ts="${v}">${l}</button>`).join('')}</div>` : ''}
      ${shown.length ? groups.map(([k, arr]) => `${k ? `<h3 class="group-title">${esc(k)} <span class="n">${arr.length}</span></h3>` : ''}<div class="tasks">${arr.map((t) => taskRow(t, { showProject: !proj && tsort !== 'projet' })).join('')}</div>`).join('')
        : `<button class="empty-card add-empty" id="t-add2">${icon('tasks')}<p>${tview === 'faites' ? 'Aucune tâche faite pour l\'instant.' : 'Rien à faire. Ajoutez une tâche.'}</p></button>`}
    </div>`;
    const add = () => taskForm(null, { project_id: proj ? pf : null, onSave: draw });
    $('#t-add').onclick = add; $('#t-add2')?.addEventListener('click', add);
    $$('[data-tv]').forEach((b) => b.onclick = () => { tview = b.dataset.tv; draw(); });
    $$('[data-ts]').forEach((b) => b.onclick = () => { tsort = b.dataset.ts; draw(); });
    $('#t-pf').onchange = (e) => { location.hash = '#/taches' + (e.target.value ? '?p=' + e.target.value : ''); };
    bindTasks(root, draw);
  };
  draw();
}
