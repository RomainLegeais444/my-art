// Chemins et noms de fichiers.
import path from 'node:path';

// Chemin sous la racine, jamais au-dessus.
export function cheminSur(racine, ...parts) {
  const base = path.resolve(racine), cible = path.resolve(base, ...parts);
  if (cible !== base && !cible.startsWith(base + path.sep)) throw new Error('chemin interdit');
  return cible;
}
export function slugifier(texte) {
  return String(texte).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'oeuvre';
}
