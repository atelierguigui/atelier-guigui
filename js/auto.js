// Automatisations : liste d'achats globale, « À faire » des notes, alertes, statut des projets.
import { store } from './store.js';
import { entryDone, itemTitle, listProgress, projectProgress } from './model.js';
import { daysUntil, toast, sheet, esc, icon } from './ui.js';

const openProject = (pid) => {
  const p = pid && store.alive(pid);
  return !pid || (p && !p.data.isTemplate && !['termine', 'archive'].includes(p.data.status));
};

/* ---------- Liste d'achats : tout le matériel pas encore disponible ---------- */
export function shoppingItems() {
  const out = [];
  store.list((it) => it.kind === 'list' && it.data.type === 'materiel' && !it.data.template && openProject(it.project_id)).forEach((list) => {
    let section = '';
    (list.data.entries || []).forEach((e) => {
      if (e.section) { section = e.text; return; }
      if (entryDone('materiel', e)) return;
      const need = +e.need || 0, have = +e.have || 0;
      out.push({ list, entry: e, section, category: section || 'Matériaux et fournitures', missing: need ? Math.max(0, need - have) : null, project: list.project_id ? store.get(list.project_id) : null });
    });
  });
  // achats notés dans les finitions de « Notre maison »
  store.byKind('homejob').forEach((job) => {
    (job.data.buy || []).forEach((e) => {
      if (e.done) return;
      out.push({ list: job, entry: { ...e, need: e.qty || 0, have: 0 }, section: '', category: 'Finitions de la maison', missing: +e.qty || null, project: null, home: true });
    });
  });
  // articles ajoutés directement (bouton + › Course)
  store.list((c) => c.kind === 'course' && !c.data.done && openProject(c.project_id)).forEach((c) => {
    out.push({ list: c, entry: { id: c.id, text: c.data.text, supplier: c.data.supplier || '', link: c.data.link || '', price: c.data.price || '', qty: c.data.qty || '', need: 0, have: 0 }, section: '', category: c.data.category || 'Divers', missing: null, project: c.project_id ? store.get(c.project_id) : null, course: true });
  });
  // matériaux marqués « À acheter »
  store.list((m) => m.kind === 'material' && m.data.status === 'acheter').forEach((m) => {
    out.push({ list: m, entry: { id: m.id, text: m.data.name, supplier: m.data.supplier || '', link: m.data.link || '', price: m.data.price || '', qty: m.data.qty || '', need: 0, have: 0 }, section: '', category: m.data.category || 'Matériaux', missing: null, project: null, mat: true });
  });
  // machines et outils prévus dans « Mon matériel › À acheter »
  store.list((t) => t.kind === 'tool' && t.data.wish).forEach((t) => {
    out.push({ list: t, entry: { id: t.id, text: t.data.name, supplier: t.data.shop || '', link: t.data.link || '', price: t.data.price || '', brand: t.data.brand || '', need: 0, have: 0 }, section: '', category: t.data.category || 'Outillage', missing: null, project: null, tool: true });
  });
  return out;
}
export async function updateEntry(listId, entryId, patch) {
  const list = store.get(listId);
  if (!list) return;
  if (list.kind === 'course') { await store.update(listId, {}, patch.done === undefined ? patch : { done: !!patch.done, doneAt: patch.done ? new Date().toISOString() : null }); return; }
  if (list.kind === 'material') { await store.update(listId, {}, { status: patch.done ? 'dispo' : 'acheter' }); return; }
  if (list.kind === 'tool') {
    await store.update(listId, {}, patch.done ? { wish: false, boughtAt: new Date().toISOString(), boughtOn: list.data.boughtOn || new Date().toISOString().slice(0, 10) } : { wish: true });
    return;
  }
  if (list.kind === 'homejob') {
    await store.update(listId, {}, { buy: (list.data.buy || []).map((e) => (e.id === entryId ? { ...e, ...patch, done: patch.done === undefined ? e.done : !!patch.done } : e)) });
    return;
  }
  await store.update(listId, {}, { entries: list.data.entries.map((e) => (e.id === entryId ? { ...e, ...patch } : e)) });
}

/* ---------- « À faire » : cases non cochées écrites dans les notes ---------- */
export function noteTodos() {
  const out = [];
  store.list((it) => it.kind === 'note' && openProject(it.project_id)).forEach((note) => {
    const body = note.data.body || '';
    if (!body.includes('todo')) return;
    const doc = new DOMParser().parseFromString(`<div>${body}</div>`, 'text/html');
    doc.querySelectorAll('.todo').forEach((el, i) => {
      if (el.dataset.done === 'true') return;
      const text = el.textContent.trim();
      if (text) out.push({ note, index: i, text, project: note.project_id ? store.get(note.project_id) : null });
    });
  });
  return out.sort((a, b) => b.note.updated_at.localeCompare(a.note.updated_at));
}
export async function checkNoteTodo(noteId, index) {
  const note = store.get(noteId);
  if (!note) return;
  const doc = new DOMParser().parseFromString(`<div id="r">${note.data.body || ''}</div>`, 'text/html');
  const el = doc.querySelectorAll('.todo')[index];
  if (!el) return;
  el.dataset.done = 'true';
  await store.update(noteId, {}, { body: doc.getElementById('r').innerHTML });
}

/* ---------- Alertes de l'accueil ---------- */
function lastActivity(p) {
  let last = p.updated_at;
  store.descendants(p.id).forEach((d) => { if (d.updated_at > last) last = d.updated_at; });
  return last;
}
export function alerts() {
  const out = [];
  store.byKind('project').filter((p) => !p.data.isTemplate && !['termine', 'archive'].includes(p.data.status)).forEach((p) => {
    const dd = daysUntil(p.data.due);
    if (dd !== null && dd < 0) out.push({ p, level: 'late', text: `Livraison dépassée de ${-dd} jour${-dd > 1 ? 's' : ''}`, sort: dd });
    else if (dd !== null && dd <= 7) out.push({ p, level: 'soon', text: dd === 0 ? 'Livraison aujourd\'hui' : dd === 1 ? 'Livraison demain' : `Livraison dans ${dd} jours`, sort: dd });
    if (p.data.status === 'en_cours' && (dd === null || dd > 7)) {
      const idle = Math.floor((Date.now() - new Date(lastActivity(p))) / 86400000);
      if (idle >= 14) out.push({ p, level: 'idle', text: `Sans nouvelles depuis ${idle} jours`, sort: 100 });
    }
  });
  return out.sort((a, b) => a.sort - b.sort);
}

/* ---------- Statut automatique des projets ---------- */
let running = false;
export async function autoStatus() {
  if (running) return;
  running = true;
  try {
    for (const p of store.byKind('project')) {
      if (p.data.isTemplate) continue;
      const lists = store.list((it) => it.kind === 'list' && it.project_id === p.id && !it.data.template);
      const started = lists.some((l) => (l.data.entries || []).some((e) => !e.section && (e.done || +e.made > 0 || (l.data.type !== 'materiel' && +e.have > 0))));
      // 1) premier élément coché : le projet passe « En cours »
      if ((p.data.status || 'preparer') === 'preparer' && started && !p.data.autoStarted) {
        await store.update(p.id, {}, { status: 'en_cours', autoStarted: true });
        toast(`« ${itemTitle(p)} » est passé en cours`);
      }
      // 2) toutes les listes terminées : on propose de clôturer (une seule fois)
      const pr = projectProgress(p.id);
      if (p.data.status === 'en_cours' && pr.total >= 3 && pr.done === pr.total && !p.data.askedDone) {
        await store.update(p.id, {}, { askedDone: true });
        toast(`Tout est terminé pour « ${itemTitle(p)} »`, { action: 'Marquer terminé', ms: 9000, onAction: () => store.update(p.id, {}, { status: 'termine' }) });
      }
      // si l'on décoche à nouveau, la question pourra être reposée plus tard
      if (p.data.askedDone && pr.done < pr.total) await store.update(p.id, {}, { askedDone: false });
    }
  } finally { running = false; }
}
export { listProgress };

/* ---------- « Où l'acheter » : fournisseur, site, prix — enregistré à la source ---------- */
export function knownSuppliers() {
  const set = new Set();
  shoppingItems().forEach((x) => x.entry.supplier && set.add(x.entry.supplier.trim()));
  store.byKind('receipt').forEach((r) => r.data.supplier && set.add(r.data.supplier.trim()));
  store.byKind('tool').forEach((t) => t.data.shop && set.add(t.data.shop.trim()));
  return [...set].sort((a, b) => a.localeCompare(b));
}
export function buyInfoBox(title, v = {}, { qty = true } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const s = sheet({
      title: 'Où l\'acheter',
      body: `<p class="muted small">${esc(title)}</p>
        <label class="field"><span>Fournisseur</span><input class="input" id="bi-sup" list="bi-sups" value="${esc(v.supplier || '')}" placeholder="Ex. Leroy Merlin, Amazon, scierie…"></label>
        <datalist id="bi-sups">${knownSuppliers().map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
        <div class="chips bi-quick">${['Leroy Merlin', 'Brico Dépôt', 'Castorama', 'Würth', 'Internet'].map((x) => `<button type="button" class="chip-btn" data-q="${x}">${x}</button>`).join('')}</div>
        <label class="field"><span>Site ou lien du produit</span><input class="input" id="bi-link" type="url" inputmode="url" value="${esc(v.link || '')}" placeholder="https://…"></label>
        <div class="form-2"><label class="field"><span>Prix (€)</span><input class="input" id="bi-price" inputmode="decimal" value="${esc(v.price || '')}"></label>
        ${qty ? `<label class="field"><span>Quantité</span><input class="input" id="bi-qty" value="${esc(v.qty || '')}"></label>` : ''}</div>`,
      actions: '<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="bi-ok">Enregistrer</button>',
      onOpen: (el, api) => {
        el.querySelectorAll('[data-q]').forEach((b) => b.onclick = () => { el.querySelector('#bi-sup').value = b.dataset.q; });
        el.querySelector('#bi-ok').onclick = () => {
          done = true;
          resolve({ supplier: el.querySelector('#bi-sup').value.trim(), link: el.querySelector('#bi-link').value.trim(), price: el.querySelector('#bi-price').value.trim(), ...(qty ? { qty: el.querySelector('#bi-qty').value.trim() } : {}) });
          api.close();
        };
      },
    });
    s.onClose = () => { if (!done) resolve(null); };
  });
}
// Enregistre ces infos sur l'élément d'origine (liste de projet, maison, matériau, machine)
export async function saveBuyInfo(x, v) {
  const L = x.list;
  if (x.course) return store.update(L.id, {}, { supplier: v.supplier, link: v.link, price: v.price, qty: v.qty });
  if (x.mat) return store.update(L.id, {}, { supplier: v.supplier, link: v.link, price: v.price, qty: v.qty });
  if (x.tool) return store.update(L.id, {}, { shop: v.supplier, link: v.link, price: v.price });
  if (x.home) return updateEntry(L.id, x.entry.id, { supplier: v.supplier, link: v.link, price: v.price, qty: v.qty });
  const { qty, ...rest } = v;
  return updateEntry(L.id, x.entry.id, rest);
}

/* ---------- Nouvel article de course (bouton +) ---------- */
export function courseForm(c, { project_id = null, onSave } = {}) {
  const d = c?.data || { text: '', qty: '', supplier: '', link: '', price: '', category: '' };
  const pid = c ? c.project_id : project_id;
  const projects = store.byKind('project').filter((p) => !p.data.isTemplate && p.data.status !== 'archive').sort((a, b) => (a.data.name || '').localeCompare(b.data.name || ''));
  const cats = [...new Set(shoppingItems().map((x) => x.category).filter(Boolean))].sort();
  sheet({
    title: c ? 'Article de course' : 'Nouvel article de course',
    body: `<div class="form-2 co-top"><label class="field"><span>Article</span><input class="input" id="co-text" value="${esc(d.text)}" placeholder="Ex. Lamellos n°20, vis 4×40"></label>
        <label class="field co-qty"><span>Quantité</span><input class="input" id="co-qty" value="${esc(d.qty || '')}" placeholder="Ex. 2"></label></div>
      <label class="field"><span>Pour quel projet ? (facultatif)</span><select class="input" id="co-proj"><option value="">Aucun (achat général)</option>${projects.map((p) => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>${esc(p.data.name || 'Projet')}</option>`).join('')}</select></label>
      <label class="field"><span>Fournisseur</span><input class="input" id="co-sup" list="co-sups" value="${esc(d.supplier || '')}" placeholder="Ex. Leroy Merlin, Internet…"></label>
      <datalist id="co-sups">${knownSuppliers().map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
      <div class="chips bi-quick">${['Leroy Merlin', 'Brico Dépôt', 'Castorama', 'Würth', 'Internet'].map((x) => `<button type="button" class="chip-btn" data-q="${x}">${x}</button>`).join('')}</div>
      <div class="form-2"><label class="field"><span>Prix (€)</span><input class="input" id="co-price" inputmode="decimal" value="${esc(d.price || '')}"></label>
        <label class="field"><span>Catégorie</span><input class="input" id="co-cat" list="co-cats" value="${esc(d.category || '')}" placeholder="Divers"></label></div>
      <datalist id="co-cats">${cats.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
      <label class="field"><span>Site ou lien du produit</span><input class="input" id="co-link" type="url" inputmode="url" value="${esc(d.link || '')}" placeholder="https://…"></label>`,
    actions: `${c ? `<button class="icon-btn" id="co-del" aria-label="Supprimer">${icon('trash')}</button><span class="grow"></span>` : ''}<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="co-ok">${c ? 'Enregistrer' : 'Ajouter aux courses'}</button>`,
    onOpen: (el, api) => {
      if (!c) setTimeout(() => el.querySelector('#co-text').focus(), 80);
      el.querySelectorAll('[data-q]').forEach((b) => b.onclick = () => { el.querySelector('#co-sup').value = b.dataset.q; });
      el.querySelector('#co-ok').onclick = async () => {
        const text = el.querySelector('#co-text').value.trim(); if (!text) return el.querySelector('#co-text').focus();
        const data = { ...d, text, qty: el.querySelector('#co-qty').value.trim(), supplier: el.querySelector('#co-sup').value.trim(), price: el.querySelector('#co-price').value.trim(),
          category: el.querySelector('#co-cat').value.trim(), link: el.querySelector('#co-link').value.trim(), done: false };
        const project_id = el.querySelector('#co-proj').value || null;
        if (c) { await store.setData(c.id, data); if (project_id !== c.project_id) await store.update(c.id, { project_id, parent_id: null }); }
        else await store.create('course', { project_id, data });
        api.close(); toast(c ? 'Article enregistré' : 'Ajouté aux courses', c ? {} : { action: 'Voir', onAction: () => { location.hash = '#/achats'; } }); onSave?.();
      };
      el.querySelector('#co-del')?.addEventListener('click', async () => { api.close(); await store.remove(c.id); toast('Article supprimé', { action: 'Annuler', onAction: () => store.restore(c.id) }); onSave?.(); });
    },
  });
}
