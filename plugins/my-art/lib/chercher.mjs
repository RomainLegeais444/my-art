// Trouver les créations déjà faites, dans les dossiers que l'utilisateur a choisis. Rien n'est copié ni modifié.
import fs from 'node:fs/promises';
import path from 'node:path';
import { empreinteDe, estOeuvre, estVideo, lireMeta } from './galerie.mjs';
import { semblevide } from './icloud.mjs';
import { tailleDe } from './taille.mjs';

const IGNORES = /^(\.|_|node_modules$|Library$|bower_components$|vendor$|dist$|build$|cache$|venv$|__pycache__$)|\.(app|photoslibrary|lproj|xcassets|appiconset|bundle|framework)$/i;
const CAPTURE = /^(capture d.écran|screenshot|screen shot|enregistrement de l.écran|screen recording)/i;
const PETIT = 200;   // plus grand côté, en pixels : en dessous, c'est une vignette ou une icône d'interface

export async function chercher(racine, dossiers) {
  const base = await fs.realpath(racine).catch(() => path.resolve(racine)), trouves = new Map(), refuses = [];
  async function visiter(d, profondeur) {
    let l; try { l = await fs.readdir(d, { withFileTypes: true }); } catch { refuses.push(d); return; }
    for (const e of l) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) { if (!IGNORES.test(e.name) && f !== base && profondeur < 8) await visiter(f, profondeur + 1); }
      else if (e.isFile() && estOeuvre(f) && !/^[._]/.test(e.name) && !CAPTURE.test(e.name.normalize('NFC'))) trouves.set(f, null);
    }
  }
  for (const d of dossiers) await visiter(await fs.realpath(path.resolve(d)).catch(() => { throw new Error(`dossier introuvable : ${d}`); }), 0);

  // Déjà au mur, ou le même fichier en double : seuls les fichiers de même poids sont comparés en entier.
  const parPoids = new Map(), connus = new Set();
  const noter = (n) => parPoids.set(n, (parPoids.get(n) || 0) + 1);
  for (const e of await fs.readdir(base, { withFileTypes: true }).catch(() => [])) if (e.isDirectory()) {
    for (const o of (await lireMeta(path.join(base, e.name)).catch(() => ({}))).mur?.oeuvres || []) for (const v of [o.fichier, ...(o.variantes || [])]) {
      const f = path.join(base, e.name, v), st = await fs.stat(f).catch(() => null);
      if (st) { noter(st.size); connus.add(await empreinteDe(f)); }
    }
  }
  const fiches = []; let petits = 0, doubles = 0, nuage = 0;
  for (const f of trouves.keys()) {
    const st = await fs.stat(f).catch(() => null); if (!st) continue;
    if (semblevide(st)) { nuage++; continue; }   // resté dans iCloud : le télécharger est une décision de l'utilisateur
    noter(st.size); fiches.push({ f, st });
  }
  const garde = [];
  for (const { f, st } of fiches.sort((a, b) => b.st.mtimeMs - a.st.mtimeMs)) {
    const t = await tailleDe(f).catch(() => null);
    if (!t || Math.max(t.w, t.h) < PETIT) { petits++; continue; }
    if (parPoids.get(st.size) > 1) { const e = await empreinteDe(f); if (connus.has(e)) { doubles++; continue; } connus.add(e); }
    garde.push({ fichier: f, w: t.w, h: t.h, video: estVideo(f), date: st.mtime.toISOString().slice(0, 10) });
  }
  return { garde, petits, doubles, nuage, refuses };
}
