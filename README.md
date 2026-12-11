# Atelier Guigui

Carnet d'atelier numérique de Guillaume (menuiserie, ébénisterie, agencement).
Application web installable (PWA) : téléphone Android, iPad et ordinateur.

- Données : Supabase (table `items`, règles d'accès par compte), photos dans l'espace privé `fichiers`.
- Hors connexion : tout est enregistré sur l'appareil puis synchronisé au retour du réseau.
- Base de données à créer une fois : `supabase/schema.sql`.
- Aperçu sans compte (rien n'est envoyé) : ajouter `?demo` à l'adresse.

Étape 1 : tableau de bord, projets et dossiers, listes (simples, matériel, fabrication), carnet de notes, photos, éléments à classer, recherche, corbeille.
