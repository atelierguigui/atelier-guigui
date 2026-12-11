// Éditeur de note : titres, gras, listes, cases à cocher, photos dans le texte.
import { store, saveImage, imageUrl } from './store.js';
import { esc, icon, $, $$, debounce, toast, pickFiles, menu } from './ui.js';
import { itemTitle, placeLabel, pickDestination, itemActions, pathOf, routeOf } from './model.js';

export function renderNote(root, id, ctx) {
  ctx.setLive(false);
  const note = store.alive(id);
  if (!note) { root.innerHTML = `<div class="page"><div class="empty-card"><p>Cette note n'existe plus.</p><a class="btn" href="#/notes">Carnet</a></div></div>`; return; }
  const path = pathOf(note);
  const up = path.length ? routeOf(path[path.length - 1]) : note.data.inbox ? '#/inbox' : '#/notes';

  root.innerHTML = `<div class="page note-page">
    <div class="page-head sub"><a class="icon-btn" href="${up}" aria-label="Retour">${icon('back')}</a>
      <button class="place-btn grow ${note.project_id ? '' : 'todo-place'}" id="nplace">${icon(note.project_id ? 'folder' : 'inbox', 'tiny')}<span>${note.project_id ? esc(placeLabel(note)) : 'Ranger'}</span>${icon('down', 'tiny')}</button>
      <span class="saved" id="nsaved"></span>
      <button class="icon-btn ${note.data.pinned ? 'red' : ''}" id="npin" aria-label="Épingler">${icon('pin')}</button>
      <button class="icon-btn" id="nmore" aria-label="Actions">${icon('more')}</button></div>
    <input class="note-title" id="ntitle" placeholder="Titre" value="${esc(note.data.title || '')}">
    <div class="note-tools" id="ntools">
      <button data-cmd="h1" aria-label="Titre">${icon('h1')}</button>
      <button data-cmd="h2" aria-label="Sous-titre">${icon('h2')}</button>
      <button data-cmd="bold" aria-label="Gras">${icon('bold')}</button>
      <button data-cmd="italic" aria-label="Italique">${icon('italic')}</button>
      <button data-cmd="ul" aria-label="Liste à puces">${icon('bullets')}</button>
      <button data-cmd="todo" aria-label="Case à cocher">${icon('todo')}</button>
      <button data-cmd="img" aria-label="Insérer une photo">${icon('camera')}</button>
    </div>
    <div class="note-body" id="nbody" contenteditable="true" spellcheck="true" data-ph="Écrivez ici… dimensions, idées, à faire."></div>
  </div>`;

  const body = $('#nbody'), title = $('#ntitle');
  document.execCommand('defaultParagraphSeparator', false, 'div');
  body.innerHTML = note.data.body || '';
  hydrate();
  if (!note.data.title && !note.data.body) setTimeout(() => title.focus(), 80);

  function hydrate() {
    body.querySelectorAll('img[data-path]').forEach(async (img) => {
      if (img.getAttribute('src')) return;
      const u = await imageUrl(img.dataset.path);
      if (u) img.src = u; else img.alt = 'Photo (disponible une fois synchronisée)';
    });
  }
  function serialize() {
    const c = body.cloneNode(true);
    c.querySelectorAll('img[data-path]').forEach((i) => i.removeAttribute('src'));
    return c.innerHTML;
  }
  let lastSaved = note.data.body || '';
  const persist = async () => {
    const html = serialize();
    const t = title.value;
    const cur = store.get(id);
    if (!cur) return;
    if (html === lastSaved && t === (cur.data.title || '')) return;
    lastSaved = html;
    await store.update(id, {}, { body: html, title: t });
    const s = $('#nsaved'); if (s) { s.textContent = 'Enregistré'; s.classList.add('on'); setTimeout(() => s.classList.remove('on'), 1200); }
  };
  const save = debounce(persist, 600);
  body.addEventListener('input', save);
  title.addEventListener('input', save);
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); body.focus(); } });

  // cases à cocher : un appui sur la case l'inverse
  body.addEventListener('click', (e) => {
    const t = e.target.closest('.todo');
    if (!t) return;
    const r = t.getBoundingClientRect();
    if (e.clientX - r.left < 34) {
      t.dataset.done = t.dataset.done === 'true' ? 'false' : 'true';
      save();
    }
  });

  function currentBlock() {
    const sel = getSelection();
    if (!sel.rangeCount) return null;
    let n = sel.anchorNode;
    if (!body.contains(n)) return null;
    while (n && n.parentNode !== body) n = n.parentNode;
    if (n && n.nodeType === 3) { // texte nu : on l'enveloppe
      const d = document.createElement('div'); n.replaceWith(d); d.appendChild(n);
      const range = document.createRange(); range.setStart(n, sel.anchorOffset || 0); range.collapse(true);
      sel.removeAllRanges(); sel.addRange(range);
      return d;
    }
    return n;
  }

  $$('#ntools [data-cmd]').forEach((b) => {
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', async () => {
      const c = b.dataset.cmd;
      if (c !== 'img' && document.activeElement !== body) body.focus();
      if (c === 'bold' || c === 'italic') document.execCommand(c);
      else if (c === 'h1' || c === 'h2') {
        const blk = currentBlock();
        document.execCommand('formatBlock', false, blk?.tagName?.toLowerCase() === c ? 'div' : c);
      } else if (c === 'ul') document.execCommand('insertUnorderedList');
      else if (c === 'todo') {
        let blk = currentBlock();
        if (!blk || blk.tagName !== 'DIV') { document.execCommand('formatBlock', false, 'div'); blk = currentBlock(); }
        if (blk) { if (blk.classList.contains('todo')) { blk.classList.remove('todo'); delete blk.dataset.done; } else { blk.classList.add('todo'); blk.dataset.done = 'false'; } }
      } else if (c === 'img') {
        const sel = getSelection();
        const range = sel.rangeCount && body.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
        const mode = await menu('Insérer une photo', [
          { label: 'Prendre une photo', icon: 'camera', value: 'cam' },
          { label: 'Choisir dans la galerie', icon: 'image', value: 'lib' },
        ]);
        if (!mode) return;
        const files = await pickFiles({ multiple: mode === 'lib', capture: mode === 'cam' });
        for (const f of files) {
          const path = await saveImage(f);
          const fig = document.createElement('div');
          fig.className = 'n-img';
          fig.innerHTML = `<img data-path="${esc(path)}" alt="">`;
          const after = document.createElement('div'); after.innerHTML = '<br>';
          if (range) { range.collapse(false); const blk = range.startContainer === body ? null : (() => { let n = range.startContainer; while (n && n.parentNode !== body) n = n.parentNode; return n; })(); if (blk) blk.after(fig, after); else body.append(fig, after); }
          else body.append(fig, after);
        }
        hydrate();
        save.flush();
        toast(files.length > 1 ? 'Photos ajoutées' : 'Photo ajoutée');
      }
      save();
    });
  });

  $('#npin').onclick = async () => {
    await persist();
    const n = store.get(id);
    await store.update(id, {}, { pinned: !n.data.pinned });
    $('#npin').classList.toggle('red', !n.data.pinned);
  };
  $('#nplace').onclick = async () => {
    await persist();
    const d = await pickDestination(store.get(id));
    if (d) await store.move(id, d);
    const n = store.get(id);
    $('#nplace span').textContent = n.project_id ? placeLabel(n) : 'Ranger';
    $('#nplace').classList.toggle('todo-place', !n.project_id);
  };
  $('#nmore').onclick = async () => { await persist(); itemActions(store.get(id), { go: () => ctx.go(up) }); };

  // mises à jour venues d'un autre appareil
  const unsub = store.subscribe(() => {
    const n = store.get(id);
    if (!n || n.deleted_at) return;
    if (document.activeElement === body || document.activeElement === title) return;
    if ((n.data.body || '') !== lastSaved) { lastSaved = n.data.body || ''; body.innerHTML = lastSaved; hydrate(); }
    if ((n.data.title || '') !== title.value) title.value = n.data.title || '';
  });

  const flushOnHide = () => { if (document.visibilityState === 'hidden') save.flush(); };
  document.addEventListener('visibilitychange', flushOnHide);
  return () => {
    save.flush();
    unsub();
    document.removeEventListener('visibilitychange', flushOnHide);
    // une note vide créée par erreur est retirée
    const n = store.get(id);
    if (n && !n.deleted_at && !n.data.title?.trim() && !itemTitle(n).replace('Note sans titre', '').trim() && !(n.data.body || '').includes('data-path')) store.remove(id);
  };
}
