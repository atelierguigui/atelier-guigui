// Écran d'une liste : simple, matériel ou fabrication.
import { Sortable } from './vendor/libs.js';
import { store, saveImage } from './store.js';
import { esc, icon, $, $$, sheet, menu, promptBox, toast } from './ui.js';
import { pickTools, mergeTools } from './tools.js';
import { itemTitle, listTypeLabel, listProgress, entryDone, bar, pathOf, routeOf, itemActions, hydrateImages, LIST_TYPES, pickDestination } from './model.js';

const newEntry = (p = {}) => ({ id: crypto.randomUUID(), text: '', done: false, ...p });
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };

export function renderList(root, id, ctx) {
  ctx.setLive(false);
  let focusAdd = false;

  const get = () => store.alive(id);
  const save = (entries, extra = {}) => store.update(id, {}, { entries, ...extra });

  function draw() {
    const list = get();
    if (!list) { root.innerHTML = `<div class="page"><div class="empty-card"><p>Cette liste n'existe plus.</p><a class="btn" href="#/">Accueil</a></div></div>`; return; }
    const d = list.data;
    const type = d.type || 'simple';
    const p = listProgress(list);
    const path = pathOf(list);
    const up = path.length ? routeOf(path[path.length - 1]) : d.template ? '#/modeles' : '#/listes';
    const entries = d.entries || [];
    const visible = d.hideDone ? entries.filter((e) => e.section || !entryDone(type, e)) : entries;
    const keepAdd = document.activeElement?.id === 'add-text';

    root.innerHTML = `<div class="page list-page t-${type}">
      <div class="page-head sub"><a class="icon-btn" href="${up}" aria-label="Retour">${icon('back')}</a>
        <div class="grow">${path.length ? `<nav class="crumbs">${path.map((x) => `<a href="${routeOf(x)}">${esc(itemTitle(x))}</a>`).join(icon('chevron', 'tiny'))}</nav>` : `${d.template ? '<p class="eyebrow">Modèle</p>' : `<button class="place-btn" id="lplace">${icon('inbox', 'tiny')}<span>À classer · Ranger</span>${icon('down', 'tiny')}</button>`}`}
          <h1 class="h1 editable" id="ltitle">${esc(itemTitle(list))}</h1></div>
        <button class="icon-btn" id="lmore" aria-label="Actions">${icon('more')}</button></div>

      <div class="prog-card">
        <div class="prog-top"><span class="tag">${esc(listTypeLabel(type))}</span><b class="pct">${p.pct} %</b></div>
        ${bar(p.pct, 'big')}
        <div class="prog-bot"><span><b>${p.done}</b> terminé${p.done > 1 ? 's' : ''} · <b>${p.left}</b> restant${p.left > 1 ? 's' : ''}</span>
          <button class="btn ghost small" id="hide">${icon(d.hideDone ? 'eye' : 'eyeOff')}<span>${d.hideDone ? 'Afficher les terminés' : 'Masquer les terminés'}</span></button></div>
      </div>

      <div class="entries" id="entries">${visible.map((e) => entryHtml(type, e, blockState(entries, e))).join('')}</div>
      ${!entries.length ? `<p class="muted small center">${type === 'outillage' ? 'Piochez des blocs entiers (Base menuiserie, Maçonnerie…) ou des outils un par un dans votre inventaire.' : type === 'fabrication' ? 'Ajoutez les pièces à fabriquer : étagères, montants, portes…' : type === 'materiel' ? 'Ajoutez le matériel : panneaux, tasseaux, visserie…' : 'Ajoutez vos points à cocher.'}</p>` : ''}
      ${d.hideDone && p.done ? `<p class="muted small center">${p.done} élément(s) terminé(s) masqué(s)</p>` : ''}

      <form class="add-entry" id="add">
        ${!CHECKABLE(type) ? `<input class="input qty" id="add-qty" inputmode="decimal" placeholder="Qté" aria-label="Quantité">` : ''}
        <input class="input" id="add-text" placeholder="${type === 'fabrication' ? 'Nouvelle pièce…' : type === 'materiel' ? 'Nouveau matériel…' : type === 'outillage' ? 'Outil en plus (ex. raboteuse)…' : 'Ajouter un élément…'}" autocomplete="off" enterkeyhint="done">
        <button class="btn primary" type="submit" aria-label="Ajouter">${icon('plus')}</button>
      </form>
      ${type === 'outillage' ? `<button class="btn primary big pick-tools" id="pick-tools">${icon('tasks')}<span>Choisir dans mon matériel</span></button>` : ''}
      <button class="link center-block" id="add-section">${icon('plus', 'tiny')} Ajouter une catégorie</button>
    </div>`;

    hydrateImages(root);
    if (keepAdd || focusAdd) { const a = $('#add-text'); a.focus(); focusAdd = false; }

    $('#lplace')?.addEventListener('click', async () => { const dd = await pickDestination(get()); if (dd) { await store.move(id, dd); toast('Liste rangée'); } });
    $('#ltitle').onclick = async () => { const v = await promptBox('Nom de la liste', { value: itemTitle(list) }); if (v) store.update(id, {}, { name: v }); };
    $('#lmore').onclick = async () => {
      const c = await menu(itemTitle(list), [
        { label: 'Changer le type de liste', icon: 'list', value: 'type' },
        { label: 'Tout décocher', icon: 'restore', value: 'reset' },
        { label: 'Supprimer les éléments terminés', icon: 'check', value: 'clean' },
        { label: 'Autres actions (ranger, dupliquer, modèle…)', icon: 'more', value: 'more' },
      ]);
      if (c === 'type') {
        const t = await menu('Type de liste', LIST_TYPES.map((x) => ({ label: x.label, icon: x.v === type ? 'check' : x.icon, value: x.v })));
        if (t) store.update(id, {}, { type: t });
      }
      if (c === 'reset') save(entries.map((e) => ({ ...e, done: false, made: 0, have: type === 'materiel' ? e.have : 0 })));
      if (c === 'clean') save(entries.filter((e) => e.section || !entryDone(type, e)));
      if (c === 'more') itemActions(list, { go: () => ctx.go(up) });
    };
    $('#hide').onclick = () => store.update(id, {}, { hideDone: !d.hideDone });

    $('#add').onsubmit = (e) => {
      e.preventDefault();
      const text = $('#add-text').value.trim();
      if (!text) return;
      const q = $('#add-qty') ? num($('#add-qty').value) : 0;
      const extra = type === 'fabrication' ? { total: q || 1, made: 0 } : type === 'materiel' ? { need: q || 1, have: 0 } : {};
      focusAdd = true;
      save([...entries, newEntry({ text, ...extra })]);
    };
    $('#add-section').onclick = async () => {
      const t = await promptBox('Nouvelle catégorie', { placeholder: 'Ex. Caisson bas, Quincaillerie…' });
      if (t) save([...entries, newEntry({ text: t, section: true })]);
    };

    $('#pick-tools')?.addEventListener('click', async () => {
      const cur = get().data.entries || [];
      const picked = await pickTools(new Set(cur.map((e) => e.toolId).filter(Boolean)));
      if (picked?.length) { save(mergeTools(cur, picked)); toast(`${picked.reduce((n, g) => n + g.tools.length, 0)} outil(s) ajouté(s)`); }
    });
    // interactions sur les éléments
    $$('[data-eid]', root).forEach((row) => {
      const eid = row.dataset.eid;
      const upd = (patch) => save(get().data.entries.map((e) => (e.id === eid ? { ...e, ...patch } : e)));
      const cur = () => get().data.entries.find((e) => e.id === eid);
      row.querySelector('[data-block]')?.addEventListener('click', () => {
        const all = get().data.entries; const i = all.findIndex((x) => x.id === eid);
        let j = i + 1; const ids = [];
        while (j < all.length && !all[j].section) ids.push(all[j++].id);
        const allDone = ids.every((x) => all.find((y) => y.id === x).done);
        save(all.map((x) => (ids.includes(x.id) ? { ...x, done: !allDone } : x)));
        if (navigator.vibrate) navigator.vibrate(18);
      });
      row.querySelector('[data-check]')?.addEventListener('click', () => {
        const e = cur();
        const isDone = entryDone(type, e);
        if (type === 'fabrication') upd(isDone ? { done: false, made: Math.min(num(e.made), Math.max(0, num(e.total) - 1)) } : { done: true, made: num(e.total) || num(e.made) });
        else if (type === 'materiel') upd(isDone ? { done: false, have: num(e.have) >= num(e.need) ? 0 : e.have } : { done: true });
        else upd({ done: !isDone });
        if (navigator.vibrate) navigator.vibrate(12);
      });
      row.querySelector('[data-inc]')?.addEventListener('click', () => {
        const e = cur();
        const k = type === 'fabrication' ? 'made' : 'have';
        const next = num(e[k]) + 1;
        const lim = type === 'fabrication' ? num(e.total) : Infinity;
        upd({ [k]: type === 'fabrication' ? Math.min(next, lim || next) : next });
      });
      row.querySelector('[data-dec]')?.addEventListener('click', () => {
        const e = cur();
        const k = type === 'fabrication' ? 'made' : 'have';
        upd({ [k]: Math.max(0, num(e[k]) - 1), done: false });
      });
      const txt = row.querySelector('[data-text]');
      if (txt && txt.tagName === 'INPUT') {
        txt.onchange = () => { const v = txt.value.trim(); if (v) upd({ text: v }); };
        txt.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); txt.blur(); } };
      }
      row.querySelector('[data-open]')?.addEventListener('click', () => entrySheet(type, cur(), upd, () => save(get().data.entries.filter((e) => e.id !== eid)), () => {
        const all = get().data.entries; const i = all.findIndex((e) => e.id === eid);
        save([...all.slice(0, i + 1), { ...cur(), id: crypto.randomUUID(), done: false, made: 0 }, ...all.slice(i + 1)]);
      }));
    });

    Sortable.create($('#entries'), {
      handle: '.grip', animation: 160, ghostClass: 'drag-ghost',
      onEnd: () => {
        const order = $$('#entries [data-eid]').map((r) => r.dataset.eid);
        const all = get().data.entries;
        const hidden = all.filter((e) => !order.includes(e.id));
        const byId = new Map(all.map((e) => [e.id, e]));
        save([...order.map((x) => byId.get(x)), ...hidden]);
      },
    });
  }

  draw();
  const unsub = store.subscribe(() => {
    const a = document.activeElement;
    if (a && a.closest?.('#entries') && a.tagName === 'INPUT') return; // ne pas interrompre une saisie
    if (document.querySelector('.sheet-wrap.in')) return;
    draw();
  });
  return () => unsub();
}

// état d'un bloc (catégorie) : combien d'éléments cochés dessous
function blockState(entries, sec) {
  if (!sec.section) return null;
  const i = entries.indexOf(sec); const kids = [];
  for (let j = i + 1; j < entries.length && !entries[j].section; j++) kids.push(entries[j]);
  return { total: kids.length, done: kids.filter((k) => k.done).length };
}
const CHECKABLE = (t) => t === 'simple' || t === 'outillage';

function entryHtml(type, e, bs) {
  if (e.section) {
    const all = bs && bs.total && bs.done === bs.total;
    const blockBtn = CHECKABLE(type) && bs?.total ? `<button class="check block ${all ? 'on' : ''}" data-block aria-label="Cocher tout le bloc">${icon('check')}</button>` : '';
    return `<div class="entry section ${all ? 'done' : ''}" data-eid="${e.id}"><div class="grip">${icon('grip')}</div>${blockBtn}<h3>${esc(e.text)}</h3>${bs?.total && CHECKABLE(type) ? `<span class="bcount">${bs.done}/${bs.total}</span>` : ''}<button class="icon-btn" data-open aria-label="Modifier">${icon('more')}</button></div>`;
  }
  const done = entryDone(type, e);
  const details = [e.dims, e.material, e.ref, e.supplier].filter(Boolean).map(esc).join(' · ');
  const notes = e.notes ? `<small class="e-notes">${esc(e.notes)}</small>` : '';
  const toolPhoto = e.toolId ? store.get(e.toolId)?.data?.photo : null;
  const pic = e.photo || toolPhoto;
  const thumb = pic ? `<span class="e-thumb" data-img="${esc(pic)}"></span>` : '';
  let counter = '';
  if (type === 'fabrication') {
    counter = `<div class="counter"><button class="cbtn" data-dec aria-label="Moins">${icon('minus')}</button><span class="cval"><b>${+e.made || 0}</b>/${+e.total || 0}</span><button class="cbtn plus" data-inc aria-label="Plus">${icon('plus')}</button></div>`;
  } else if (type === 'materiel') {
    const st = done ? 'ok' : (+e.have || 0) > 0 ? 'part' : 'buy';
    counter = `<div class="counter small"><button class="cbtn" data-dec aria-label="Moins">${icon('minus')}</button><span class="cval"><b>${+e.have || 0}</b>/${+e.need || 0}</span><button class="cbtn plus" data-inc aria-label="Plus">${icon('plus')}</button></div>
      <span class="mstat ${st}">${st === 'ok' ? 'Disponible' : st === 'part' ? 'Partiel' : 'À acheter'}</span>`;
  }
  const textEl = CHECKABLE(type)
    ? `<input class="e-input" data-text value="${esc(e.text)}" aria-label="Texte">`
    : `<button class="e-name" data-open><b>${esc(e.text)}</b>${details ? `<small>${details}</small>` : ''}${notes}</button>`;
  return `<div class="entry ${done ? 'done' : ''}" data-eid="${e.id}">
    <div class="grip">${icon('grip')}</div>
    <button class="check ${done ? 'on' : ''}" data-check aria-label="${done ? 'Décocher' : 'Cocher'}">${icon('check')}</button>
    ${thumb}<div class="e-main">${textEl}${CHECKABLE(type) && notes ? notes : ''}</div>
    ${counter}
    ${CHECKABLE(type) ? `<button class="icon-btn dim" data-open aria-label="Détails">${icon('more')}</button>` : ''}
  </div>`;
}

function entrySheet(type, e, upd, del, dup) {
  if (!e) return;
  const f = (k, label, attrs = '') => `<label class="field"><span>${label}</span><input class="input" name="${k}" value="${esc(e[k] ?? '')}" ${attrs}></label>`;
  let fields = f('text', e.section ? 'Nom de la catégorie' : type === 'fabrication' ? 'Nom de la pièce' : type === 'materiel' ? 'Désignation' : 'Texte');
  if (!e.section) {
    if (type === 'fabrication') fields += `<div class="form-2">${f('total', 'Quantité à fabriquer', 'inputmode="decimal"')}${f('made', 'Déjà fabriquée', 'inputmode="decimal"')}</div>${f('dims', 'Dimensions (mm)', 'placeholder="Ex. 800 × 300 × 19"')}${f('material', 'Matériau', 'placeholder="Ex. Chêne massif"')}`;
    if (type === 'materiel') fields += `<div class="form-2">${f('need', 'Quantité nécessaire', 'inputmode="decimal"')}${f('have', 'Quantité disponible', 'inputmode="decimal"')}</div>${f('dims', 'Dimensions', 'placeholder="Ex. 2500 × 1220 × 19"')}<div class="form-2">${f('ref', 'Référence')}${f('supplier', 'Fournisseur')}</div>${f('link', 'Site ou lien du produit', 'type="url" placeholder="https://…"')}`;
    fields += `<label class="field"><span>Notes</span><textarea class="input" name="notes" rows="2">${esc(e.notes || '')}</textarea></label>`;
    if (type === 'fabrication') fields += `<div class="field"><span>Photo ou plan associé</span><div class="e-photo" data-img="${esc(e.photo || '')}">${e.photo ? '' : ''}<button type="button" class="btn ghost small" id="e-ph">${icon('camera')}<span>${e.photo ? 'Remplacer' : 'Ajouter une photo'}</span></button>${e.photo ? `<button type="button" class="btn ghost small" id="e-ph-x">${icon('close')}<span>Retirer</span></button>` : ''}</div></div>`;
  }
  let photo = e.photo || null;
  sheet({
    title: e.section ? 'Catégorie' : 'Détails',
    body: `<form id="ef">${fields}</form>`,
    actions: `<button class="icon-btn" id="e-del" aria-label="Supprimer">${icon('trash')}</button>${e.section ? '' : `<button class="icon-btn" id="e-dup" aria-label="Dupliquer">${icon('copy')}</button>`}<span class="grow"></span><button class="btn primary" id="e-ok">Enregistrer</button>`,
    onOpen: (el, api) => {
      hydrateImages(el);
      el.querySelector('#e-ph')?.addEventListener('click', async () => {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
        inp.onchange = async () => { if (inp.files[0]) { photo = await saveImage(inp.files[0]); toast('Photo jointe'); el.querySelector('#e-ok').click(); } };
        inp.click();
      });
      el.querySelector('#e-ph-x')?.addEventListener('click', () => { photo = null; el.querySelector('#e-ok').click(); });
      el.querySelector('#e-ok').onclick = () => {
        const v = Object.fromEntries(new FormData(el.querySelector('#ef')));
        ['total', 'made', 'need', 'have'].forEach((k) => { if (k in v) v[k] = num(v[k]); });
        if (!v.text?.trim()) return;
        if (type === 'fabrication' && 'made' in v && v.made < v.total) v.done = false;
        if (type === 'materiel' && 'have' in v && v.have < v.need) v.done = false;
        api.close();
        upd({ ...v, photo });
      };
      el.querySelector('#e-del').onclick = () => { api.close(); del(); toast('Élément supprimé'); };
      el.querySelector('#e-dup')?.addEventListener('click', () => { api.close(); dup(); });
    },
  });
}
