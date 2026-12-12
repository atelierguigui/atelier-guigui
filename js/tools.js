// « Mon matériel » : inventaire des outils par catégorie, et choix des outils pour un chantier.
import { store, saveImage, imageUrl } from './store.js';
import { esc, icon, $, $$, sheet, menu, promptBox, confirmBox, toast, pickFiles } from './ui.js';
import { hydrateImages, bar } from './model.js';
import { renderMaterials, materialForm, materials } from './materials.js';

const thumb = (t, cls = 'tthumb') => `<span class="${cls}" ${t.data.photo ? `data-img="${esc(t.data.photo)}"` : ''}>${t.data.photo ? '' : icon('tool')}</span>`;

export const DEFAULT_CATS = ['Base menuiserie', 'Électroportatif', 'Mesure et traçage', 'Maçonnerie', 'Finition', 'Sécurité'];

export const tools = () => store.byKind('tool').sort((a, b) => a.position - b.position || a.data.name.localeCompare(b.data.name));
export function categories() {
  const used = [...new Set(tools().map((t) => t.data.category || 'Sans catégorie'))];
  const order = [...DEFAULT_CATS, ...JSON.parse(localStorage.getItem('toolCats') || '[]')];
  return [...new Set([...order.filter((c) => used.includes(c)), ...used.sort((a, b) => a.localeCompare(b))])];
}
export const isWish = (t) => !!t.data.wish;
export function warranty(t) {
  const d = t.data;
  if (!d.boughtOn || !(+d.warrantyYears > 0)) return null;
  const end = new Date(d.boughtOn + 'T12:00'); end.setMonth(end.getMonth() + Math.round(+d.warrantyYears * 12));
  const days = Math.round((end - new Date()) / 86400000);
  return { end, days, label: days < 0 ? 'Garantie terminée' : days < 92 ? `Garantie : plus que ${days} j` : `Garantie jusqu'au ${end.toLocaleDateString('fr-FR', { month: '2-digit', year: 'numeric' })}`, level: days < 0 ? 'over' : days < 92 ? 'soon' : 'ok' };
}
// par défaut : seulement le matériel possédé (c'est lui qui arrive dans les projets)
const byCat = (wish = false) => {
  const m = new Map(categories().map((c) => [c, []]));
  tools().filter((t) => isWish(t) === wish).forEach((t) => m.get(t.data.category || 'Sans catégorie')?.push(t));
  for (const [k, v] of m) if (!v.length) m.delete(k);
  return m;
};

/* ---------- Écran « Mon matériel » ---------- */
let q = '';
let tmode = 'own';
export function viewTools(root, forced) {
  if (forced) tmode = forced;
  const wish = tmode === 'wish';
  const groups = byCat(wish);
  const nOwn = tools().filter((t) => !isWish(t)).length, nWish = tools().filter(isWish).length;
  const total = wish ? nWish : nOwn;
  const budget = tools().filter(isWish).reduce((n, t) => n + (parseFloat(String(t.data.price || '').replace(',', '.')) || 0), 0);
  const ql = q.trim().toLowerCase();
  root.innerHTML = `<div class="page narrow">
    <div class="page-head"><h1 class="h1">Mon matériel</h1><button class="btn primary" id="t-add">${icon('plus')}<span>Ajouter</span></button></div>
    <div class="seg pm-seg tm3"><button data-tm="own" class="${tmode === 'own' ? 'on' : ''}">Outils <small>${nOwn}</small></button><button data-tm="wish" class="${wish ? 'on' : ''}">À acheter <small>${nWish}</small></button><button data-tm="mat" class="${tmode === 'mat' ? 'on' : ''}">Matériaux <small>${materials().length}</small></button></div>
    ${tmode === 'mat' ? '<div id="mat-box"></div>' : ''}
    ${tmode === 'mat' ? '' : `<p class="muted small">${wish ? `Le matériel à acheter prochainement, rangé par catégorie.${budget ? ` Budget estimé : <b>${budget.toLocaleString('fr-FR')} €</b>.` : ''} Une fois acheté, il passe dans « Mon matériel ».` : 'Tout l\'outillage de l\'atelier, rangé par catégorie. Dans chaque projet (onglet Fabrication › Matériel du chantier), cette liste arrive telle quelle : il suffit de cocher ce qu\'il faut.'}</p>
    <div class="toolbar"><div class="searchbox">${icon('search')}<input class="input" id="t-q" placeholder="Rechercher…" value="${esc(q)}"></div></div>`}
    ${tmode === 'mat' ? '' : total ? [...groups].map(([cat, arr]) => {
      const list = ql ? arr.filter((t) => (t.data.name + ' ' + (t.data.notes || '')).toLowerCase().includes(ql)) : arr;
      if (ql && !list.length) return '';
      return `<section class="tcat">
        <div class="tcat-head"><h3>${esc(cat)}</h3><span class="n">${arr.length}</span><span class="grow"></span>
          <button class="icon-btn" data-addcat="${esc(cat)}" aria-label="Ajouter dans ${esc(cat)}">${icon('plus')}</button>
          <button class="icon-btn" data-cat="${esc(cat)}" aria-label="Actions sur la catégorie">${icon('more')}</button></div>
        <div class="tlist">${list.map((t) => `<div class="trow-wrap"><button class="trow" data-tool="${t.id}">${thumb(t)}<span class="trow-t"><span>${esc(t.data.name)}</span>${(() => {
            const meta = wish ? [t.data.price ? t.data.price + ' €' : '', t.data.shop, t.data.notes] : [t.data.brand, t.data.shop, t.data.notes];
            const w = !wish && warranty(t);
            return `${meta.filter(Boolean).length ? `<small>${esc(meta.filter(Boolean).join(' · '))}</small>` : ''}${w || (!wish && t.data.invoice) ? `<span class="tbadges">${w ? `<em class="wbadge ${w.level}">${esc(w.label)}</em>` : ''}${!wish && t.data.invoice ? `<em class="wbadge doc">${icon('receipt', 'tiny')} Facture</em>` : ''}</span>` : ''}`;
          })()}</span></button>
          ${wish ? `${t.data.link ? `<a class="icon-btn dim" href="${esc(t.data.link)}" target="_blank" rel="noopener" aria-label="Voir le produit">${icon('chevron')}</a>` : ''}<button class="btn small bought" data-bought="${t.id}">${icon('check')}<span>Acheté</span></button>` : ''}</div>`).join('')}</div>
      </section>`;
    }).join('') : `<div class="empty-card"><p>${wish ? 'Rien à acheter pour l\'instant.' : 'Aucun outil pour l\'instant.'}</p><button class="btn primary" id="t-add2">${icon('plus')}<span>${wish ? 'Ajouter un achat prévu' : 'Ajouter un outil'}</span></button></div>`}
  </div>`;
  hydrateImages(root);
  if (tmode === 'mat') renderMaterials($('#mat-box'), () => viewTools(root));
  $('#t-add').onclick = () => (tmode === 'mat' ? materialForm() : toolForm(null, null, wish));
  $('#t-add2')?.addEventListener('click', () => toolForm(null, null, wish));
  $$('[data-tm]').forEach((b) => b.onclick = () => { tmode = b.dataset.tm; viewTools(root); });
  $$('[data-addcat]').forEach((b) => b.onclick = () => toolForm(null, b.dataset.addcat, wish));
  $$('[data-tool]').forEach((b) => b.onclick = () => toolForm(store.get(b.dataset.tool)));
  $$('[data-cat]').forEach((b) => b.onclick = () => catActions(b.dataset.cat));
  $$('[data-bought]').forEach((b) => b.onclick = async () => {
    const t = store.get(b.dataset.bought);
    await store.update(t.id, {}, { wish: false, boughtAt: new Date().toISOString(), boughtOn: t.data.boughtOn || new Date().toISOString().slice(0, 10) });
    toast(`« ${t.data.name} » est dans votre matériel. Pensez à joindre la facture.`, { action: 'Facture', ms: 7000, onAction: () => toolForm(store.get(t.id)) });
  });
  const inp = $('#t-q');
  if (inp) inp.oninput = () => { q = inp.value; viewTools(root); const i = $('#t-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
}

function catOptions(current) {
  const cats = [...new Set([...categories(), ...DEFAULT_CATS])];
  return cats.map((c) => `<option ${c === current ? 'selected' : ''}>${esc(c)}</option>`).join('') + '<option value="__new">+ Nouvelle catégorie…</option>';
}

export function toolForm(tool, presetCat, presetWish = false, { prefill = {}, onSave } = {}) {
  const d = tool?.data || { name: '', category: presetCat || categories()[0] || DEFAULT_CATS[0], notes: '', wish: presetWish, ...prefill };
  let photo = d.photo || null;
  sheet({
    title: tool ? (d.wish ? 'Achat prévu' : 'Modifier l\'outil') : (d.wish ? 'Achat prévu' : 'Nouvel outil'),
    body: `<div class="cover-pick tool-pic ${photo ? '' : 'empty'}" id="tf-ph" ${photo ? `data-img="${esc(photo)}"` : ''}><button type="button" class="btn ghost small" id="tf-ph-btn">${icon('camera')}<span>${photo ? 'Changer la photo' : 'Prendre l\'outil en photo'}</span></button></div>
      <label class="field"><span>Nom</span><input class="input" id="tf-name" value="${esc(d.name)}" placeholder="Ex. Visseuse Milwaukee M18"></label>
      <label class="field"><span>Catégorie</span><select class="input" id="tf-cat">${catOptions(d.category)}</select></label>
      <div class="field"><span>Statut</span><div class="seg pm-seg tf-st"><button type="button" data-st="own" class="${!d.wish ? 'on' : ''}">Je l'ai</button><button type="button" data-st="wish" class="${d.wish ? 'on' : ''}">À acheter</button></div></div>
      <label class="field"><span>Marque et modèle (facultatif)</span><input class="input" id="tf-brand" value="${esc(d.brand || '')}" placeholder="Ex. Mirka Deros 650CV"></label>
      <details class="tf-buy" ${d.wish || d.boughtOn || d.shop || d.invoice || d.price || d.link ? 'open' : ''}><summary>${icon('receipt')}<span class="tf-buy-title">${d.wish ? 'Où l\'acheter' : 'Détails de l\'achat'}</span>${icon('down', 'tiny')}</summary>
        <div class="form-2"><label class="field"><span class="tf-l-shop">${d.wish ? 'Magasin ou site' : 'Acheté chez'}</span><input class="input" id="tf-shop" value="${esc(d.shop || '')}" placeholder="Ex. Würth, Amazon, Leroy Merlin"></label>
          <label class="field"><span class="tf-l-price">${d.wish ? 'Prix estimé (€)' : 'Prix payé (€)'}</span><input class="input" id="tf-price" inputmode="decimal" value="${esc(d.price || '')}"></label></div>
        <label class="field"><span>Lien du produit (facultatif)</span><input class="input" id="tf-link" type="url" value="${esc(d.link || '')}" placeholder="https://…"></label>
        <div class="tf-owned" ${d.wish ? 'hidden' : ''}>
          <div class="form-2"><label class="field"><span>Date d'achat</span><input class="input" id="tf-date" type="date" value="${esc(d.boughtOn || '')}"></label>
            <label class="field"><span>Garantie</span><select class="input" id="tf-war">${[['', 'Non renseignée'], ['1', '1 an'], ['2', '2 ans'], ['3', '3 ans'], ['4', '4 ans'], ['5', '5 ans'], ['10', '10 ans']].map(([v, l]) => `<option value="${v}" ${String(d.warrantyYears || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
          <p class="muted small tf-war-end"></p>
          <label class="field"><span>N° de série (facultatif)</span><input class="input" id="tf-serial" value="${esc(d.serial || '')}"></label>
          <div class="field"><span>Facture</span><div class="tf-invoice" id="tf-inv"></div></div>
        </div>
      </details>
      <label class="field"><span>Notes (facultatif)</span><input class="input" id="tf-notes" value="${esc(d.notes || '')}" placeholder="Ex. 2 batteries, lame 48 dents"></label>`,
    actions: `${tool ? `<button class="icon-btn" id="tf-del" aria-label="Supprimer">${icon('trash')}</button><span class="grow"></span>` : ''}<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="tf-ok">${tool ? 'Enregistrer' : 'Ajouter'}</button>`,
    onOpen: (el, api) => {
      const name = el.querySelector('#tf-name'); setTimeout(() => !tool && !photo && name.focus(), 60);
      hydrateImages(el);
      let wishSt = !!d.wish;
      let invoice = d.invoice || null, invoiceName = d.invoiceName || '';
      const drawInv = () => {
        el.querySelector('#tf-inv').innerHTML = invoice
          ? `<button type="button" class="btn ghost small" id="inv-open">${icon('receipt')}<span>Voir la facture</span></button><button type="button" class="btn ghost small" id="inv-add">${icon('restore')}<span>Remplacer</span></button><button type="button" class="icon-btn dim" id="inv-x" aria-label="Retirer">${icon('close')}</button>`
          : `<button type="button" class="btn ghost small" id="inv-add">${icon('camera')}<span>Photo ou PDF de la facture</span></button>`;
        el.querySelector('#inv-add').onclick = async () => {
          const mode = await menu('Facture', [{ label: 'Prendre en photo', icon: 'camera', value: 'cam' }, { label: 'Choisir une photo ou un PDF', icon: 'receipt', value: 'file' }]);
          if (!mode) return;
          const [f] = await pickFiles({ accept: mode === 'cam' ? 'image/*' : 'image/*,application/pdf', capture: mode === 'cam' });
          if (!f) return;
          invoice = await saveImage(f); invoiceName = f.name || 'facture'; drawInv(); toast('Facture jointe');
        };
        el.querySelector('#inv-open')?.addEventListener('click', async () => { const u = await imageUrl(invoice); if (u) window.open(u, '_blank'); else toast('Facture disponible une fois connecté'); });
        el.querySelector('#inv-x')?.addEventListener('click', () => { invoice = null; drawInv(); });
      };
      drawInv();
      const drawWar = () => {
        const w = warranty({ data: { boughtOn: el.querySelector('#tf-date').value, warrantyYears: el.querySelector('#tf-war').value } });
        el.querySelector('.tf-war-end').textContent = w ? (w.days < 0 ? `Garantie terminée le ${w.end.toLocaleDateString('fr-FR')}` : `Garantie jusqu'au ${w.end.toLocaleDateString('fr-FR')}`) : '';
      };
      el.querySelector('#tf-date').onchange = drawWar; el.querySelector('#tf-war').onchange = drawWar; drawWar();
      el.querySelectorAll('[data-st]').forEach((b) => b.onclick = () => {
        wishSt = b.dataset.st === 'wish';
        el.querySelectorAll('[data-st]').forEach((x) => x.classList.toggle('on', x === b));
        el.querySelector('.tf-owned').hidden = wishSt;
        el.querySelector('.tf-buy-title').textContent = wishSt ? 'Où l\'acheter' : 'Détails de l\'achat';
        el.querySelector('.tf-l-shop').textContent = wishSt ? 'Magasin ou site' : 'Acheté chez';
        el.querySelector('.tf-l-price').textContent = wishSt ? 'Prix estimé (€)' : 'Prix payé (€)';
      });
      el.querySelector('#tf-ph-btn').onclick = async () => {
        const mode = await menu('Photo de l\'outil', [{ label: 'Prendre une photo', icon: 'camera', value: 'cam' }, { label: 'Choisir dans la galerie', icon: 'image', value: 'lib' }]);
        if (!mode) return;
        const [f] = await pickFiles({ capture: mode === 'cam' });
        if (!f) return;
        photo = await saveImage(f);
        const box = el.querySelector('#tf-ph'); box.classList.remove('empty'); box.dataset.img = photo; delete box.dataset.loaded; hydrateImages(el);
        box.querySelector('span').textContent = 'Changer la photo';
      };
      const sel = el.querySelector('#tf-cat');
      sel.onchange = async () => {
        if (sel.value !== '__new') return;
        const c = await promptBox('Nouvelle catégorie', { placeholder: 'Ex. Plomberie' });
        if (c) {
          const extra = JSON.parse(localStorage.getItem('toolCats') || '[]'); extra.push(c); localStorage.setItem('toolCats', JSON.stringify([...new Set(extra)]));
          sel.insertAdjacentHTML('afterbegin', `<option>${esc(c)}</option>`); sel.value = c;
        } else sel.value = d.category;
      };
      const save = async (again) => {
        const n = name.value.trim(); if (!n) return name.focus();
        const data = { ...d, name: n, category: sel.value, notes: el.querySelector('#tf-notes').value.trim(), photo, wish: wishSt,
          price: el.querySelector('#tf-price').value.trim(), link: el.querySelector('#tf-link').value.trim(),
          brand: el.querySelector('#tf-brand').value.trim(), shop: el.querySelector('#tf-shop').value.trim(),
          boughtOn: el.querySelector('#tf-date').value, warrantyYears: el.querySelector('#tf-war').value,
          serial: el.querySelector('#tf-serial').value.trim(), invoice, invoiceName };
        if (tool) await store.setData(tool.id, data);
        else await store.create('tool', { data });
        if (again) {
          name.value = ''; el.querySelector('#tf-notes').value = ''; photo = null;
          const box = el.querySelector('#tf-ph'); box.classList.add('empty'); box.classList.remove('has-img'); box.style.backgroundImage = ''; delete box.dataset.img; box.querySelector('span').textContent = 'Prendre l\'outil en photo';
          name.focus(); toast(`« ${n} » ajouté`);
        }
        else { api.close(); onSave?.(); }
      };
      el.querySelector('#tf-ok').onclick = () => save(false);
      name.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); save(!tool); } };
      el.querySelector('#tf-del')?.addEventListener('click', async () => { api.close(); await store.remove(tool.id); toast('Outil supprimé', { action: 'Annuler', onAction: () => store.restore(tool.id) }); });
    },
  });
}

async function catActions(cat) {
  const c = await menu(cat, [
    { label: 'Ajouter un outil ici', icon: 'plus', value: 'add' },
    { label: 'Renommer la catégorie', icon: 'edit', value: 'rename' },
    { label: 'Supprimer la catégorie et ses outils', icon: 'trash', value: 'del', danger: true },
  ]);
  const list = tools().filter((t) => (t.data.category || 'Sans catégorie') === cat);
  if (c === 'add') toolForm(null, cat);
  if (c === 'rename') {
    const n = await promptBox('Renommer la catégorie', { value: cat });
    if (n && n !== cat) { for (const t of list) await store.update(t.id, {}, { category: n }); toast('Catégorie renommée'); }
  }
  if (c === 'del' && await confirmBox(`Supprimer « ${cat} » et ses ${list.length} outil(s) ? Ils iront à la corbeille.`, { ok: 'Supprimer', danger: true })) {
    for (const t of list) await store.remove(t.id);
  }
}

/* ---------- Choisir des outils pour un chantier ---------- */
// Renvoie [{ category, tools: [{id, name}] }] ; les outils déjà présents sont cochés d'office.
export function pickTools(already = new Set()) {
  const groups = [...byCat(false)].filter(([, arr]) => arr.length);
  return new Promise((resolve) => {
    let done = false;
    const s = sheet({
      title: 'Choisir dans mon matériel', wide: true,
      body: groups.length ? `<p class="muted small">Cochez un bloc entier, ou dépliez-le pour choisir outil par outil.</p>
        <div class="tpick">${groups.map(([cat, arr], gi) => `<div class="tp-group">
          <div class="tp-head"><label class="tp-check"><input type="checkbox" data-g="${gi}" ${arr.every((t) => already.has(t.id)) ? 'checked disabled' : ''}><span>${esc(cat)}</span><small>${arr.length} outil${arr.length > 1 ? 's' : ''}</small></label>
            <button class="dtoggle" data-open-g="${gi}" aria-label="Voir les outils">${icon('down')}</button></div>
          <div class="tp-tools" hidden>${arr.map((t) => `<label class="tp-tool"><input type="checkbox" data-t="${t.id}" data-gi="${gi}" ${already.has(t.id) ? 'checked disabled' : ''}>${thumb(t, 'tthumb small')}<span>${esc(t.data.name)}</span></label>`).join('')}</div>
        </div>`).join('')}</div>`
        : `<div class="empty-card"><p>Votre inventaire est vide.</p><a class="btn primary" href="#/materiel" data-close>Remplir « Mon matériel »</a></div>`,
      actions: groups.length ? `<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="tp-ok">Ajouter à la liste</button>` : '',
      onOpen: (el, api) => {
        hydrateImages(el);
        el.querySelectorAll('[data-open-g]').forEach((b) => b.onclick = () => {
          const box = b.closest('.tp-group').querySelector('.tp-tools'); box.hidden = !box.hidden; b.classList.toggle('open', !box.hidden);
        });
        el.querySelectorAll('[data-g]').forEach((c) => c.onchange = () => {
          el.querySelectorAll(`[data-gi="${c.dataset.g}"]:not(:disabled)`).forEach((t) => { t.checked = c.checked; });
        });
        el.querySelectorAll('[data-t]').forEach((t) => t.onchange = () => {
          const all = [...el.querySelectorAll(`[data-gi="${t.dataset.gi}"]`)];
          const g = el.querySelector(`[data-g="${t.dataset.gi}"]`);
          g.checked = all.every((x) => x.checked); g.indeterminate = !g.checked && all.some((x) => x.checked && !x.disabled);
        });
        el.querySelector('#tp-ok')?.addEventListener('click', () => {
          const out = groups.map(([cat, arr]) => ({ category: cat, tools: arr.filter((t) => { const c = el.querySelector(`[data-t="${t.id}"]`); return c.checked && !c.disabled; }).map((t) => ({ id: t.id, name: t.data.name })) }))
            .filter((g) => g.tools.length);
          done = true; api.close(); resolve(out);
        });
      },
    });
    s.onClose = () => { if (!done) resolve(null); };
  });
}

// Ajoute les outils choisis dans une liste « Matériel à emporter », regroupés par catégorie
export function mergeTools(entries, picked) {
  const out = [...entries];
  for (const g of picked) {
    let at = out.findIndex((e) => e.section && e.text === g.category);
    if (at < 0) { out.push({ id: crypto.randomUUID(), text: g.category, section: true }); at = out.length - 1; }
    let end = at + 1;
    while (end < out.length && !out[end].section) end++;
    const add = g.tools.map((t) => ({ id: crypto.randomUUID(), text: t.name, toolId: t.id, done: false }));
    out.splice(end, 0, ...add);
  }
  return out;
}

/* ---------- Matériel d'un projet : l'inventaire arrive dans le projet ---------- */
// data.tools = { need: [toolId], packed: [toolId] } sur le projet
let pmMode = new Map();
export function projectToolsStat(p) {
  const t = p.data.tools || {}; const need = (t.need || []).filter((id) => store.alive(id));
  return { need: need.length, packed: need.filter((id) => (t.packed || []).includes(id)).length };
}
export function viewProjectTools(root, pid, back) {
  const p = store.alive(pid);
  if (!p) { root.innerHTML = '<div class="page"><div class="empty-card"><p>Projet introuvable.</p></div></div>'; return; }
  const st = p.data.tools || { need: [], packed: [] };
  const need = new Set((st.need || []).filter((id) => store.alive(id)));
  const packed = new Set((st.packed || []).filter((id) => need.has(id)));
  if (!pmMode.has(pid)) pmMode.set(pid, need.size ? 'charger' : 'choisir');
  const mode = pmMode.get(pid);
  const save = (n, pk) => store.update(pid, {}, { tools: { need: [...n], packed: [...pk].filter((id) => n.has(id)) } });
  const groups = [...byCat(false)].filter(([, arr]) => arr.length);
  const shown = mode === 'choisir' ? groups : groups.map(([c, arr]) => [c, arr.filter((t) => need.has(t.id))]).filter(([, arr]) => arr.length);
  const pct = need.size ? Math.round((packed.size / need.size) * 100) : 0;
  const isOn = (t) => (mode === 'choisir' ? need.has(t.id) : packed.has(t.id));

  root.innerHTML = `<div class="page narrow">
    <div class="page-head sub"><a class="icon-btn" href="${back}" aria-label="Retour">${icon('back')}</a>
      <div class="grow"><p class="eyebrow">${esc(p.data.name || '')}</p><h1 class="h1">Matériel du chantier</h1></div></div>
    <div class="seg pm-seg"><button data-m="choisir" class="${mode === 'choisir' ? 'on' : ''}">1. Choisir <small>${need.size}</small></button><button data-m="charger" class="${mode === 'charger' ? 'on' : ''}">2. À charger <small>${packed.size}/${need.size}</small></button></div>
    <p class="muted small pm-hint">${mode === 'choisir' ? 'Cochez ce dont ce chantier a besoin : une catégorie entière ou outil par outil.' : 'Cochez au fur et à mesure du chargement. Ce qui reste décoché, c\'est ce qui manque.'}</p>
    ${mode === 'charger' && need.size ? `<div class="prog-card"><div class="prog-top"><span class="tag">Chargé</span><b class="pct">${pct} %</b></div>${bar(pct, 'big')}<div class="prog-bot"><span>${need.size - packed.size ? `Il manque <b>${need.size - packed.size}</b> outil${need.size - packed.size > 1 ? 's' : ''}` : '<b>Tout est chargé !</b>'}</span></div></div>` : ''}
    ${shown.length ? shown.map(([cat, arr]) => {
      const all = arr.every(isOn); const some = arr.some(isOn);
      return `<section class="pm-cat">
        <div class="pm-head"><button class="check block ${all ? 'on' : some ? 'some' : ''}" data-cat="${esc(cat)}" aria-label="Tout le bloc">${icon(all || !some ? 'check' : 'minus')}</button><h3>${esc(cat)}</h3><span class="bcount">${arr.filter(isOn).length}/${arr.length}</span></div>
        ${arr.map((t) => `<button class="pm-tool ${isOn(t) ? 'on' : ''}" data-t="${t.id}"><span class="check ${isOn(t) ? 'on' : ''}">${icon('check')}</span>${thumb(t, 'tthumb small')}<span class="pm-name">${esc(t.data.name)}</span></button>`).join('')}
      </section>`;
    }).join('') : mode === 'charger' ? `<div class="empty-card"><p>Aucun outil choisi pour ce chantier.</p><button class="btn primary" data-m="choisir">Choisir le matériel</button></div>`
      : `<div class="empty-card"><p>Votre inventaire est vide.</p></div>`}
    <button class="btn ghost new-line" id="pm-add">${icon('plus')}<span>Outil qui n'est pas dans la liste</span></button>
    ${mode === 'choisir' && need.size ? `<button class="btn primary big pm-next" data-m="charger">${icon('chevron')}<span>Passer au chargement (${need.size})</span></button>` : ''}
  </div>`;
  hydrateImages(root);
  $$('[data-m]', root).forEach((b) => b.onclick = () => { pmMode.set(pid, b.dataset.m); viewProjectTools(root, pid, back); });
  $$('[data-t]', root).forEach((b) => b.onclick = () => {
    const id = b.dataset.t;
    if (mode === 'choisir') { need.has(id) ? need.delete(id) : need.add(id); } else { packed.has(id) ? packed.delete(id) : packed.add(id); }
    if (navigator.vibrate) navigator.vibrate(10);
    save(need, packed);
  });
  $$('[data-cat]', root).forEach((b) => b.onclick = () => {
    const arr = (shown.find(([c]) => c === b.dataset.cat) || [, []])[1];
    const target = mode === 'choisir' ? need : packed;
    const all = arr.every((t) => target.has(t.id));
    arr.forEach((t) => (all ? target.delete(t.id) : target.add(t.id)));
    if (navigator.vibrate) navigator.vibrate(18);
    save(need, packed);
  });
  $('#pm-add', root).onclick = async () => {
    const name = await promptBox('Nouvel outil', { placeholder: 'Ex. Raboteuse' });
    if (!name) return;
    const cat = await menu('Catégorie', [...new Set([...categories(), ...DEFAULT_CATS])].map((c) => ({ label: c, icon: 'folder', value: c })));
    const t = await store.create('tool', { data: { name, category: cat || 'Sans catégorie', notes: '' } });
    need.add(t.id); await save(need, packed);
    toast(`« ${name} » ajouté au chantier et à « Mon matériel »`);
  };
}
