// Export complet d'un projet : un dossier ZIP lisible sans l'appli (fiche, notes, listes, tâches, temps, achats, photos, plans).
import { store, imageUrl } from './store.js';
import { toast, fdate } from './ui.js';
import { itemTitle, plainText, statusLabel } from './model.js';
import { amountOf } from './receipts.js';
import { minsOf, hm, projectTime } from './timelog.js';
import { ideaTitle } from './ideas.js';

const slug = (s) => (s || 'sans-titre').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 50) || 'sans-titre';
const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const csv = (rows) => new Blob(['﻿' + rows.map((r) => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
const frDate = (d) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
const ext = (f) => (f?.type === 'application/pdf' || /\.pdf$/i.test(f?.name || f?.path || '') ? 'pdf' : 'jpg');

export async function exportProject(pid) {
  const p = store.get(pid); if (!p) return;
  toast('Préparation de l\'export du projet…');
  const { JSZip } = await import('./vendor/jszip.js');
  const zip = new JSZip(); const root = zip.folder(slug(itemTitle(p)));
  const all = store.list((it) => it.project_id === pid);
  const of = (k) => all.filter((it) => it.kind === k);
  const d = p.data; const pt = projectTime(pid);
  let missing = 0;
  const addFile = async (folder, name, path) => { const u = await imageUrl(path); if (!u) { missing++; return; } root.file(`${folder}/${name}`, await (await fetch(u)).blob()); };

  root.file('fiche-projet.txt', [
    `PROJET : ${itemTitle(p)}`, `Statut : ${statusLabel(d.status)}`, d.client && `Client : ${d.client}`, d.phone && `Téléphone : ${d.phone}`, d.email && `E-mail : ${d.email}`,
    d.address && `Chantier : ${d.address}`, d.start && `Début : ${fdate(d.start)}`, d.due && `Livraison : ${fdate(d.due)}`,
    d.description && `\nDescription :\n${d.description}`, d.notes && `\nNotes générales :\n${d.notes}`,
    `\nTemps passé : ${hm(pt.mins)}${pt.est ? ` (estimé ${hm(pt.est)})` : ''}${pt.rate ? ` · main-d'œuvre ${(pt.cost).toFixed(2).replace('.', ',')} €` : ''}`,
    `Justificatifs : ${of('receipt').reduce((s, r) => s + amountOf(r), 0).toFixed(2).replace('.', ',')} € TTC`,
    `\nExporté depuis Atelier Guigui le ${new Date().toLocaleDateString('fr-FR')}`].filter(Boolean).join('\n'));

  for (const n of of('note')) root.file(`notes/${slug(itemTitle(n))}.txt`, `${itemTitle(n)}\n${fdate(n.updated_at)}\n\n${plainText((n.data.body || '').replace(/<(br|\/div|\/p|\/li)>/gi, '\n$&')).replace(/ ?\n ?/g, '\n')}`);
  for (const l of of('list')) {
    const rows = [['Élément', 'Fait', 'Quantité', 'Dimensions', 'Matériau', 'Référence', 'Fournisseur', 'Notes']];
    (l.data.entries || []).forEach((e) => rows.push(e.section ? [`— ${e.text} —`] : [e.text, e.done ? 'oui' : '', e.need || e.total || '', e.dims, e.material, e.ref, e.supplier, e.notes]));
    root.file(`listes/${slug(itemTitle(l))}.csv`, csv(rows));
  }
  const tasks = of('task');
  if (tasks.length) root.file('taches.csv', csv([['Tâche', 'Faite', 'Échéance', 'Priorité', 'Étapes', 'Notes'], ...tasks.map((t) => [t.data.title, t.data.done ? 'oui' : '', frDate(t.data.due), t.data.prio, (t.data.sub || []).map((s) => (s.done ? '[x] ' : '[ ] ') + s.text).join(' | '), t.data.notes])]));
  const tl = of('timelog').filter((l) => !l.data.running);
  if (tl.length) root.file('temps.csv', csv([['Date', 'Catégorie', 'Note', 'Durée (h)'], ...tl.map((l) => [frDate(l.data.date), l.data.category, l.data.note, (minsOf(l) / 60).toFixed(2).replace('.', ',')])]));
  const rc = of('receipt');
  if (rc.length) {
    root.file('justificatifs.csv', csv([['Date', 'Fournisseur', 'Description', 'Montant TTC', 'Fichier'], ...rc.map((r, i) => [frDate(r.data.date), r.data.supplier, r.data.description, amountOf(r).toFixed(2).replace('.', ','), r.data.file ? `${i + 1}-${slug(r.data.supplier || 'ticket')}.${ext(r.data.file)}` : ''])]));
    for (const [i, r] of rc.entries()) if (r.data.file) await addFile('justificatifs', `${i + 1}-${slug(r.data.supplier || 'ticket')}.${ext(r.data.file)}`, r.data.file.path);
  }
  for (const [i, ph] of of('photo').entries()) await addFile('photos', `${String(i + 1).padStart(3, '0')}-${slug(ph.data.caption || fdate(ph.created_at))}.jpg`, ph.data.path);
  for (const pl of of('plan')) for (const [i, v] of (pl.data.versions || []).entries()) await addFile('plans', `${slug(itemTitle(pl))}-v${i + 1}.${ext(v)}`, v.path);
  for (const sk of of('sketch')) if (sk.data.thumb) root.file(`croquis/${slug(itemTitle(sk))}.jpg`, sk.data.thumb.split(',')[1], { base64: true });
  const ids = of('idea');
  if (ids.length) root.file('idees.csv', csv([['Idée', 'Catégorie', 'Lien', 'Notes'], ...ids.map((x) => [ideaTitle(x), x.data.category, x.data.link, x.data.notes])]));

  const blob = await zip.generateAsync({ type: 'blob' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${slug(itemTitle(p))}-${new Date().toISOString().slice(0, 10)}.zip`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(missing ? `Export prêt (${missing} fichier(s) indisponible(s) hors connexion)` : 'Export du projet prêt');
}
