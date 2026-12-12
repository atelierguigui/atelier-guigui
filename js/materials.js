// « Matériaux » : idées et repérages (bois, panneaux, revêtements, quincaillerie…) ;
// ceux marqués « À acheter » vont dans les Courses.
import { store, saveImage } from './store.js';
import { esc, icon, $$, sheet, menu, promptBox, toast, pickFiles } from './ui.js';
import { hydrateImages } from './model.js';

export const MAT_CATS = ['Bois massif', 'Panneaux', 'Revêtements', 'Quincaillerie', 'Finitions', 'Divers'];
export const MAT_STATUS = [
  { v: 'idee', label: 'Idée' },
  { v: 'acheter', label: 'À acheter' },
  { v: 'commande', label: 'Commandé' },
  { v: 'dispo', label: 'Disponible' },
];
const stLabel = (v) => MAT_STATUS.find((s) => s.v === v)?.label || 'Idée';
export const materials = () => store.byKind('material').sort((a, b) => b.created_at.localeCompare(a.created_at));
const matCats = () => [...new Set([...MAT_CATS.filter((c) => materials().some((m) => m.data.category === c)), ...materials().map((m) => m.data.category).filter(Boolean)])];

let mfilter = 'tout';
export function renderMaterials(box, rerender) {
  let list = materials();
  if (mfilter !== 'tout') list = list.filter((m) => (m.data.status || 'idee') === mfilter);
  const groups = new Map();
  list.forEach((m) => { const c = m.data.category || 'Divers'; if (!groups.has(c)) groups.set(c, []); groups.get(c).push(m); });
  box.innerHTML = `<p class="muted small">Les matériaux repérés ou à prévoir : bois, panneaux, carrelage, quincaillerie… Ceux marqués « À acheter » vont dans les Courses.</p>
    <div class="chips">${[['tout', 'Tout'], ...MAT_STATUS.map((s) => [s.v, s.label])].map(([v, l]) => `<button class="chip-btn ${mfilter === v ? 'on' : ''}" data-mf="${v}">${l}</button>`).join('')}</div>
    ${list.length ? [...groups].map(([cat, arr]) => `<section class="tcat"><div class="tcat-head"><h3>${esc(cat)}</h3><span class="n">${arr.length}</span><span class="grow"></span></div>
      <div class="mgrid">${arr.map((m) => `<button class="mcard" data-mat="${m.id}">
        <span class="mcard-img" ${m.data.photo ? `data-img="${esc(m.data.photo)}"` : ''}>${m.data.photo ? '' : icon('material')}</span>
        <span class="mcard-b"><b>${esc(m.data.name)}</b><small>${esc([m.data.supplier, m.data.price ? m.data.price + ' €' : ''].filter(Boolean).join(' · '))}</small>
        <em class="mst st-${m.data.status || 'idee'}">${stLabel(m.data.status)}</em></span></button>`).join('')}</div></section>`).join('')
      : `<div class="empty-card"><p>${mfilter === 'tout' ? 'Aucun matériau pour l\'instant. Prenez en photo ce qui vous plaît en magasin ou sur un chantier.' : 'Rien dans cette catégorie.'}</p></div>`}`;
  hydrateImages(box);
  $$('[data-mf]', box).forEach((b) => b.onclick = () => { mfilter = b.dataset.mf; rerender(); });
  $$('[data-mat]', box).forEach((b) => b.onclick = () => materialForm(store.get(b.dataset.mat)));
}

export function materialForm(mat, { prefill = {}, onSave } = {}) {
  const d = mat?.data || { name: '', category: MAT_CATS[0], status: 'idee', supplier: '', price: '', qty: '', link: '', notes: '', photo: null, ...prefill };
  let photo = d.photo || null, status = d.status || 'idee';
  const cats = [...new Set([...MAT_CATS, ...matCats()])];
  sheet({
    title: mat ? 'Matériau' : 'Nouveau matériau',
    body: `<div class="cover-pick tool-pic ${photo ? '' : 'empty'}" id="mf-ph" ${photo ? `data-img="${esc(photo)}"` : ''}><button type="button" class="btn ghost small" id="mf-ph-btn">${icon('camera')}<span>${photo ? 'Changer la photo' : 'Ajouter une photo'}</span></button></div>
      <label class="field"><span>Nom</span><input class="input" id="mf-name" value="${esc(d.name)}" placeholder="Ex. Contreplaqué bouleau 18 mm"></label>
      <label class="field"><span>Catégorie</span><select class="input" id="mf-cat">${cats.map((c) => `<option ${c === d.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}<option value="__new">+ Nouvelle catégorie…</option></select></label>
      <div class="field"><span>Statut</span><div class="seg pctseg mst-seg">${MAT_STATUS.map((s) => `<button type="button" data-ms="${s.v}" class="${s.v === status ? 'on' : ''}">${s.label}</button>`).join('')}</div></div>
      <div class="form-2"><label class="field"><span>Fournisseur</span><input class="input" id="mf-sup" value="${esc(d.supplier || '')}" placeholder="Ex. Brico Dépôt"></label>
        <label class="field"><span>Prix (€)</span><input class="input" id="mf-price" inputmode="decimal" value="${esc(d.price || '')}"></label></div>
      <div class="form-2"><label class="field"><span>Quantité</span><input class="input" id="mf-qty" value="${esc(d.qty || '')}" placeholder="Ex. 3 plaques"></label>
        <label class="field"><span>Lien</span><input class="input" id="mf-link" type="url" value="${esc(d.link || '')}" placeholder="https://…"></label></div>
      <label class="field"><span>Notes</span><textarea class="input" id="mf-notes" rows="2">${esc(d.notes || '')}</textarea></label>`,
    actions: `${mat ? `<button class="icon-btn" id="mf-del" aria-label="Supprimer">${icon('trash')}</button><span class="grow"></span>` : ''}<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="mf-ok">${mat ? 'Enregistrer' : 'Ajouter'}</button>`,
    onOpen: (el, api) => {
      hydrateImages(el);
      el.querySelectorAll('[data-ms]').forEach((b) => b.onclick = () => { status = b.dataset.ms; el.querySelectorAll('[data-ms]').forEach((x) => x.classList.toggle('on', x === b)); });
      el.querySelector('#mf-ph-btn').onclick = async () => {
        const mode = await menu('Photo', [{ label: 'Prendre une photo', icon: 'camera', value: 'cam' }, { label: 'Choisir dans la galerie', icon: 'image', value: 'lib' }]);
        if (!mode) return;
        const [f] = await pickFiles({ capture: mode === 'cam' }); if (!f) return;
        photo = await saveImage(f);
        const box = el.querySelector('#mf-ph'); box.classList.remove('empty'); box.dataset.img = photo; delete box.dataset.loaded; hydrateImages(el);
      };
      const sel = el.querySelector('#mf-cat');
      sel.onchange = async () => { if (sel.value === '__new') { const c = await promptBox('Nouvelle catégorie', { placeholder: 'Ex. Carrelage' }); if (c) { sel.insertAdjacentHTML('afterbegin', `<option>${esc(c)}</option>`); sel.value = c; } else sel.value = d.category; } };
      el.querySelector('#mf-ok').onclick = async () => {
        const name = el.querySelector('#mf-name').value.trim(); if (!name) return el.querySelector('#mf-name').focus();
        const data = { ...d, name, category: sel.value, status, photo, supplier: el.querySelector('#mf-sup').value.trim(), price: el.querySelector('#mf-price').value.trim(),
          qty: el.querySelector('#mf-qty').value.trim(), link: el.querySelector('#mf-link').value.trim(), notes: el.querySelector('#mf-notes').value.trim() };
        if (mat) await store.setData(mat.id, data); else await store.create('material', { data });
        api.close();
        toast(status === 'acheter' ? 'Matériau ajouté aux Courses' : mat ? 'Matériau enregistré' : 'Matériau ajouté');
        onSave?.();
      };
      el.querySelector('#mf-del')?.addEventListener('click', async () => { api.close(); await store.remove(mat.id); toast('Matériau supprimé', { action: 'Annuler', onAction: () => store.restore(mat.id) }); });
    },
  });
}
