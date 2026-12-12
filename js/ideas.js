// Idées et inspirations : galerie de photos, liens et notes, rangées par catégorie, rattachables à un projet.
import { store, saveImage } from './store.js';
import { esc, icon, $, $$, toast, sheet, menu, promptBox, pickFiles } from './ui.js';
import { itemTitle, hydrateImages } from './model.js';

export const IDEA_CATS = ['Meubles', 'Cuisines', 'Escaliers', 'Assemblages', 'Finitions', 'Rangements', 'Extérieur', 'Astuces atelier'];
const ideas = () => store.byKind('idea').filter((i) => !store.get(i.project_id)?.data?.isTemplate);
const ideaCats = () => [...new Set([...IDEA_CATS, ...ideas().map((i) => i.data.category).filter(Boolean)])];
const realProjects = () => store.byKind('project').filter((p) => !p.data.isTemplate && p.data.status !== 'archive').sort((a, b) => itemTitle(a).localeCompare(itemTitle(b)));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

export async function addIdea(target = {}) {
  const mode = await menu('Nouvelle idée', [
    { label: 'Prendre une photo', icon: 'camera', value: 'cam' },
    { label: 'Choisir des photos', icon: 'image', value: 'lib' },
    { label: 'Coller un lien (Pinterest, Instagram, site…)', icon: 'link', value: 'link' },
    { label: 'Écrire une idée', icon: 'note', value: 'text' }]);
  if (!mode) return;
  if (mode === 'cam' || mode === 'lib') {
    const files = await pickFiles({ capture: mode === 'cam', multiple: mode === 'lib' });
    if (!files.length) return;
    if (files.length > 1) {
      const category = await pickCategory(); if (category === null) return;
      for (const f of files) await store.create('idea', { project_id: target.project_id || null, data: { title: '', photo: await saveImage(f), category, link: '', notes: '' } });
      toast(`${files.length} idées ajoutées`); return;
    }
    return ideaForm(null, { project_id: target.project_id, prefill: { photo: await saveImage(files[0]) } });
  }
  if (mode === 'link') {
    let clip = ''; try { clip = await navigator.clipboard.readText(); } catch {}
    const url = await promptBox('Lien de l\'idée', { value: /^https?:\/\//.test(clip) ? clip : '', placeholder: 'https://…', ok: 'Continuer' });
    if (!url) return;
    return ideaForm(null, { project_id: target.project_id, prefill: { link: /^https?:\/\//.test(url) ? url : 'https://' + url } });
  }
  ideaForm(null, { project_id: target.project_id });
}
function pickCategory() {
  return menu('Catégorie', [...ideaCats().map((c) => ({ label: c, icon: 'idea', value: c })), { label: 'Sans catégorie', icon: 'close', value: '' }]).then((v) => (v === undefined || v === null ? null : v));
}

export function ideaForm(it, { project_id = null, prefill = {}, onSave } = {}) {
  const d = it?.data || { title: '', photo: null, link: '', notes: '', category: '', ...prefill };
  let photo = d.photo || null;
  const pid = it ? it.project_id : project_id || null;
  sheet({
    title: it ? 'Idée' : 'Nouvelle idée',
    body: `<div class="cover-pick tool-pic ${photo ? '' : 'empty'}" id="if-ph" ${photo ? `data-img="${esc(photo)}"` : ''}><button type="button" class="btn ghost small" id="if-ph-btn">${icon('camera')}<span>${photo ? 'Changer la photo' : 'Ajouter une photo'}</span></button></div>
      <label class="field"><span>Titre</span><input class="input" id="if-title" value="${esc(d.title || '')}" placeholder="Ex. Tiroirs à queue d'aronde"></label>
      <div class="form-2"><label class="field"><span>Catégorie</span><select class="input" id="if-cat"><option value="">Sans catégorie</option>${ideaCats().map((c) => `<option ${c === d.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}<option value="__new">+ Nouvelle catégorie…</option></select></label>
        <label class="field"><span>Projet (facultatif)</span><select class="input" id="if-proj"><option value="">Aucun</option>${realProjects().map((p) => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>${esc(itemTitle(p))}</option>`).join('')}</select></label></div>
      <label class="field"><span>Lien</span><input class="input" id="if-link" type="url" value="${esc(d.link || '')}" placeholder="https://…"></label>
      ${d.link ? `<a class="lnk" href="${esc(d.link)}" target="_blank" rel="noopener">${icon('link', 'tiny')}<span>Ouvrir ${esc(host(d.link))}</span>${icon('chevron', 'tiny')}</a>` : ''}
      <label class="field"><span>Notes</span><textarea class="input" id="if-notes" rows="3" placeholder="Ce qui plaît, dimensions, essence de bois…">${esc(d.notes || '')}</textarea></label>`,
    actions: `${it ? `<button class="icon-btn" id="if-del" aria-label="Supprimer">${icon('trash')}</button><span class="grow"></span>` : ''}<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="if-ok">${it ? 'Enregistrer' : 'Ajouter'}</button>`,
    onOpen: (el, api) => {
      hydrateImages(el);
      el.querySelector('#if-ph-btn').onclick = async () => {
        const mode = await menu('Photo', [{ label: 'Prendre une photo', icon: 'camera', value: 'cam' }, { label: 'Choisir dans la galerie', icon: 'image', value: 'lib' }]);
        if (!mode) return;
        const [f] = await pickFiles({ capture: mode === 'cam' }); if (!f) return;
        photo = await saveImage(f);
        const box = el.querySelector('#if-ph'); box.classList.remove('empty'); box.dataset.img = photo; delete box.dataset.loaded; hydrateImages(el);
      };
      const sel = el.querySelector('#if-cat');
      sel.onchange = async () => { if (sel.value === '__new') { const c = await promptBox('Nouvelle catégorie', { placeholder: 'Ex. Portes' }); if (c) { sel.insertAdjacentHTML('afterbegin', `<option>${esc(c)}</option>`); sel.value = c; } else sel.value = d.category || ''; } };
      el.querySelector('#if-ok').onclick = async () => {
        const data = { ...d, photo, title: el.querySelector('#if-title').value.trim(), category: sel.value, link: el.querySelector('#if-link').value.trim(), notes: el.querySelector('#if-notes').value.trim() };
        if (!data.title && !data.photo && !data.link && !data.notes) return el.querySelector('#if-title').focus();
        const project_id = el.querySelector('#if-proj').value || null;
        if (it) { await store.setData(it.id, data); if (project_id !== it.project_id) await store.update(it.id, { project_id, parent_id: null }); }
        else await store.create('idea', { project_id, data });
        api.close(); toast(it ? 'Idée enregistrée' : 'Idée ajoutée'); onSave?.();
      };
      el.querySelector('#if-del')?.addEventListener('click', async () => { api.close(); await store.remove(it.id); toast('Idée supprimée', { action: 'Annuler', onAction: () => store.restore(it.id) }); onSave?.(); });
    },
  });
}
export const ideaTitle = (i) => i.data.title || (i.data.link ? host(i.data.link) : i.data.notes ? i.data.notes.slice(0, 60) : 'Idée');

let icat = '';
export function viewIdeas(root, query = '') {
  const pf = new URLSearchParams(query).get('p') || '';
  const draw = () => {
    let list = ideas();
    if (pf) list = list.filter((i) => i.project_id === pf);
    const cats = [...new Set(list.map((i) => i.data.category || ''))];
    if (icat && icat !== '__none' && !cats.includes(icat)) icat = '';
    const shown = (icat === '__none' ? list.filter((i) => !i.data.category) : icat ? list.filter((i) => i.data.category === icat) : list).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const proj = pf ? store.get(pf) : null;
    root.innerHTML = `<div class="page">
      <div class="page-head ${proj ? 'sub' : ''}">${proj ? `<a class="icon-btn" href="#/p/${pf}" aria-label="Retour">${icon('back')}</a>` : ''}<h1 class="h1 grow">Idées</h1><button class="btn primary" id="id-add">${icon('plus')}<span>Idée</span></button></div>
      <p class="muted small">Inspirations, photos repérées, liens, astuces${proj ? ' · ' + esc(itemTitle(proj)) : ''}.</p>
      ${cats.length > 1 ? `<div class="chips"><button class="chip-btn ${!icat ? 'on' : ''}" data-ic="">Tout <span class="n">${list.length}</span></button>${cats.filter(Boolean).sort().map((c) => `<button class="chip-btn ${icat === c ? 'on' : ''}" data-ic="${esc(c)}">${esc(c)}</button>`).join('')}${cats.includes('') ? `<button class="chip-btn ${icat === '__none' ? 'on' : ''}" data-ic="__none">Sans catégorie</button>` : ''}</div>` : ''}
      ${shown.length ? `<div class="igrid">${shown.map((i) => `<button class="icard" data-idea="${i.id}">
        ${i.data.photo ? `<span class="icard-img" data-img="${esc(i.data.photo)}"></span>` : i.data.link ? `<span class="icard-link">${icon('link')}<b>${esc(host(i.data.link))}</b></span>` : `<span class="icard-txt">${esc((i.data.notes || '').slice(0, 140))}</span>`}
        <span class="icard-b">${i.data.title || i.data.photo || i.data.link ? `<b>${esc(ideaTitle(i))}</b>` : ''}${i.data.category || i.project_id ? `<small>${esc([i.data.category, i.project_id ? itemTitle(store.get(i.project_id)) : ''].filter(Boolean).join(' · '))}</small>` : ''}</span></button>`).join('')}</div>`
        : `<button class="empty-card add-empty" id="id-add2">${icon('idea')}<p>Aucune idée pour l'instant.<br>Photo, lien Pinterest ou Instagram, ou simple note.</p></button>`}
    </div>`;
    hydrateImages(root);
    const add = () => addIdea({ project_id: pf || null });
    $('#id-add').onclick = add; $('#id-add2')?.addEventListener('click', add);
    $$('[data-ic]').forEach((b) => b.onclick = () => { icat = b.dataset.ic; draw(); });
    $$('[data-idea]').forEach((b) => b.onclick = () => ideaForm(store.get(b.dataset.idea), { onSave: draw }));
  };
  draw();
}
