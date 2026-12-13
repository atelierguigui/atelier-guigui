// « Notre maison » : toutes les petites finitions, avec photo, à cocher jusqu'à ce qu'il n'y ait plus rien à faire.
import { store, saveImage } from './store.js';
import { esc, icon, $, $$, sheet, menu, promptBox, toast, pickFiles, fdate } from './ui.js';
import { hydrateImages, bar } from './model.js';
import { buyInfoBox } from './auto.js';

export function jobPct(j) {
  const d = j.data;
  if (d.done) return 100;
  const st = d.steps || [];
  if (st.length) return Math.round((st.filter((x) => x.done).length / st.length) * 100);
  return +d.progress || 0;
}
const ROOMS = ['Entrée', 'Salon', 'Cuisine', 'Salle de bain', 'Chambre', 'Bureau', 'Escalier', 'Extérieur', 'Toute la maison'];
export const jobs = () => store.byKind('homejob');
const rooms = () => [...new Set([...ROOMS.filter((r) => jobs().some((j) => j.data.room === r)), ...jobs().map((j) => j.data.room).filter(Boolean)])];

let filter = 'todo', room = '';
export function viewHome(root) {
  const all = jobs();
  const done = all.filter((j) => j.data.done).length;
  // avancement global = moyenne de l'avancement de chaque finition
  const pct = all.length ? Math.round(all.reduce((n, j) => n + jobPct(j), 0) / all.length) : 0;
  let list = all.filter((j) => (filter === 'todo' ? !j.data.done : filter === 'done' ? j.data.done : true));
  if (room) list = list.filter((j) => j.data.room === room);
  list.sort((a, b) => filter === 'done' ? (b.data.doneAt || '').localeCompare(a.data.doneAt || '') : (a.data.prio ? -1 : 0) - (b.data.prio ? -1 : 0) || a.created_at.localeCompare(b.created_at));
  const left = all.length - done;
  root.innerHTML = `<div class="page home-page">
    <div class="page-head"><h1 class="h1">Notre maison</h1><button class="btn primary" id="h-add">${icon('plus')}<span>Finition</span></button></div>
    <div class="prog-card home-prog">
      <div class="prog-top"><span class="tag">Finitions</span><b class="pct">${pct} %</b></div>
      ${bar(pct, 'big')}
      <div class="prog-bot"><span>${all.length ? (left ? `Encore <b>${left}</b> finition${left > 1 ? 's' : ''} · <b>${done}</b> faite${done > 1 ? 's' : ''}` : '<b>Plus rien à faire. Bravo !</b>') : 'Ajoutez les petites finitions de la maison : plinthes, joints, peinture…'}</span></div>
    </div>
    <div class="chips">${[['todo', 'À faire'], ['done', 'Faites'], ['all', 'Tout']].map(([v, l]) => `<button class="chip-btn ${filter === v ? 'on' : ''}" data-f="${v}">${l}</button>`).join('')}
      ${rooms().length > 1 ? `<span class="chip-sep"></span>${rooms().map((r) => `<button class="chip-btn ${room === r ? 'on' : ''}" data-r="${esc(r)}">${esc(r)}</button>`).join('')}` : ''}</div>
    ${list.length ? `<div class="hgrid">${list.map(card).join('')}</div>`
      : `<div class="empty-card ${filter === 'todo' && all.length ? 'done' : ''}">${filter === 'todo' && all.length ? `${icon('check')}<p>Tout est fait${room ? ' ici' : ''} !</p>` : `<p>${filter === 'done' ? 'Rien de coché pour l\'instant.' : 'Aucune finition.'}</p><button class="btn primary" id="h-add2">${icon('plus')}<span>Ajouter une finition</span></button>`}</div>`}
  </div>`;
  hydrateImages(root);
  $('#h-add').onclick = () => jobForm();
  $('#h-add2')?.addEventListener('click', () => jobForm());
  $$('[data-f]').forEach((b) => b.onclick = () => { filter = b.dataset.f; viewHome(root); });
  $$('[data-r]').forEach((b) => b.onclick = () => { room = room === b.dataset.r ? '' : b.dataset.r; viewHome(root); });
  $$('[data-job]').forEach((c) => c.onclick = (e) => { if (!e.target.closest('[data-done]')) jobForm(store.get(c.dataset.job)); });
  $$('[data-done]').forEach((b) => b.onclick = async () => {
    const j = store.get(b.dataset.done);
    const now = !j.data.done;
    b.classList.toggle('on', now);
    if (navigator.vibrate) navigator.vibrate(now ? [15, 40, 15] : 10);
    setTimeout(async () => {
      await store.update(j.id, {}, { done: now, doneAt: now ? new Date().toISOString() : null });
      if (now) {
        const rest = jobs().filter((x) => !x.data.done).length;
        toast(rest ? `Bien joué ! Plus que ${rest} finition${rest > 1 ? 's' : ''}.` : 'La dernière ! Plus rien à faire.', {
          action: j.data.after ? null : 'Photo du résultat', ms: 6000,
          onAction: async () => { const [f] = await pickFiles({ capture: true }); if (f) { await store.update(j.id, {}, { after: await saveImage(f) }); toast('Photo du résultat ajoutée'); } },
        });
      }
    }, 280);
  });
}

function card(j) {
  const d = j.data;
  const img = d.done && d.after ? d.after : d.photo;
  return `<article class="hcard ${d.done ? 'done' : ''}" data-job="${j.id}">
    <div class="hcard-img" data-img="${esc(img || '')}">${img ? '' : icon('photo')}${d.done && d.after ? '<span class="after-tag">Après</span>' : (d.photos || []).length ? `<span class="after-tag">+${d.photos.length} photo${d.photos.length > 1 ? 's' : ''}</span>` : ''}</div>
    <div class="hcard-body">
      <div class="hcard-text">${d.room ? `<small>${esc(d.room)}</small>` : ''}<b>${esc(d.title)}</b>${d.done && d.doneAt ? `<small class="ok">Fait le ${fdate(d.doneAt)}</small>` : ''}
        ${(d.buy || []).some((x) => !x.done) ? `<small class="to-buy">${icon('cart', 'tiny')} ${(d.buy || []).filter((x) => !x.done).length} à acheter</small>` : ''}
        ${!d.done ? `<div class="hprog">${bar(jobPct(j))}<span>${jobPct(j)} %</span></div>${(d.steps || []).length ? `<small>${d.steps.filter((x) => x.done).length}/${d.steps.length} étapes</small>` : ''}` : ''}</div>
      <button class="check big-check ${d.done ? 'on' : ''}" data-done="${j.id}" aria-label="${d.done ? 'Décocher' : 'C\'est fait'}">${icon('check')}</button>
    </div>
  </article>`;
}

function roomOptions(cur) {
  const all = [...new Set([...ROOMS, ...rooms()])];
  return `<option value="">Pièce…</option>` + all.map((r) => `<option ${r === cur ? 'selected' : ''}>${esc(r)}</option>`).join('') + '<option value="__new">+ Autre pièce…</option>';
}

export function jobForm(job, { prefill = {}, onSave } = {}) {
  const d = job?.data || { title: '', room: room || '', notes: '', photo: null, done: false, ...prefill };
  let photo = d.photo || null, after = d.after || null;
  let photos = [...(d.photos || [])];
  let steps = (d.steps || []).map((x) => ({ ...x }));
  let buy = (d.buy || []).map((x) => ({ ...x }));
  let progress = +d.progress || 0;
  sheet({
    title: job ? 'Finition' : 'Nouvelle finition',
    body: `<div class="cover-pick ${photo ? '' : 'empty'}" id="jf-ph" data-img="${esc(photo || '')}"><button type="button" class="btn ghost small" id="jf-ph-btn">${icon('camera')}<span>${photo ? 'Changer la photo' : 'Ajouter une photo'}</span></button></div>
      <div class="jf-more" id="jf-more"></div>
      <label class="field"><span>À faire</span><input class="input" id="jf-title" value="${esc(d.title)}" placeholder="Ex. Coller la plinthe du couloir"></label>
      <label class="field"><span>Pièce</span><select class="input" id="jf-room">${roomOptions(d.room)}</select></label>
      <div class="field"><span>Avancement</span>
        <div class="jf-steps" id="jf-steps"></div>
        <div class="jf-add"><input class="input" id="jf-step" placeholder="Ajouter une étape (ex. poncer, peindre…)" enterkeyhint="done"><button type="button" class="btn small" id="jf-step-ok">${icon('plus')}</button></div>
        <div class="jf-pct" id="jf-pct"><small>Sans étapes, choisissez où vous en êtes :</small><div class="seg pctseg">${[0, 25, 50, 75, 100].map((v) => `<button type="button" data-pct="${v}">${v} %</button>`).join('')}</div></div>
      </div>
      <div class="field"><span>À acheter pour cette finition</span>
        <div class="jf-steps" id="jf-buy"></div>
        <div class="jf-add"><input class="input qty" id="jf-bq" inputmode="decimal" placeholder="Qté"><input class="input" id="jf-bt" placeholder="Ex. Colle MS polymère" enterkeyhint="done"><button type="button" class="btn small" id="jf-bok">${icon('plus')}</button></div>
        <small class="muted">Ajouté automatiquement aux Courses.</small></div>
      <label class="field"><span>Notes (facultatif)</span><input class="input" id="jf-notes" value="${esc(d.notes || '')}" placeholder="Ex. Colle MS polymère, 3 m"></label>
      ${job && d.done ? `<div class="field"><span>Photo du résultat</span><div class="cover-pick ${after ? '' : 'empty'}" id="jf-af" data-img="${esc(after || '')}"><button type="button" class="btn ghost small" id="jf-af-btn">${icon('camera')}<span>${after ? 'Changer' : 'Ajouter la photo « après »'}</span></button></div></div>` : ''}`,
    actions: `${job ? `<button class="icon-btn" id="jf-del" aria-label="Supprimer">${icon('trash')}</button><span class="grow"></span>` : ''}<button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="jf-ok">${job ? 'Enregistrer' : 'Ajouter'}</button>`,
    onOpen: (el, api) => {
      hydrateImages(el);
      const t = el.querySelector('#jf-title'); if (!job) setTimeout(() => t.focus(), 60);
      const drawSteps = () => {
        const box = el.querySelector('#jf-steps');
        box.innerHTML = steps.map((x, i) => `<div class="jf-step ${x.done ? 'done' : ''}"><button type="button" class="check ${x.done ? 'on' : ''}" data-si="${i}">${icon('check')}</button><span>${esc(x.text)}</span><button type="button" class="icon-btn dim" data-sx="${i}" aria-label="Retirer">${icon('close')}</button></div>`).join('');
        const pctBox = el.querySelector('#jf-pct');
        pctBox.hidden = steps.length > 0;
        el.querySelectorAll('[data-pct]').forEach((b) => b.classList.toggle('on', +b.dataset.pct === progress));
        box.querySelectorAll('[data-si]').forEach((b) => b.onclick = () => { steps[+b.dataset.si].done = !steps[+b.dataset.si].done; drawSteps(); });
        box.querySelectorAll('[data-sx]').forEach((b) => b.onclick = () => { steps.splice(+b.dataset.sx, 1); drawSteps(); });
      };
      drawSteps();
      // autres photos de la finition (ajoutées depuis « Ranger ») : toucher = mettre en grand, croix = retirer
      const drawMore = () => {
        const box = el.querySelector('#jf-more');
        box.innerHTML = photos.map((p, i) => `<div class="jf-thumb" data-img="${esc(p)}" data-pm="${i}"><button type="button" class="jf-thumb-x" data-px="${i}" aria-label="Retirer">${icon('close')}</button></div>`).join('');
        box.hidden = !photos.length;
        hydrateImages(box);
        box.querySelectorAll('[data-pm]').forEach((b) => b.onclick = (e) => {
          const i = +b.dataset.pm;
          if (e.target.closest('[data-px]')) { photos.splice(i, 1); drawMore(); return; }
          const cur = photo; photo = photos[i]; if (cur) photos[i] = cur; else photos.splice(i, 1);
          const cov = el.querySelector('#jf-ph'); cov.classList.remove('empty'); cov.dataset.img = photo; delete cov.dataset.loaded; hydrateImages(el);
          drawMore();
        });
      };
      drawMore();
      const drawBuy = () => {
        const box = el.querySelector('#jf-buy');
        box.innerHTML = buy.map((x, i) => `<div class="jf-step ${x.done ? 'done' : ''}"><button type="button" class="check ${x.done ? 'on' : ''}" data-bi="${i}" aria-label="Acheté">${icon('check')}</button><button type="button" class="jf-buyinfo" data-bw="${i}"><span>${x.qty ? `<b>${esc(x.qty)} ×</b> ` : ''}${esc(x.text)}</span><small>${esc([x.supplier, x.price ? x.price + ' €' : ''].filter(Boolean).join(' · ')) || '+ fournisseur, lien'}</small></button><button type="button" class="icon-btn dim" data-bx="${i}" aria-label="Retirer">${icon('close')}</button></div>`).join('');
        box.querySelectorAll('[data-bi]').forEach((b) => b.onclick = () => { buy[+b.dataset.bi].done = !buy[+b.dataset.bi].done; drawBuy(); });
        box.querySelectorAll('[data-bx]').forEach((b) => b.onclick = () => { buy.splice(+b.dataset.bx, 1); drawBuy(); });
        box.querySelectorAll('[data-bw]').forEach((b) => b.onclick = async () => { const x = buy[+b.dataset.bw]; const v = await buyInfoBox(x.text, x); if (v) { Object.assign(x, v); drawBuy(); } });
      };
      drawBuy();
      const addBuy = () => {
        const t2 = el.querySelector('#jf-bt'), q2 = el.querySelector('#jf-bq'); const v = t2.value.trim(); if (!v) return t2.focus();
        buy.push({ id: crypto.randomUUID(), text: v, qty: q2.value.trim(), done: false }); t2.value = ''; q2.value = ''; drawBuy(); t2.focus();
      };
      el.querySelector('#jf-bok').onclick = addBuy;
      el.querySelector('#jf-bt').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addBuy(); } };
      const addStep = () => { const inp = el.querySelector('#jf-step'); const v = inp.value.trim(); if (!v) return; steps.push({ id: crypto.randomUUID(), text: v, done: false }); inp.value = ''; drawSteps(); inp.focus(); };
      el.querySelector('#jf-step-ok').onclick = addStep;
      el.querySelector('#jf-step').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addStep(); } };
      el.querySelectorAll('[data-pct]').forEach((b) => b.onclick = () => { progress = +b.dataset.pct; drawSteps(); });
      const setImg = async (boxId, file) => {
        const path = await saveImage(file);
        const box = el.querySelector(boxId); box.classList.remove('empty'); box.dataset.img = path; delete box.dataset.loaded; hydrateImages(el);
        return path;
      };
      const pick = async () => {
        const mode = await menu('Photo', [{ label: 'Prendre une photo', icon: 'camera', value: 'cam' }, { label: 'Choisir dans la galerie', icon: 'image', value: 'lib' }]);
        if (!mode) return null;
        const [f] = await pickFiles({ capture: mode === 'cam' }); return f || null;
      };
      el.querySelector('#jf-ph-btn').onclick = async () => { const f = await pick(); if (f) photo = await setImg('#jf-ph', f); };
      el.querySelector('#jf-af-btn')?.addEventListener('click', async () => { const f = await pick(); if (f) after = await setImg('#jf-af', f); });
      const sel = el.querySelector('#jf-room');
      sel.onchange = async () => { if (sel.value === '__new') { const r = await promptBox('Nom de la pièce', { placeholder: 'Ex. Buanderie' }); if (r) { sel.insertAdjacentHTML('afterbegin', `<option>${esc(r)}</option>`); sel.value = r; } else sel.value = d.room || ''; } };
      el.querySelector('#jf-ok').onclick = async () => {
        const title = t.value.trim(); if (!title) return t.focus();
        const allDone = steps.length ? steps.every((x) => x.done) : progress === 100;
        const finished = allDone && !d.done;
        const pendingBuy = el.querySelector('#jf-bt').value.trim();
        if (pendingBuy) buy.push({ id: crypto.randomUUID(), text: pendingBuy, qty: el.querySelector('#jf-bq').value.trim(), done: false });
        const data = { ...d, title, room: sel.value === '__new' ? '' : sel.value, notes: el.querySelector('#jf-notes').value.trim(), photo, photos, after, steps, progress, buy,
          done: allDone ? true : (steps.length || progress < 100 ? false : d.done), doneAt: allDone ? (d.doneAt || new Date().toISOString()) : null };
        if (finished) toast('Terminé ! Bravo.');
        if (job) await store.setData(job.id, data); else await store.create('homejob', { data });
        onSave?.();
        api.close();
        const nb = buy.filter((x) => !x.done).length;
        if (!job) toast(nb ? `Finition ajoutée · ${nb} article${nb > 1 ? 's' : ''} ajouté${nb > 1 ? 's' : ''} aux Courses` : 'Finition ajoutée');
        else if (nb && nb !== (d.buy || []).filter((x) => !x.done).length) toast('Courses mises à jour');
      };
      t.onkeydown = (e) => { if (e.key === 'Enter') el.querySelector('#jf-ok').click(); };
      el.querySelector('#jf-del')?.addEventListener('click', async () => { api.close(); await store.remove(job.id); toast('Finition supprimée', { action: 'Annuler', onAction: () => store.restore(job.id) }); });
    },
  });
}
