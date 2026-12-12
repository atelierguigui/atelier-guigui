// « Mon matériel » : inventaire des outils par catégorie, et choix des outils pour un chantier.
import { store, saveImage } from './store.js';
import { esc, icon, $, $$, sheet, menu, promptBox, confirmBox, toast, pickFiles } from './ui.js';
import { hydrateImages } from './model.js';

const thumb = (t, cls = 'tthumb') => `<span class="${cls}" ${t.data.photo ? `data-img="${esc(t.data.photo)}"` : ''}>${t.data.photo ? '' : icon('tool')}</span>`;

export const DEFAULT_CATS = ['Base menuiserie', 'Électroportatif', 'Mesure et traçage', 'Maçonnerie', 'Finition', 'Sécurité'];

export const tools = () => store.byKind('tool').sort((a, b) => a.position - b.position || a.data.name.localeCompare(b.data.name));
export function categories() {
  const used = [...new Set(tools().map((t) => t.data.category || 'Sans catégorie'))];
  const order = [...DEFAULT_CATS, ...JSON.parse(localStorage.getItem('toolCats') || '[]')];
  return [...new Set([...order.filter((c) => used.includes(c)), ...used.sort((a, b) => a.localeCompare(b))])];
}
const byCat = () => {
  const m = new Map(categories().map((c) => [c, []]));
  tools().forEach((t) => m.get(t.data.category || 'Sans catégorie')?.push(t));
  return m;
};

/* ---------- Écran « Mon matériel » ---------- */
let q = '';
export function viewTools(root) {
  const groups = byCat();
  const total = tools().length;
  const ql = q.trim().toLowerCase();
  root.innerHTML = `<div class="page narrow">
    <div class="page-head"><h1 class="h1">Mon matériel</h1><button class="btn primary" id="t-add">${icon('plus')}<span>Ajouter</span></button></div>
    <p class="muted small">Tout l'outillage de l'atelier, rangé par catégorie. Pour un chantier, créez une liste « Matériel à emporter » et piochez ici des blocs entiers ou des outils un par un.</p>
    <div class="toolbar"><div class="searchbox">${icon('search')}<input class="input" id="t-q" placeholder="Rechercher un outil…" value="${esc(q)}"></div></div>
    ${total ? [...groups].map(([cat, arr]) => {
      const list = ql ? arr.filter((t) => (t.data.name + ' ' + (t.data.notes || '')).toLowerCase().includes(ql)) : arr;
      if (ql && !list.length) return '';
      return `<section class="tcat">
        <div class="tcat-head"><h3>${esc(cat)}</h3><span class="n">${arr.length}</span><span class="grow"></span>
          <button class="icon-btn" data-addcat="${esc(cat)}" aria-label="Ajouter dans ${esc(cat)}">${icon('plus')}</button>
          <button class="icon-btn" data-cat="${esc(cat)}" aria-label="Actions sur la catégorie">${icon('more')}</button></div>
        <div class="tlist">${list.map((t) => `<button class="trow" data-tool="${t.id}">${thumb(t)}<span class="trow-t"><span>${esc(t.data.name)}</span>${t.data.notes ? `<small>${esc(t.data.notes)}</small>` : ''}</span></button>`).join('') || '<p class="muted small">Aucun outil.</p>'}</div>
      </section>`;
    }).join('') : `<div class="empty-card"><p>Aucun outil pour l'instant.</p><button class="btn primary" id="t-add2">${icon('plus')}<span>Ajouter un outil</span></button></div>`}
  </div>`;
  hydrateImages(root);
  $('#t-add').onclick = () => toolForm();
  $('#t-add2')?.addEventListener('click', () => toolForm());
  $$('[data-addcat]').forEach((b) => b.onclick = () => toolForm(null, b.dataset.addcat));
  $$('[data-tool]').forEach((b) => b.onclick = () => toolForm(store.get(b.dataset.tool)));
  $$('[data-cat]').forEach((b) => b.onclick = () => catActions(b.dataset.cat));
  const inp = $('#t-q');
  inp.oninput = () => { q = inp.value; viewTools(root); const i = $('#t-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
}

function catOptions(current) {
  const cats = [...new Set([...categories(), ...DEFAULT_CATS])];
  return cats.map((c) => `<option ${c === current ? 'selected' : ''}>${esc(c)}</option>`).join('') + '<option value="__new">+ Nouvelle catégorie…</option>';
}

export function toolForm(tool, presetCat) {
  const d = tool?.data || { name: '', category: presetCat || categories()[0] || DEFAULT_CATS[0], notes: '' };
  let photo = d.photo || null;
  sheet({
    title: tool ? 'Modifier l\'outil' : 'Nouvel outil',
    body: `<div class="cover-pick tool-pic ${photo ? '' : 'empty'}" id="tf-ph" ${photo ? `data-img="${esc(photo)}"` : ''}><button type="button" class="btn ghost small" id="tf-ph-btn">${icon('camera')}<span>${photo ? 'Changer la photo' : 'Prendre l\'outil en photo'}</span></button></div>
      <label class="field"><span>Nom</span><input class="input" id="tf-name" value="${esc(d.name)}" placeholder="Ex. Visseuse Milwaukee M18"></label>
      <label class="field"><span>Catégorie</span><select class="input" id="tf-cat">${catOptions(d.category)}</select></label>
      <label class="field"><span>Notes (facultatif)</span><input class="input" id="tf-notes" value="${esc(d.notes || '')}" placeholder="Ex. 2 batteries, lame 48 dents"></label>`,
    actions: `${tool ? `<button class="icon-btn" id="tf-del" aria-label="Supprimer">${icon('trash')}</button><span class="grow"></span>` : ''}<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="tf-ok">${tool ? 'Enregistrer' : 'Ajouter'}</button>`,
    onOpen: (el, api) => {
      const name = el.querySelector('#tf-name'); setTimeout(() => !tool && !photo && name.focus(), 60);
      hydrateImages(el);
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
        const data = { ...d, name: n, category: sel.value, notes: el.querySelector('#tf-notes').value.trim(), photo };
        if (tool) await store.setData(tool.id, data);
        else await store.create('tool', { data });
        if (again) {
          name.value = ''; el.querySelector('#tf-notes').value = ''; photo = null;
          const box = el.querySelector('#tf-ph'); box.classList.add('empty'); box.classList.remove('has-img'); box.style.backgroundImage = ''; delete box.dataset.img; box.querySelector('span').textContent = 'Prendre l\'outil en photo';
          name.focus(); toast(`« ${n} » ajouté`);
        }
        else api.close();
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
  const groups = [...byCat()].filter(([, arr]) => arr.length);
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
