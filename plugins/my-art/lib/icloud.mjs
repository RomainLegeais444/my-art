// Fichiers vidés par iCloud (« Optimiser le stockage du Mac ») : macOS remplace un fichier peu utilisé par une coquille
// vide. La galerie le fait revenir avant de le lire.
import fs from 'node:fs';
import { execFile } from 'node:child_process';

const executer = (cmd, args) => new Promise((ok, ko) => execFile(cmd, args, { timeout: 30_000 }, (e, sortie) => e ? ko(e) : ok(String(sortie))));
// Encore vidé ? Dans le doute (find en échec ou trop lent), on répond oui : jamais un faux « revenu ».
const encoreVide = (fichier, exec = executer) => exec('find', [fichier, '-flags', '+dataless']).then(s => s.trim() !== '', () => true);
const pause = (ms) => new Promise(ok => setTimeout(ok, ms));
const lectureFlux = (fichier) => new Promise((ok, ko) => fs.createReadStream(fichier).on('error', ko).on('end', ok).resume());

// Signe d'un fichier sans contenu sur le disque (stat déjà fait, aucun processus lancé) : taille annoncée, zéro bloc.
// Un petit fichier compressé par APFS n'a aucun bloc non plus : faireRevenir le confirme par find avant d'agir.
export const semblevide = (st) => process.platform === 'darwin' && st.isFile() && st.size > 0 && st.blocks === 0;

// Téléchargements en cours, par chemin : dix demandes du même logo partagent un seul brctl et une seule attente.
const enCours = new Map();

// Faire revenir un fichier. Depuis un terminal, le lire suffit. Lancé en tâche de fond, macOS peut
// l'interdire (erreur -11) : on demande alors le
// téléchargement au démon d'iCloud (brctl download), puis on attend que le fichier soit plein (`attente` au plus).
// Un fichier qui n'est pas vidé (petit fichier compressé) revient tout de suite, sans être lu.
export function faireRevenir(fichier, { attente = 60_000, intervalle = 500, exec = executer, lire = lectureFlux } = {}) {
  const deja = enCours.get(fichier);
  if (deja) return deja;
  const travail = (async () => {
    if (!await encoreVide(fichier, exec)) return;
    try { await lire(fichier); if (!await encoreVide(fichier, exec)) return; }
    catch (e) { if (e.code === 'ENOENT') throw e; }
    await exec('brctl', ['download', fichier]);
    for (const fin = Date.now() + attente; Date.now() < fin; await pause(intervalle)) {
      if (!await encoreVide(fichier, exec)) return;
    }
    throw Object.assign(new Error('toujours vidé après le téléchargement (hors ligne ?)'), { code: 'ETIMEDOUT' });
  })().finally(() => enCours.delete(fichier));
  enCours.set(fichier, travail);
  return travail;
}
