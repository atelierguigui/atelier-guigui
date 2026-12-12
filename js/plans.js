// « Mes plans » : PDF et images, déposés en vrac puis rangés, avec plusieurs versions et des annotations.
import { store, saveImage, imageUrl } from './store.js';
import { esc, icon, $, $$, toast, menu, promptBox, confirmBox, pickFiles, fdate, sheet } from './ui.js';
import { itemTitle, placeLabel, pickDestination, pathOf, routeOf, itemRow, hydrateImages } from './model.js';

/* ---------- PDF (chargé seulement quand on en a besoin) ---------- */
let pdfjsP;
function pdfjs() {
  return pdfjsP ||= import('./vendor/pdf.min.js').then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.js', import.meta.url).href;
    return m;
  });
}
async function openPdf(src) {
  const lib = await pdfjs();
  const data = src instanceof Blob ? new Uint8Array(await src.arrayBuffer()) : null;
  return lib.getDocument(data ? { data } : { url: src }).promise;
}
async function renderPage(doc, n, width) {
  const page = await doc.getPage(n);
  const v1 = page.getViewport({ scale: 1 });
  const scale = width / v1.width;
  const vp = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return c;
}
export const isPdf = (v) => v?.type === 'application/pdf' || /\.pdf$/i.test(v?.name || '');

export async function thumbFor(file) {
  try {
    if (file.type === 'application/pdf') {
      const doc = await openPdf(file); const c = await renderPage(doc, 1, 480);
      return { thumb: c.toDataURL('image/jpeg', 0.7), pages: doc.numPages };
    }
    const bmp = await createImageBitmap(file);
    const s = 480 / Math.max(bmp.width, bmp.height); const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return { thumb: c.toDataURL('image/jpeg', 0.7), pages: 1 };
  } catch { return { thumb: null, pages: 1 }; }
}
async function makeVersion(file, note = '') {
  const { thumb, pages } = await thumbFor(file);
  const path = await saveImage(file);
  return { id: crypto.randomUUID(), path, type: file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : 'image/jpeg'), name: file.name || 'plan', at: new Date().toISOString(), note, thumb, pages };
}
export const currentVersion = (plan) => {
  const vs = plan.data.versions || [];
  return vs.find((v) => v.id === plan.data.current) || vs[vs.length - 1];
};

/* ---------- Import ---------- */
export async function addPlans(target, inbox) {
  const files = await pickFiles({ accept: 'application/pdf,image/*', multiple: true });
  if (!files.length) return;
  toast(files.length > 1 ? `Import de ${files.length} plans…` : 'Import du plan…');
  let last;
  for (const f of files) {
    const v = await makeVersion(f);
    last = await store.create('plan', { ...target, data: { name: (f.name || 'Plan').replace(/\.[a-z0-9]+$/i, ''), versions: [v], current: v.id, inbox, ...(target.project_id && !target.parent_id ? { section: 'conception' } : {}) } });
  }
  toast(files.length > 1 ? `${files.length} plans importés` : 'Plan importé');
  if (files.length === 1 && last) location.hash = '#/plan/' + last.id;
}

/* ---------- Bibliothèque ---------- */
export function viewPlans(root) {
  const plans = store.byKind('plan').filter((p) => !store.get(p.project_id)?.data?.isTemplate);
  const groups = new Map();
  plans.sort((a, b) => b.updated_at.localeCompare(a.updated_at)).forEach((p) => {
    const k = p.project_id ? itemTitle(store.get(p.project_id)) : 'À classer';
    if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p);
  });
  root.innerHTML = `<div class="page">
    <div class="page-head"><h1 class="h1">Mes plans</h1><button class="btn primary" id="pl-add">${icon('plus')}<span>Importer</span></button></div>
    <p class="muted small">Tous les plans (PDF, images, photos de plans papier) de tous les projets. Déposez-les en vrac, rangez-les ensuite.</p>
    ${plans.length ? [...groups].map(([k, arr]) => `<h3 class="group-title">${esc(k)} <span class="n">${arr.length}</span></h3>
      <div class="plgrid">${arr.map(planCard).join('')}</div>`).join('')
      : `<div class="empty-card"><p>Aucun plan pour l'instant.</p><button class="btn primary" id="pl-add2">${icon('plus')}<span>Importer un plan</span></button></div>`}
  </div>`;
  $('#pl-add').onclick = () => addPlans({ parent_id: null, project_id: null }, true);
  $('#pl-add2')?.addEventListener('click', () => addPlans({ parent_id: null, project_id: null }, true));
}
function planCard(p) {
  const v = currentVersion(p); const n = (p.data.versions || []).length;
  return `<a class="plcard" href="#/plan/${p.id}">
    <span class="plcard-img" style="${v?.thumb ? `background-image:url('${v.thumb}')` : ''}">${v?.thumb ? '' : icon('plan')}${isPdf(v) ? '<em class="pdf-tag">PDF</em>' : ''}</span>
    <span class="plcard-b"><b>${esc(itemTitle(p))}</b><small>${n > 1 ? `Version ${n} · ` : ''}${fdate(v?.at || p.created_at)}</small></span></a>`;
}

/* ---------- Un plan ---------- */
export function renderPlan(root, id, ctx) {
  ctx.setLive(false);
  const draw = () => {
    const p = store.alive(id);
    if (!p) { root.innerHTML = '<div class="page"><div class="empty-card"><p>Ce plan n\'existe plus.</p><a class="btn" href="#/plans">Mes plans</a></div></div>'; return; }
    const vs = p.data.versions || []; const cur = currentVersion(p);
    const path = pathOf(p); const up = path.length ? routeOf(path[path.length - 1]) : '#/plans';
    const notes = store.list((s) => s.kind === 'sketch' && s.data.planId === id);
    root.innerHTML = `<div class="page plan-page">
      <div class="page-head sub"><a class="icon-btn" href="${up}" aria-label="Retour">${icon('back')}</a>
        <div class="grow"><button class="place-btn ${p.project_id ? '' : 'todo-place'}" id="pl-place">${icon(p.project_id ? 'folder' : 'inbox', 'tiny')}<span>${p.project_id ? esc(placeLabel(p)) : 'À classer · Ranger'}</span></button>
          <h1 class="h1 editable" id="pl-name">${esc(itemTitle(p))}</h1></div>
        <button class="icon-btn" id="pl-more" aria-label="Actions">${icon('more')}</button></div>
      <div class="plview" id="plview"><p class="muted center">Chargement du plan…</p></div>
      <div class="plbar">
        <button class="btn small" id="pl-zout" aria-label="Dézoomer">${icon('minus')}</button><span class="plzoom" id="pl-z">100 %</span><button class="btn small" id="pl-zin" aria-label="Zoomer">${icon('plus')}</button>
        <span class="grow"></span>
        <button class="btn small" id="pl-open">${icon('download')}<span>Original</span></button>
        <button class="btn primary small" id="pl-annot">${icon('pencil')}<span>Annoter</span></button>
      </div>
      <section class="block"><div class="block-head"><h2>Versions</h2><button class="btn small" id="pl-newv">${icon('plus')}<span>Nouvelle version</span></button></div>
        <div class="card-list">${vs.slice().reverse().map((v, i) => `<div class="line"><span class="vthumb" style="${v.thumb ? `background-image:url('${v.thumb}')` : ''}"></span>
          <span class="line-main"><b>Version ${vs.length - i}${v.id === cur.id ? ' <em class="vcur">La plus récente</em>' : ''}</b><small>${fdate(v.at)}${v.note ? ' · ' + esc(v.note) : ''}${isPdf(v) ? ` · PDF ${v.pages || 1} p.` : ''}</small></span>
          ${v.id !== cur.id ? `<button class="btn small ghost" data-vuse="${v.id}">Afficher</button>` : ''}<button class="icon-btn dim" data-vmore="${v.id}" aria-label="Actions">${icon('more')}</button></div>`).join('')}</div></section>
      ${notes.length ? `<section class="block"><div class="block-head"><h2>Annotations</h2></div><div class="rows">${notes.map((n) => itemRow(n)).join('')}</div></section>` : ''}
    </div>`;
    showVersion(cur);
    $('#pl-name').onclick = async () => { const v = await promptBox('Nom du plan', { value: itemTitle(p) }); if (v) { await store.update(id, {}, { name: v }); draw(); } };
    $('#pl-place').onclick = async () => { const d = await pickDestination(p); if (d) { await store.move(id, d); toast('Plan rangé'); } draw(); };
    $('#pl-more').onclick = async () => {
      const c = await menu(itemTitle(p), [
        { label: 'Renommer', icon: 'edit', value: 'ren' }, { label: 'Ranger / déplacer', icon: 'move', value: 'move' },
        { label: 'Mettre à la corbeille', icon: 'trash', value: 'del', danger: true }]);
      if (c === 'ren') $('#pl-name').click();
      if (c === 'move') $('#pl-place').click();
      if (c === 'del') { await store.remove(id); toast('Plan mis à la corbeille', { action: 'Annuler', onAction: () => store.restore(id) }); location.hash = up; }
    };
    $('#pl-newv').onclick = async () => {
      const [f] = await pickFiles({ accept: 'application/pdf,image/*' }); if (!f) return;
      const note = await promptBox('Note sur cette version (facultatif)', { placeholder: 'Ex. Modif. client, hauteur 2,30 m', ok: 'Ajouter' }) || '';
      const v = await makeVersion(f, note);
      await store.update(id, {}, { versions: [...vs, v], current: v.id });
      toast('Nouvelle version ajoutée'); draw();
    };
    $$('[data-vuse]').forEach((b) => b.onclick = () => showVersion(vs.find((v) => v.id === b.dataset.vuse)));
    $$('[data-vmore]').forEach((b) => b.onclick = async () => {
      const v = vs.find((x) => x.id === b.dataset.vmore);
      const c = await menu('Version du ' + fdate(v.at), [
        v.id !== p.data.current && { label: 'En faire la version actuelle', icon: 'check', value: 'cur' },
        { label: 'Télécharger l\'original', icon: 'download', value: 'dl' },
        vs.length > 1 && { label: 'Supprimer cette version', icon: 'trash', value: 'del', danger: true }]);
      if (c === 'cur') { await store.update(id, {}, { current: v.id }); draw(); }
      if (c === 'dl') openOriginal(v);
      if (c === 'del' && await confirmBox('Supprimer cette version du plan ?', { ok: 'Supprimer', danger: true })) {
        const rest = vs.filter((x) => x.id !== v.id);
        await store.update(id, {}, { versions: rest, current: p.data.current === v.id ? rest[rest.length - 1].id : p.data.current }); draw();
      }
    });
    $('#pl-open').onclick = () => openOriginal(shown || cur);
    $('#pl-annot').onclick = () => annotate(p, shown || cur);
  };

  let shown = null, zoom = 1, page = 1, pdfDoc = null;
  async function showVersion(v) {
    shown = v; zoom = 1; page = 1; pdfDoc = null;
    const box = $('#plview'); if (!box) return;
    const url = await imageUrl(v.path);
    if (!url) { box.innerHTML = `<div class="empty-card"><p>Plan disponible une fois l'appareil connecté.</p></div>`; return; }
    if (isPdf(v)) {
      try {
        const blob = await (await fetch(url)).blob();
        pdfDoc = await openPdf(blob);
      } catch { box.innerHTML = `<div class="empty-card"><p>Impossible d'afficher ce PDF ici.</p><button class="btn" id="pl-o2">Ouvrir l'original</button></div>`; $('#pl-o2').onclick = () => openOriginal(v); return; }
      await paintPdf();
    } else {
      box.innerHTML = `<div class="plscroll"><img id="pl-img" src="${url}" alt=""></div>`;
      applyZoom();
    }
  }
  async function paintPdf() {
    const box = $('#plview'); if (!box || !pdfDoc) return;
    const w = Math.round(box.clientWidth * zoom * Math.min(2, window.devicePixelRatio || 1));
    const c = await renderPage(pdfDoc, page, Math.max(300, w));
    c.style.width = Math.round(box.clientWidth * zoom) + 'px';
    box.innerHTML = `<div class="plscroll" id="pl-sc"></div>${pdfDoc.numPages > 1 ? `<div class="plpages"><button class="btn small" id="pl-prev" ${page <= 1 ? 'disabled' : ''}>${icon('back')}</button><span>Page ${page} / ${pdfDoc.numPages}</span><button class="btn small" id="pl-next" ${page >= pdfDoc.numPages ? 'disabled' : ''}>${icon('chevron')}</button></div>` : ''}`;
    $('#pl-sc').appendChild(c);
    $('#pl-prev')?.addEventListener('click', () => { page--; paintPdf(); });
    $('#pl-next')?.addEventListener('click', () => { page++; paintPdf(); });
    $('#pl-z').textContent = Math.round(zoom * 100) + ' %';
  }
  function applyZoom() {
    const im = $('#pl-img'); if (im) im.style.width = (zoom * 100) + '%';
    $('#pl-z').textContent = Math.round(zoom * 100) + ' %';
  }
  const setZoom = (z) => { zoom = Math.max(0.5, Math.min(5, z)); if (pdfDoc) paintPdf(); else applyZoom(); };
  root.addEventListener('click', (e) => {
    if (e.target.closest('#pl-zin')) setZoom(zoom * 1.4);
    if (e.target.closest('#pl-zout')) setZoom(zoom / 1.4);
  });
  async function openOriginal(v) {
    const u = await imageUrl(v.path);
    if (!u) return toast('Disponible une fois connecté');
    const a = document.createElement('a'); a.href = u; a.download = v.name || 'plan'; a.target = '_blank'; a.click();
  }
  async function annotate(p, v) {
    let file;
    if (isPdf(v)) {
      if (!pdfDoc) return toast('Patientez, le plan se charge…');
      const c = await renderPage(pdfDoc, page, 2000);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
      file = new File([blob], 'plan-page.jpg', { type: 'image/jpeg' });
    }
    const path = file ? await saveImage(file) : v.path;
    const sk = await store.create('sketch', { parent_id: p.parent_id, project_id: p.project_id, data: { title: 'Annotations – ' + itemTitle(p) + (isPdf(v) && pdfDoc?.numPages > 1 ? ` p.${page}` : ''), bg: 'photo', photo: path, planId: p.id, versionId: v.id, strokes: [], inbox: !p.project_id, ...(p.project_id && !p.parent_id ? { section: 'conception' } : {}) } });
    location.hash = '#/s/' + sk.id;
  }
  draw();
  return () => {};
}
