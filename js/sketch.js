// Croquis à main levée : page vierge ou quadrillée, stylet ou doigt,
// lignes redressées automatiquement (comme un plan), cotes, texte, gomme.
import { store, imageUrl } from './store.js';
import { esc, icon, $, $$, toast, promptBox, menu, confirmBox, debounce, sheet } from './ui.js';
import { itemTitle, pathOf, routeOf, placeLabel, pickDestination } from './model.js';

const COLORS = ['#171717', '#DB011C', '#1f5fbf'];
const WIDTHS = [2, 4, 8];
const GRID = 25; // taille d'un carreau (unités du dessin)

/* ---------- Géométrie : redressement des traits ---------- */
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
function segDist(p, a, b) {
  const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  if (!l2) return dist(p, a);
  let t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2;
  t = Math.max(0, Math.min(1, t));
  return dist(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
}
function rdp(pts, eps) {
  if (pts.length < 3) return pts.slice();
  let max = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i], pts[0], pts[pts.length - 1]); if (d > max) { max = d; idx = i; } }
  if (max > eps) return [...rdp(pts.slice(0, idx + 1), eps).slice(0, -1), ...rdp(pts.slice(idx), eps)];
  return [pts[0], pts[pts.length - 1]];
}
function snapAngle(a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx), step = Math.PI / 4;
  const snapped = Math.round(ang / step) * step;
  if (Math.abs(snapped - ang) < (8 * Math.PI) / 180) return [a[0] + Math.cos(snapped) * len, a[1] + Math.sin(snapped) * len];
  return b;
}
function rdpIdx(pts, eps, lo = 0, hi = pts.length - 1, out = new Set([0, pts.length - 1])) {
  let max = 0, idx = -1;
  for (let i = lo + 1; i < hi; i++) { const d = segDist(pts[i], pts[lo], pts[hi]); if (d > max) { max = d; idx = i; } }
  if (idx > 0 && max > eps) { out.add(idx); rdpIdx(pts, eps, lo, idx, out); rdpIdx(pts, eps, idx, hi, out); }
  return [...out].sort((x, y) => x - y);
}
const SNAP = (14 * Math.PI) / 180; // tolérance pour caler à 0°, 45°, 90°
function fitLine(seg) {
  // droite qui passe au mieux par les points du côté (direction des extrémités, calée si proche d'un axe)
  const a = seg[0], b = seg[seg.length - 1];
  let ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const step = Math.PI / 4, sn = Math.round(ang / step) * step;
  const snapped = Math.abs(sn - ang) < SNAP;
  if (snapped) ang = sn;
  const cx = seg.reduce((n, p) => n + p[0], 0) / seg.length, cy = seg.reduce((n, p) => n + p[1], 0) / seg.length;
  return { p: [cx, cy], d: [Math.cos(ang), Math.sin(ang)], snapped };
}
function project(L, q) { const t = (q[0] - L.p[0]) * L.d[0] + (q[1] - L.p[1]) * L.d[1]; return [L.p[0] + t * L.d[0], L.p[1] + t * L.d[1]]; }
function intersect(A, B) {
  const den = A.d[0] * B.d[1] - A.d[1] * B.d[0];
  if (Math.abs(den) < 0.08) return null; // presque parallèles
  const t = ((B.p[0] - A.p[0]) * B.d[1] - (B.p[1] - A.p[1]) * B.d[0]) / den;
  return [A.p[0] + t * A.d[0], A.p[1] + t * A.d[1]];
}
// Transforme un trait à main levée en côtés bien droits qui se rejoignent en vrais angles
// (ligne, L, U, rectangle… tracés d'un seul geste). Les courbes restent libres.
export function straighten(pts, scale = 1, anchors = []) {
  if (pts.length < 4) return null;
  let total = 0; for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i]);
  if (total < 18 / scale) return null;
  const eps = Math.max(7, total * 0.04) / scale;
  let idx = rdpIdx(pts, eps);
  // recale chaque coin sur le point le plus « pointu » entre ses deux voisins
  for (let pass = 0; pass < 2; pass++) for (let k = 1; k < idx.length - 1; k++) {
    const A = pts[idx[k - 1]], B = pts[idx[k + 1]]; let best = idx[k], bd = -1;
    for (let i = idx[k - 1] + 1; i < idx[k + 1]; i++) { const dd = segDist(pts[i], A, B); if (dd > bd) { bd = dd; best = i; } }
    idx[k] = best;
  }
  // petits crochets (départ, arrivée, dépassement au coin) : on les absorbe au lieu de tout refuser
  const minSeg = Math.max(16 / scale, total * 0.05);
  for (let changed = true; changed && idx.length > 2;) {
    changed = false;
    for (let k = 0; k < idx.length - 1; k++) {
      if (dist(pts[idx[k]], pts[idx[k + 1]]) >= minSeg) continue;
      if (k === 0) idx.splice(1, 1); // crochet de départ : le 1er côté part du début
      else if (k + 1 === idx.length - 1) idx.splice(k, 1); // crochet d'arrivée
      else { // crochet au coin : on garde le point le plus pointu des deux
        const A = pts[idx[k - 1]], B = pts[idx[k + 2]];
        idx.splice(segDist(pts[idx[k]], A, B) >= segDist(pts[idx[k + 1]], A, B) ? k + 1 : k, 1);
      }
      changed = true; break;
    }
  }
  // un côté un peu tremblé peut être coupé en deux : on fusionne les morceaux presque alignés
  const dirAt = (i, j) => Math.atan2(pts[j][1] - pts[i][1], pts[j][0] - pts[i][0]);
  for (let merged = true; merged && idx.length > 2;) {
    merged = false;
    for (let k = 1; k < idx.length - 1; k++) {
      let t = Math.abs(dirAt(idx[k - 1], idx[k]) - dirAt(idx[k], idx[k + 1])); if (t > Math.PI) t = 2 * Math.PI - t;
      if (t < (22 * Math.PI) / 180) { idx = idx.filter((_, i) => i !== k); merged = true; break; }
    }
  }
  const nSeg = idx.length - 1;
  if (nSeg > 8) return null;
  const lines = [];
  for (let i = 0; i < nSeg; i++) {
    const seg = pts.slice(idx[i], idx[i + 1] + 1);
    if (dist(seg[0], seg[seg.length - 1]) < 10 / scale) return null;
    lines.push(fitLine(seg));
  }
  // courbe ou forme ? Chaque côté d'une forme est vraiment droit d'un bout à l'autre ;
  // une courbe découpée en morceaux, elle, « bombe » toujours au milieu de chaque morceau.
  if (nSeg >= 2) {
    for (let i = 0; i < nSeg; i++) {
      const A = pts[idx[i]], B = pts[idx[i + 1]], len = dist(A, B);
      let dev = 0; for (let k = idx[i] + 1; k < idx[i + 1]; k++) dev = Math.max(dev, segDist(pts[k], A, B));
      if (dev > Math.max(6 / scale, len * 0.065)) return null;
    }
  }
  // sommets = croisements des côtés consécutifs → angles nets
  const out = [project(lines[0], pts[0])];
  for (let i = 1; i < nSeg; i++) out.push(intersect(lines[i - 1], lines[i]) || project(lines[i], pts[idx[i]]));
  out.push(project(lines[nSeg - 1], pts[pts.length - 1]));
  // forme fermée (rectangle…) : le dernier côté rejoint le premier en un vrai coin
  const closeTol = Math.max(30, total * 0.1) / scale;
  if (nSeg >= 3 && dist(pts[0], pts[pts.length - 1]) < closeTol) {
    const c = intersect(lines[nSeg - 1], lines[0]);
    if (c) { out[0] = c; out[out.length - 1] = c.slice(); }
    else out[out.length - 1] = out[0].slice();
  }
  // accroche aux traits existants : les lignes se touchent
  const r = 34 / scale;
  const snapTo = (q) => { let best = null, bd = r; for (const a of anchors) { const d = dist(a, q); if (d < bd) { bd = d; best = a; } } return best ? best.slice() : q; };
  if (dist(out[0], out[out.length - 1]) > 1e-6) { out[0] = snapTo(out[0]); out[out.length - 1] = snapTo(out[out.length - 1]); }
  else {
    // forme fermée : on la fait glisser pour que son coin le plus proche touche le trait voisin
    let best = null, bd = r;
    for (const q of out) for (const a of anchors) { const dd = dist(a, q); if (dd < bd) { bd = dd; best = [a[0] - q[0], a[1] - q[1]]; } }
    if (best) out.forEach((q) => { q[0] += best[0]; q[1] += best[1]; });
  }
  return out;
}
const snapGrid = (p) => [Math.round(p[0] / (GRID / 5)) * (GRID / 5), Math.round(p[1] / (GRID / 5)) * (GRID / 5)];

/* ---------- Dessin ---------- */
function drawArrowHead(ctx, a, b, size) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  ctx.beginPath();
  ctx.moveTo(b[0], b[1]);
  ctx.lineTo(b[0] - size * Math.cos(ang - 0.45), b[1] - size * Math.sin(ang - 0.45));
  ctx.moveTo(b[0], b[1]);
  ctx.lineTo(b[0] - size * Math.cos(ang + 0.45), b[1] - size * Math.sin(ang + 0.45));
  ctx.stroke();
}
export function renderScene(ctx, d, { w, h, view = { s: 1, x: 0, y: 0 }, grid = true, paper = '#FFFFFF', img = null }) {
  ctx.save();
  ctx.fillStyle = d.photo ? '#2a2a2a' : paper; ctx.fillRect(0, 0, w, h);
  ctx.translate(view.x, view.y); ctx.scale(view.s, view.s);
  if (d.photo && img && d.pw) ctx.drawImage(img, 0, 0, d.pw, d.ph);
  if (grid && d.bg === 'grid' && !d.photo) {
    const x0 = Math.floor(-view.x / view.s / GRID) * GRID, y0 = Math.floor(-view.y / view.s / GRID) * GRID;
    const x1 = x0 + w / view.s + GRID * 2, y1 = y0 + h / view.s + GRID * 2;
    ctx.lineWidth = 1 / view.s;
    for (let x = x0, i = Math.round(x0 / GRID); x < x1; x += GRID, i++) { ctx.strokeStyle = i % 5 ? '#e6ecf3' : '#cdd8e6'; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke(); }
    for (let y = y0, i = Math.round(y0 / GRID); y < y1; y += GRID, i++) { ctx.strokeStyle = i % 5 ? '#e6ecf3' : '#cdd8e6'; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
  }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const s of d.strokes || []) {
    ctx.strokeStyle = s.c; ctx.lineWidth = s.w; ctx.fillStyle = s.c;
    if (s.t === 'dim') {
      const [a, b] = s.p;
      if (s.base) { ctx.save(); ctx.lineWidth = 1; ctx.setLineDash([4, 4]); s.base.forEach((q, i) => { const e = i ? b : a; ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(e[0] + (e[0] - q[0]) * 0.25, e[1] + (e[1] - q[1]) * 0.25); ctx.stroke(); }); ctx.restore(); }
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      drawArrowHead(ctx, b, a, 12 + s.w * 2); drawArrowHead(ctx, a, b, 12 + s.w * 2);
      // petits traits d'attache aux extrémités
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2, k = 10;
      for (const q of [a, b]) { ctx.beginPath(); ctx.moveTo(q[0] - Math.cos(ang) * k, q[1] - Math.sin(ang) * k); ctx.lineTo(q[0] + Math.cos(ang) * k, q[1] + Math.sin(ang) * k); ctx.stroke(); }
      if (s.label) {
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        let ta = Math.atan2(b[1] - a[1], b[0] - a[0]); if (ta > Math.PI / 2 || ta < -Math.PI / 2) ta += Math.PI;
        ctx.save(); ctx.translate(mx, my); ctx.rotate(ta);
        ctx.font = `600 ${18 + s.w * 2}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        const tw = ctx.measureText(s.label).width;
        ctx.fillStyle = d.photo ? 'rgba(255,255,255,.88)' : paper; ctx.fillRect(-tw / 2 - 4, -26 - s.w * 2, tw + 8, 22 + s.w * 2);
        ctx.fillStyle = s.c; ctx.fillText(s.label, 0, -6);
        ctx.restore();
      }
    } else if (s.t === 'text') {
      ctx.font = `500 ${s.size || 22}px Inter, sans-serif`; ctx.textBaseline = 'top';
      String(s.label).split('\n').forEach((line, i) => ctx.fillText(line, s.p[0][0], s.p[0][1] + i * (s.size || 22) * 1.25));
    } else {
      const p = s.p; if (!p.length) continue;
      ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]);
      if (s.t === 'line' || p.length < 3) for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
      else { for (let i = 1; i < p.length - 1; i++) { const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2; ctx.quadraticCurveTo(p[i][0], p[i][1], mx, my); } ctx.lineTo(p[p.length - 1][0], p[p.length - 1][1]); }
      if (p.length === 1) { ctx.arc(p[0][0], p[0][1], s.w / 2, 0, Math.PI * 2); ctx.fill(); }
      ctx.stroke();
    }
  }
  ctx.restore();
}
function bounds(d) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  if (d.photo && d.pw) { x0 = 0; y0 = 0; x1 = d.pw; y1 = d.ph; }
  for (const s of d.strokes || []) for (const p of s.p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0] + (s.t === 'text' ? 160 : 0)); y1 = Math.max(y1, p[1] + (s.t === 'text' ? 30 : 0)); }
  return isFinite(x0) ? { x0, y0, x1, y1 } : null;
}
export function makeThumb(d, img = null) {
  const W = 480, H = 340, c = document.createElement('canvas'); c.width = W; c.height = H;
  const b = bounds(d); const ctx = c.getContext('2d');
  let view = { s: 0.5, x: 0, y: 0 };
  if (b) { const pad = 30, s = Math.min(1.2, (W - pad * 2) / Math.max(1, b.x1 - b.x0), (H - pad * 2) / Math.max(1, b.y1 - b.y0)); view = { s, x: (W - (b.x1 - b.x0) * s) / 2 - b.x0 * s, y: (H - (b.y1 - b.y0) * s) / 2 - b.y0 * s }; }
  renderScene(ctx, d, { w: W, h: H, view, img });
  try { return c.toDataURL('image/jpeg', 0.72); } catch { return null; }
}

/* ---------- Écran de l'éditeur ---------- */
export function renderSketch(root, id, ctx) {
  ctx.setLive(false);
  const it = store.alive(id);
  if (!it) { root.innerHTML = '<div class="page"><div class="empty-card"><p>Ce croquis n\'existe plus.</p><a class="btn" href="#/">Accueil</a></div></div>'; return; }
  const d = { bg: 'grid', strokes: [], ...JSON.parse(JSON.stringify(it.data)) };
  const path = pathOf(it);
  const up = path.length ? routeOf(path[path.length - 1]) : '#/inbox';
  let tool = 'pen', color = COLORS[0], width = WIDTHS[1], smart = localStorage.getItem('smartLines') !== '0';
  const undo = [], redo = [];
  let view = { s: 1, x: 0, y: 0 };
  let img = null;

  document.body.classList.add('sketch-on');
  root.innerHTML = `<div class="sk">
    <div class="sk-top">
      <a class="icon-btn" href="${up}" id="sk-back" aria-label="Retour">${icon('back')}</a>
      <input class="sk-title" id="sk-title" placeholder="${d.photo ? 'Relevé sans titre' : 'Croquis sans titre'}" value="${esc(d.title || '')}">
      <button class="icon-btn" id="sk-undo" aria-label="Annuler">${icon('restore')}</button>
      <button class="icon-btn" id="sk-redo" aria-label="Rétablir">${icon('restore', 'flip')}</button>
      <button class="icon-btn" id="sk-more" aria-label="Options">${icon('more')}</button>
    </div>
    <div class="sk-canvas" id="sk-wrap"><canvas id="sk-c"></canvas><span class="sk-hint" id="sk-hint"></span></div>
    <div class="sk-bar">
      <div class="sk-tools">
        <button data-tool="pen" class="on" aria-label="Crayon">${icon('pencil')}<span>Crayon</span></button>
        <button data-tool="dim" aria-label="Cote">${icon('ruler')}<span>Cote</span></button>
        <button data-tool="text" aria-label="Texte">${icon('edit')}<span>Texte</span></button>
        <button data-tool="erase" aria-label="Gomme">${icon('close')}<span>Gomme</span></button>
        <button data-tool="hand" aria-label="Déplacer">${icon('move')}<span>Déplacer</span></button>
      </div>
      <div class="sk-opts">
        ${COLORS.map((c, i) => `<button class="sk-color ${i === 0 ? 'on' : ''}" data-color="${c}" style="--c:${c}" aria-label="Couleur"></button>`).join('')}
        <span class="sk-sep"></span>
        ${WIDTHS.map((w, i) => `<button class="sk-w ${i === 1 ? 'on' : ''}" data-w="${w}" aria-label="Épaisseur"><i style="height:${w + 1}px"></i></button>`).join('')}
        <span class="sk-sep"></span>
        <button class="sk-smart ${smart ? 'on' : ''}" id="sk-smart">${icon('ruler')}<span>Droit auto</span></button>
      </div>
    </div>
  </div>`;

  const wrap = $('#sk-wrap'), cv = $('#sk-c'), g = cv.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  let W = 0, H = 0, live = null;
  const resize = () => {
    W = wrap.clientWidth; H = wrap.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    draw();
  };
  const draw = () => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const scene = live ? { ...d, strokes: [...d.strokes, live] } : d;
    renderScene(g, scene, { w: W, h: H, view, img });
  };
  const hint = (t) => { const h = $('#sk-hint'); h.textContent = t; h.classList.add('on'); clearTimeout(hint.t); hint.t = setTimeout(() => h.classList.remove('on'), 1400); };

  const persist = debounce(() => {
    store.update(id, {}, { title: $('#sk-title')?.value.trim() ?? d.title, bg: d.bg, strokes: d.strokes, pw: d.pw, ph: d.ph, thumb: makeThumb(d, img) || store.get(id)?.data?.thumb });
  }, 700);
  const commit = (fn) => { undo.push(JSON.stringify(d.strokes)); if (undo.length > 80) undo.shift(); redo.length = 0; fn(); draw(); persist(); };

  // ---- coordonnées
  const toWorld = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - view.x) / view.s, (e.clientY - r.top - view.y) / view.s]; };
  const pointers = new Map();
  let pinch = null, pan = null;

  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) { // deux doigts : zoom et déplacement
      live = null;
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, view: { ...view } };
      draw(); return;
    }
    if (pointers.size > 2) return;
    const p = toWorld(e);
    if (tool === 'hand' || e.button === 1) { pan = { x: e.clientX, y: e.clientY, view: { ...view } }; return; }
    if (tool === 'text') return;
    if (tool === 'erase') { eraseAt(p); return; }
    live = { t: tool === 'dim' ? 'dim' : 'pen', c: color, w: tool === 'dim' ? Math.max(2, width - 1) : width, p: [p] };
    if (tool === 'dim') live.p = [p, p];
  });
  cv.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const nd = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      const s = Math.max(0.25, Math.min(5, pinch.view.s * nd / pinch.d));
      const r = cv.getBoundingClientRect();
      const wx = (pinch.cx - r.left - pinch.view.x) / pinch.view.s, wy = (pinch.cy - r.top - pinch.view.y) / pinch.view.s;
      view = { s, x: cx - r.left - wx * s, y: cy - r.top - wy * s };
      draw(); return;
    }
    if (pan) { view = { ...pan.view, x: pan.view.x + e.clientX - pan.x, y: pan.view.y + e.clientY - pan.y }; draw(); return; }
    const p = toWorld(e);
    if (tool === 'erase' && e.buttons) { eraseAt(p); return; }
    if (!live) return;
    if (live.t === 'dim') { live.p[1] = smart ? snapAngle(live.p[0], p) : p; }
    else {
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of evs) { const q = toWorld(ev); const last = live.p[live.p.length - 1]; if (dist(q, last) > 0.8 / view.s) live.p.push(q); }
    }
    draw();
  });
  const end = async (e) => {
    pointers.delete(e.pointerId);
    if (pinch) { if (pointers.size < 2) pinch = null; return; }
    if (pan) { pan = null; return; }
    if (tool === 'text' && e.type === 'pointerup') {
      const p = toWorld(e);
      const t = await promptBox('Texte', { placeholder: 'Ex. Mur porteur, prise à 1,20 m' });
      if (t) commit(() => d.strokes.push({ t: 'text', c: color, w: width, size: 16 + width * 3, p: [p], label: t }));
      return;
    }
    if (!live) return;
    const s = live; live = null;
    if (s.t === 'dim') {
      if (dist(s.p[0], s.p[1]) < 10 / view.s) { draw(); await tapDim(s.p[0], s); return; }
      draw();
      const r = await askDim(d.unit || defaultUnit());
      if (r) {
        d.unit = r.unit; try { localStorage.setItem('dimUnit', r.unit); } catch {}
        commit(() => d.strokes.push({ ...s, label: /^\d+([.,]\d+)?$/.test(r.v) ? `${r.v} ${r.unit}` : r.v }));
      }
      else draw();
      return;
    }
    // simple toucher avec le crayon sur un trait (ou une cote) : on cote directement
    if (s.t === 'pen' && s.p.every((q) => dist(q, s.p[0]) < 8 / view.s)) {
      const r = 20 / view.s, p0 = s.p[0];
      const onLine = d.strokes.some((x) => (x.t === 'line' || x.t === 'dim' || (x.t === 'pen' && x.p.length > 3)) && x.p.some((q, i) => i && segDist(p0, x.p[i - 1], q) < r));
      if (onLine) { draw(); await tapDim(p0, { ...s, w: Math.min(s.w, 3) }); return; }
    }
    if (smart) {
      const anchors = d.strokes.filter((x) => x.t === 'line').flatMap((x) => x.p);
      const st = straighten(s.p, view.s, anchors);
      if (st) {
        // calage sur les carreaux, sauf pour les points accrochés à un trait existant
        const fixed = new Set(anchors.map((a) => a.join(',')));
        const pts = d.bg === 'grid' && !d.photo ? st.map((q) => (fixed.has(q.join(',')) ? q : snapGrid(q))) : st;
        commit(() => d.strokes.push({ t: 'line', c: s.c, w: s.w, p: pts }));
        hint(st.length > 3 && dist(st[0], st[st.length - 1]) < 1 ? 'Forme fermée redressée' : st.length > 2 ? 'Angles redressés' : 'Ligne redressée');
        return;
      }
    }
    commit(() => d.strokes.push(s));
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); live = null; pinch = null; pan = null; draw(); });
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = cv.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
    const s = Math.max(0.25, Math.min(5, view.s * (e.deltaY < 0 ? 1.1 : 0.9)));
    view = { s, x: mx - (mx - view.x) * s / view.s, y: my - (my - view.y) * s / view.s }; draw();
  }, { passive: false });

  // Toucher un trait avec l'outil Cote : la cote se place toute seule le long du trait ;
  // toucher une cote existante : on modifie sa valeur.
  async function tapDim(p, st) {
    const r = 20 / view.s;
    const di = d.strokes.findIndex((x) => x.t === 'dim' && segDist(p, x.p[0], x.p[1]) < r);
    if (di >= 0) {
      const x = d.strokes[di];
      const m = String(x.label || '').match(/^([\d.,]+)\s*(mm|cm|m)$/);
      const res = await askDim(m ? m[2] : d.unit || defaultUnit(), m ? m[1] : x.label || '', true);
      if (!res) return;
      if (res.del) { commit(() => d.strokes.splice(di, 1)); return; }
      d.unit = res.unit; try { localStorage.setItem('dimUnit', res.unit); } catch {}
      commit(() => { d.strokes[di] = { ...x, label: /^\d+([.,]\d+)?$/.test(res.v) ? `${res.v} ${res.unit}` : res.v }; });
      return;
    }
    let best = null, bd = r;
    for (const x of d.strokes) {
      if (x.t !== 'line' && x.t !== 'pen') continue;
      for (let i = 1; i < x.p.length; i++) {
        const dd = segDist(p, x.p[i - 1], x.p[i]);
        if (dd < bd && dist(x.p[i - 1], x.p[i]) > 12 / view.s) { bd = dd; best = { a: x.p[i - 1], b: x.p[i], pts: x.p, closed: x.p.length > 3 && dist(x.p[0], x.p[x.p.length - 1]) < 1 }; }
      }
    }
    if (!best) { hint('Touchez un trait pour le coter, ou tirez la cote d\'un point à l\'autre'); return; }
    const { a, b } = best;
    const L = dist(a, b), nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    // côté extérieur : à l'opposé du centre de la forme (sinon au-dessus / à gauche)
    const cx = best.pts.reduce((n, q) => n + q[0], 0) / best.pts.length, cy = best.pts.reduce((n, q) => n + q[1], 0) / best.pts.length;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    let sg = best.closed || best.pts.length > 2 ? ((mx - cx) * nx + (my - cy) * ny >= 0 ? 1 : -1) : (ny < -0.1 || (Math.abs(ny) <= 0.1 && nx < 0) ? 1 : -1);
    const off = 32;
    const pa = [a[0] + nx * off * sg, a[1] + ny * off * sg], pb = [b[0] + nx * off * sg, b[1] + ny * off * sg];
    const dim = { t: 'dim', c: st.c, w: st.w, p: [pa, pb], base: [a.slice(), b.slice()] };
    d.strokes.push(dim); draw(); d.strokes.pop();
    const res = await askDim(d.unit || defaultUnit());
    if (!res) { draw(); return; }
    d.unit = res.unit; try { localStorage.setItem('dimUnit', res.unit); } catch {}
    commit(() => d.strokes.push({ ...dim, label: /^\d+([.,]\d+)?$/.test(res.v) ? `${res.v} ${res.unit}` : res.v }));
  }

  function eraseAt(p) {
    const r = 14 / view.s;
    const hit = d.strokes.findIndex((s) => s.t === 'text' ? dist(s.p[0], p) < 40 / view.s
      : s.p.some((q, i) => i && segDist(p, s.p[i - 1], q) < r + s.w / 2) || (s.p.length === 1 && dist(s.p[0], p) < r));
    if (hit >= 0) commit(() => d.strokes.splice(hit, 1));
  }

  // ---- barre d'outils
  $$('[data-tool]').forEach((b) => b.onclick = () => {
    tool = b.dataset.tool; $$('[data-tool]').forEach((x) => x.classList.toggle('on', x === b));
    cv.style.cursor = tool === 'hand' ? 'grab' : tool === 'text' ? 'text' : 'crosshair';
    hint({ pen: 'Dessinez : les traits presque droits se redressent · touchez un trait pour le coter', dim: 'Touchez un trait pour le coter, ou tirez la cote d\'un point à l\'autre', text: 'Touchez l\'endroit où écrire', erase: 'Touchez un trait pour l\'effacer', hand: 'Glissez pour déplacer · deux doigts pour zoomer' }[tool]);
  });
  $$('[data-color]').forEach((b) => b.onclick = () => { color = b.dataset.color; $$('[data-color]').forEach((x) => x.classList.toggle('on', x === b)); });
  $$('[data-w]').forEach((b) => b.onclick = () => { width = +b.dataset.w; $$('[data-w]').forEach((x) => x.classList.toggle('on', x === b)); });
  $('#sk-smart').onclick = () => { smart = !smart; localStorage.setItem('smartLines', smart ? '1' : '0'); $('#sk-smart').classList.toggle('on', smart); hint(smart ? 'Lignes droites automatiques : activées' : 'Dessin libre : les traits restent tels quels'); };
  $('#sk-undo').onclick = () => { if (!undo.length) return; redo.push(JSON.stringify(d.strokes)); d.strokes = JSON.parse(undo.pop()); draw(); persist(); };
  $('#sk-redo').onclick = () => { if (!redo.length) return; undo.push(JSON.stringify(d.strokes)); d.strokes = JSON.parse(redo.pop()); draw(); persist(); };
  $('#sk-title').oninput = persist;
  $('#sk-more').onclick = async () => {
    const c = await menu('Croquis', [
      !d.photo && { label: d.bg === 'grid' ? 'Page vierge (sans carreaux)' : 'Page à petits carreaux', icon: 'template', value: 'bg' },
      d.photo && { label: 'Voir la photo d\'origine', icon: 'photo', value: 'orig' },
      { label: 'Recentrer le dessin', icon: 'search', value: 'fit' },
      { label: 'Ranger / déplacer', icon: 'move', value: 'move' },
      { label: 'Enregistrer en image', icon: 'download', value: 'png' },
      { label: 'Tout effacer', icon: 'trash', value: 'clear', danger: true },
    ]);
    if (c === 'bg') { d.bg = d.bg === 'grid' ? 'blank' : 'grid'; draw(); persist(); }
    if (c === 'fit') fit();
    if (c === 'orig') { const u = await imageUrl(d.photo); if (u) window.open(u, '_blank'); }
    if (c === 'move') { persist.flush(); const dd = await pickDestination(store.get(id)); if (dd) { await store.move(id, dd); toast('Croquis rangé dans ' + placeLabel(store.get(id))); } }
    if (c === 'png') exportPng();
    if (c === 'clear' && await confirmBox('Effacer tout le dessin ? (Annuler reste possible)', { ok: 'Tout effacer', danger: true })) commit(() => { d.strokes = []; });
  };
  function fit() {
    const b = bounds(d); if (!b) { view = { s: 1, x: 0, y: 0 }; draw(); return; }
    const pad = 40, s = Math.max(0.25, Math.min(2, (W - pad * 2) / Math.max(1, b.x1 - b.x0), (H - pad * 2) / Math.max(1, b.y1 - b.y0)));
    view = { s, x: (W - (b.x1 - b.x0) * s) / 2 - b.x0 * s, y: (H - (b.y1 - b.y0) * s) / 2 - b.y0 * s }; draw();
  }
  function exportPng() {
    const b = bounds(d) || { x0: 0, y0: 0, x1: 800, y1: 600 }; const pad = 60, k = 2;
    const w = (b.x1 - b.x0 + pad * 2) * k, h = (b.y1 - b.y0 + pad * 2) * k;
    const c = document.createElement('canvas'); c.width = Math.min(w, 6000); c.height = Math.min(h, 6000);
    renderScene(c.getContext('2d'), d, { w: c.width, h: c.height, view: { s: k, x: (pad - b.x0) * k, y: (pad - b.y0) * k }, img });
    const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = (d.title || 'croquis').replace(/[^\p{L}\p{N} _.-]/gu, '') + '.png'; a.click();
  }

  const ro = new ResizeObserver(resize); ro.observe(wrap);
  resize();
  if (d.photo) {
    // relevé sur photo : la photo d'origine reste intacte, les traits sont enregistrés à part
    imageUrl(d.photo).then((u) => {
      if (!u) { hint('Photo disponible une fois synchronisée'); return; }
      const im = new Image();
      im.onload = () => {
        img = im;
        if (!d.pw) { d.pw = 1000; d.ph = Math.round(1000 * im.naturalHeight / im.naturalWidth); }
        fit(); persist();
      };
      im.src = u;
    });
    if (smart && !d.strokes.length) hint('Cotes : choisissez l\'outil Cote et tirez d\'un point à l\'autre');
  } else if (d.strokes.length) fit();
  else hint('Dessinez : les traits presque droits se redressent tout seuls');
  if (d.photo) { color = COLORS[1]; $$('[data-color]').forEach((x) => x.classList.toggle('on', x.dataset.color === color)); }
  if (d.photo && !d.strokes.length) { tool = 'dim'; $$('[data-tool]').forEach((x) => x.classList.toggle('on', x.dataset.tool === 'dim')); }
  if (!d.title) setTimeout(() => {}, 0);
  return () => {
    persist.flush(); ro.disconnect(); document.body.classList.remove('sketch-on');
    const cur = store.get(id);
    if (cur && !cur.deleted_at && !(cur.data.strokes || []).length && !cur.data.title && !cur.data.photo) store.remove(id); // croquis vide abandonné
  };
}

/* ---------- Saisie d'une cote avec choix de l'unité ---------- */
const UNITS = [['mm', 'Millimètres', 'Ex. 2340'], ['cm', 'Centimètres', 'Ex. 234'], ['m', 'Mètres', 'Ex. 2,34']];
function defaultUnit() { try { return localStorage.getItem('dimUnit') || 'mm'; } catch { return 'mm'; } }
function askDim(unit, value = '', editing = false) {
  return new Promise((resolve) => {
    let done = false;
    const s = sheet({
      title: 'Mesure de la cote',
      body: `<div class="unit-seg" role="group" aria-label="Unité">${UNITS.map(([u, l]) => `<button type="button" data-u="${u}" class="${u === unit ? 'on' : ''}" aria-label="${l}">${u}</button>`).join('')}</div>
        <div class="unit-in"><input class="input" data-in inputmode="decimal" autocomplete="off" value="${esc(value)}" placeholder="${UNITS.find((x) => x[0] === unit)[2]}"><b data-ul>${unit}</b></div>
        <p class="hint">L'unité choisie est gardée pour les cotes suivantes. Vous pouvez aussi écrire un texte libre (ex. « hauteur sous plafond »).</p>`,
      actions: `${editing ? `<button class="icon-btn" data-del aria-label="Supprimer la cote">${icon('trash')}</button><span class="grow"></span>` : ''}<button class="btn ghost" data-close>Annuler</button><button class="btn primary" data-ok>${editing ? 'Enregistrer' : 'Ajouter'}</button>`,
      onOpen: (el, api) => {
        const inp = el.querySelector('[data-in]');
        el.querySelector('[data-del]')?.addEventListener('click', () => { done = true; resolve({ del: true }); api.close(); });
        setTimeout(() => inp.focus(), 60);
        el.querySelectorAll('[data-u]').forEach((b) => (b.onclick = () => {
          unit = b.dataset.u;
          el.querySelectorAll('[data-u]').forEach((x) => x.classList.toggle('on', x === b));
          el.querySelector('[data-ul]').textContent = unit;
          inp.placeholder = UNITS.find((x) => x[0] === unit)[2]; inp.focus();
        }));
        const go = () => { const v = inp.value.trim(); if (!v) return inp.focus(); done = true; resolve({ v, unit }); api.close(); };
        el.querySelector('[data-ok]').onclick = go;
        inp.onkeydown = (e) => { if (e.key === 'Enter') go(); };
      },
    });
    s.onClose = () => { if (!done) resolve(null); };
  });
}
