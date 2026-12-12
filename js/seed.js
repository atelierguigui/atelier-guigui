// Deux modèles de projet proposés au départ. Ce sont des projets « modèle » normaux :
// Guillaume peut les modifier ou les supprimer. Identifiants fixes = jamais créés en double.
import { store } from './store.js';

const ID = (n) => `a7e1c000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let k = 0;
const e = (text, extra = {}) => ({ id: crypto.randomUUID(), text, done: false, ...extra });
const sec = (text) => ({ id: crypto.randomUUID(), text, section: true });

const MODELES = [
  {
    id: ID(1), name: 'Modèle – Menuiserie intérieure',
    description: 'Placard, bibliothèque, meuble sur mesure : du relevé à la pose.',
    folders: [[ID(11), 'Relevés et plans'], [ID(12), 'Fabrication'], [ID(13), 'Pose'], [ID(14), 'Achats']],
    lists: [
      [ID(21), null, 'Préparation', 'simple', [e('Relevé de cotes sur place'), e('Valider le plan avec le client'), e('Choisir matériaux et finitions'), e('Commander les panneaux'), e('Commander la quincaillerie'), e('Fixer la date de pose')]],
      [ID(22), ID(14), 'Matériel et fournitures', 'materiel', [
        sec('Panneaux'), e('Panneaux', { need: 4, have: 0, dims: '2800 × 2070 × 19' }), e('Chants', { need: 1, have: 0 }),
        sec('Quincaillerie'), e('Charnières', { need: 8, have: 0 }), e('Coulisses de tiroir', { need: 4, have: 0 }), e('Visserie', { need: 1, have: 0 }),
        sec('Finition'), e('Colle à bois', { need: 1, have: 0 }), e('Vernis ou huile', { need: 1, have: 0 })]],
      [ID(23), ID(12), 'Pièces à fabriquer', 'fabrication', [
        sec('Caisson'), e('Côtés', { total: 2, made: 0 }), e('Dessus et dessous', { total: 2, made: 0 }), e('Fond', { total: 1, made: 0 }), e('Étagères', { total: 4, made: 0 }),
        sec('Façades'), e('Portes', { total: 2, made: 0 }), e('Tiroirs', { total: 2, made: 0 })]],
      [ID(24), ID(13), 'Outils à emporter', 'simple', [e('Visseuse et batteries chargées'), e('Niveau et mètre'), e('Scie plongeante et rail'), e('Serre-joints'), e('Cales'), e('Aspirateur'), e('Bâches de protection')]],
      [ID(25), ID(13), 'Pose et vérifications', 'simple', [e('Protéger le sol'), e('Vérifier niveau et aplomb'), e('Fixer au mur'), e('Régler portes et tiroirs'), e('Nettoyer'), e('Photos de fin de chantier'), e('Réception avec le client')]],
    ],
    notes: [],
  },
  {
    id: ID(2), name: 'Modèle – Dalle béton',
    description: 'Dalle extérieure ou intérieure : implantation, coffrage, coulage.',
    folders: [[ID(31), 'Plans et implantation'], [ID(32), 'Photos'], [ID(33), 'Achats']],
    lists: [
      [ID(41), ID(33), 'Matériel', 'materiel', [
        sec('Béton'), e('Ciment (sacs de 35 kg)', { need: 0, have: 0 }), e('Sable (m³)', { need: 0, have: 0 }), e('Gravier (m³)', { need: 0, have: 0 }),
        sec('Préparation'), e('Hérisson / cailloux (m³)', { need: 0, have: 0 }), e('Film polyane', { need: 1, have: 0 }),
        sec('Coffrage et armature'), e('Planches de coffrage', { need: 0, have: 0 }), e('Piquets', { need: 0, have: 0 }), e('Treillis soudé', { need: 0, have: 0 }), e('Cales à béton', { need: 0, have: 0 })]],
      [ID(42), null, 'Étapes', 'simple', [
        sec('Préparation'), e('Implantation et piquetage'), e('Terrassement'), e('Hérisson compacté'), e('Film polyane'),
        sec('Coffrage'), e('Pose du coffrage de niveau'), e('Treillis posé sur cales'),
        sec('Coulage'), e('Coulage du béton'), e('Tirer à la règle'), e('Talocher / lisser'), e('Arroser pendant la prise'), e('Décoffrer')]],
      [ID(43), null, 'Outils', 'simple', [e('Bétonnière'), e('Brouette'), e('Règle alu'), e('Taloche'), e('Niveau laser'), e('Pelle et râteau'), e('Plaque vibrante')]],
    ],
    notes: [[ID(51), null, 'Dimensions de la dalle', '<div>Longueur : … m</div><div>Largeur : … m</div><div>Épaisseur : … cm</div><div>Surface : … m²</div><div>Volume de béton : … m³</div>']],
  },
];

export async function seedTemplates() {
  if (store.get(ID(1)) || store.get(ID(2))) return; // déjà présents (ou supprimés volontairement)
  for (const m of MODELES) {
    await store.insert({ id: m.id, kind: 'project', data: { name: m.name, description: m.description, status: 'preparer', isTemplate: true } });
    let i = 0;
    for (const [id, name] of m.folders) await store.insert({ id, kind: 'folder', project_id: m.id, position: i++, data: { name } });
    for (const [id, parent, name, type, entries] of m.lists) await store.insert({ id, kind: 'list', project_id: m.id, parent_id: parent, position: i++, data: { name, type, entries, hideDone: false } });
    for (const [id, parent, title, body] of m.notes) await store.insert({ id, kind: 'note', project_id: m.id, parent_id: parent, position: i++, data: { title, body } });
  }
}

const STARTER_TOOLS = {
  'Base menuiserie': ['Visseuse', 'Tournevis', 'Mètre', 'Crayon de menuisier', 'Équerre', 'Niveau', 'Serre-joints', 'Cutter', 'Ciseaux à bois', 'Maillet'],
  'Électroportatif': ['Scie plongeante et rail', 'Scie sauteuse', 'Défonceuse', 'Ponceuse', 'Raboteuse', 'Perforateur'],
  'Maçonnerie': ['Truelle', 'Auge', 'Taloche', 'Règle alu', 'Bétonnière', 'Malaxeur'],
  'Sécurité': ['Lunettes', 'Casque antibruit', 'Masque', 'Gants'],
};
export async function seedTools() {
  if (store.get(ID(1000))) return; // déjà proposé une fois
  let n = 0;
  for (const [category, names] of Object.entries(STARTER_TOOLS)) {
    for (const name of names) await store.insert({ id: ID(1000 + n), kind: 'tool', position: n++, data: { name, category, notes: '' } });
  }
}
