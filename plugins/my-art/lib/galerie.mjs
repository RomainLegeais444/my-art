// My Art : les œuvres accrochées au mur de la galerie.
// Une œuvre = la version finale d'une création. Elle vit dans <galerie>/<projet>/projet.json, clé « mur » :
//   { "oeuvres": [{ id, titre, marque, rubrique, type, fichier, empreinte, variantes, pose?, idee?, choix?, retiree? }] }
//   idee : la phrase du cartel ; choix : ce qui l'a fait préférer (jamais montré dans une exposition).
//   empreinte : contenu du fichier au moment de l'accrochage, pour garder cette version quand une autre la remplace.
// Les versions allégées vont dans un cache à part. Décrocher garde la fiche (retiree: true), donc s'annule.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { cheminSur, slugifier } from './chemins.mjs';
import { tailleDe } from './taille.mjs';
import { faireRevenir, semblevide } from './icloud.mjs';
import { sousVerrou } from './verrou.mjs';

export const RUBRIQUES = [
  ['applis', 'Applis'], ['affiches', 'Affiches et posts'], ['logos', 'Logos et icônes'], ['sites', 'Sites'],
  ['ecrans', 'Écrans d’appli'], ['portraits', 'Portraits et bannières'], ['documents', 'Guides et documents'], ['videos', 'Vidéos'],
];
const IMAGES = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
const VIDEOS = ['.mp4', '.mov', '.m4v'];
export const estVideo = (f) => VIDEOS.includes(path.extname(f).toLowerCase());
export const estOeuvre = (f) => estVideo(f) || IMAGES.includes(path.extname(f).toLowerCase());

const lancer = (cmd, args, timeout = 60_000) => new Promise((ok, ko) => {
  const env = { ...process.env, PATH: `${process.env.PATH || ''}:/opt/homebrew/bin:/usr/local/bin` };
  execFile(cmd, args, { timeout, env, encoding: 'buffer', maxBuffer: 5_000_000 }, (e, sortie) => (e ? ko(e) : ok(sortie)));
});

export async function lireMeta(dossier, revenir = faireRevenir) {
  const f = path.join(dossier, 'projet.json');
  try {
    if (semblevide(await fs.stat(f))) await revenir(f, { attente: 8000 });   // vidé par iCloud
    return JSON.parse(await fs.readFile(f, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw new Error('projet.json illisible : ' + e.message);
  }
}
async function ecrireMeta(dossier, meta) {
  const cible = path.join(dossier, 'projet.json'), tmp = `${cible}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(meta, null, 2) + '\n');
  await fs.rename(tmp, cible);
}
async function dossierDe(racine, slug) {
  const d = cheminSur(racine, String(slug || ''));
  if (path.dirname(d) !== path.resolve(racine) || !(await fs.stat(d).catch(() => null))?.isDirectory()) throw new Error(`projet ${slug} introuvable`);
  return d;
}
// ffmpeg allège les images et les vidéos. Absent : la galerie montre les originaux.
let ffmpeg;
export const avecFfmpeg = () => ffmpeg ??= process.env.MY_ART_SANS_FFMPEG ? Promise.resolve(false) : Promise.all(['ffmpeg', 'ffprobe'].map(c => lancer(c, ['-version']))).then(() => true, () => false);
const existe = (f) => fs.stat(f).then(s => s.isFile(), () => false);
// Chemin écrit dans une fiche → chemin absolu, toujours dans projets/.
const absolu = (racine, slug, fichier) => cheminSur(racine, path.join(slug, fichier));

export const empreinteDe = (f) => new Promise((ok, ko) => {
  const h = crypto.createHash('sha1');
  createReadStream(f).on('error', ko).on('data', d => h.update(d)).on('end', () => ok(h.digest('hex')));
});
// Copie d'une ancienne finale, à côté de l'originale : export/01-x.png → export/01-x--avant-1a2b3c4d.png.
const copieDe = (fichier, empreinte) => fichier.replace(/(\.[^.]+)$/, `--avant-${empreinte.slice(0, 8)}$1`);

// Quelle fiche cette demande vise : l'id donné, sinon celle qui montre déjà ce fichier, sinon une nouvelle.
// Un titre déjà pris par un autre fichier est refusé : l'œuvre en place quitterait le mur sans prévenir.
function viser(liste, o) {
  if (o.id) { const id = slugifier(o.id); return { id, i: liste.findIndex(x => x.id === id) }; }
  const meme = liste.findIndex(x => x.fichier === o.fichier);
  if (meme >= 0) return { id: liste[meme].id, i: meme };
  const id = slugifier(o.titre), pris = liste.find(x => x.id === id);
  if (pris) throw new Error(`« ${pris.titre} » porte déjà ce titre (${pris.fichier}) : ajoute --id ${id} pour la remplacer, ou --id un-autre-nom pour une deuxième œuvre`);
  return { id, i: -1 };
}

// Contrôle une demande sans rien écrire. aVenir : le fichier principal sera exporté ensuite, il peut encore manquer.
export async function controler(racine, slug, o, { aVenir = false } = {}) {
  const dossier = await dossierDe(racine, slug);
  const manque = ['fichier', 'titre', 'marque', 'rubrique', 'type'].filter(k => !String(o[k] || '').trim());
  if (manque.length) throw new Error(`il manque : ${manque.join(', ')}`);
  if (!RUBRIQUES.some(([k]) => k === o.rubrique)) throw new Error(`rubrique inconnue : ${o.rubrique} (${RUBRIQUES.map(r => r[0]).join(', ')})`);
  if (!estOeuvre(o.fichier)) throw new Error(`ni une image ni une vidéo : ${o.fichier}`);
  if (estVideo(o.fichier) !== (o.rubrique === 'videos')) throw new Error('une vidéo va dans la rubrique videos, et rien d’autre');
  for (const f of [...(aVenir ? [] : [o.fichier]), ...(o.variantes || [])]) if (!await existe(absolu(racine, slug, f))) throw new Error(`fichier introuvable : ${slug}/${f}`);
  const liste = (await lireMeta(dossier)).mur?.oeuvres || [], avant = liste[viser(liste, o).i];
  if (String(o.choix || '').trim() && !String(o.idee ?? avant?.idee ?? '').trim()) throw new Error('--choix a besoin de l’idée de l’œuvre : ajoute --idee "…"');
  return dossier;
}

// Accroche une version finale. Même œuvre : la fiche est mise à jour, l'ancienne finale rejoint les variantes.
export async function accrocher(racine, slug, demande) {
  const o = { ...demande, fichier: demande.fichier && path.posix.normalize(demande.fichier) };
  const dossier = await controler(racine, slug, o);
  const empreinte = await empreinteDe(absolu(racine, slug, o.fichier));
  return sousVerrou(dossier, async () => {
  const meta = await lireMeta(dossier), mur = meta.mur || {}, liste = mur.oeuvres || [];
  const { id, i } = viser(liste, o), avant = liste[i];
  // Même fichier refait par l'export : garderFinales a mis l'ancienne image de côté.
  const copie = avant?.fichier === o.fichier && avant.empreinte && avant.empreinte !== empreinte ? copieDe(o.fichier, avant.empreinte) : null;
  const gardee = copie && await existe(path.join(dossier, copie)) ? [copie] : [];
  const variantes = [...new Set([...(o.variantes || avant?.variantes || []), ...(avant && avant.fichier !== o.fichier ? [avant.fichier] : []), ...gardee])].filter(f => f !== o.fichier);
  const fiche = { id, titre: o.titre.trim(), marque: o.marque.trim(), rubrique: o.rubrique, type: o.type.trim(), fichier: o.fichier, empreinte, variantes,
    ...(Number.isFinite(o.pose) ? { pose: o.pose } : avant?.pose != null ? { pose: avant.pose } : {}),
    ...cartelDe(o.idee ?? avant?.idee, o.choix ?? (o.idee == null ? avant?.choix : undefined)) };
  if (i < 0) liste.push(fiche); else liste[i] = fiche;
  const { ecarte, ...reste } = mur;
  await ecrireMeta(dossier, { ...meta, mur: { ...reste, oeuvres: liste } });
  return { fiche, remplace: i >= 0 };
  });
}

// Avant un export : met de côté l'image accrochée que cet export va remplacer. Un brouillon refait dix fois ne laisse
// qu'une copie, celle qui était au mur. Rend de quoi effacer les copies inutiles (export identique) une fois fini.
export async function garderFinales(racine, slug, fichiers) {
  const dossier = await dossierDe(racine, slug), copies = [];
  await sousVerrou(dossier, async () => {
    const meta = await lireMeta(dossier);
    let change = false;
    for (const o of meta.mur?.oeuvres || []) {
      if (!fichiers.includes(o.fichier)) continue;
      const original = path.join(dossier, o.fichier), e = await empreinteDe(original).catch(() => null);
      if (!e) continue;
      if (!o.empreinte) { o.empreinte = e; change = true; }   // fiche d'avant l'empreinte
      if (o.empreinte !== e) continue;
      const copie = path.join(dossier, copieDe(o.fichier, e));
      if (await existe(copie)) continue;
      await fs.copyFile(original, copie);
      copies.push({ original, copie, empreinte: e });
    }
    if (change) await ecrireMeta(dossier, meta);
  });
  return async () => { for (const c of copies) if (await empreinteDe(c.original).catch(() => null) === c.empreinte) await fs.rm(c.copie, { force: true }); };
}

const cartelDe = (idee, choix) => { const i = String(idee || '').trim().slice(0, 200), c = String(choix || '').trim().slice(0, 200); return i ? { idee: i, ...(c ? { choix: c } : {}) } : {}; };
// Pose la phrase du cartel ; vide : la retire. Une phrase réécrite garde son « choix », sauf si un autre est donné.
export async function poserCartel(racine, slug, id, idee, choix) {
  const dossier = await dossierDe(racine, slug);
  return sousVerrou(dossier, async () => {
    const meta = await lireMeta(dossier), fiche = meta.mur?.oeuvres?.find(x => x.id === id);
    if (!fiche) throw new Error(`œuvre ${slug}/${id} introuvable`);
    const cartel = cartelDe(idee, choix ?? fiche.choix);
    delete fiche.idee; delete fiche.choix; Object.assign(fiche, cartel);
    await ecrireMeta(dossier, meta);
    return fiche;
  });
}

// Décroche (retiree: true) ou raccroche une œuvre : la fiche et les fichiers restent.
export async function decrocher(racine, slug, id, retiree = true) {
  const dossier = await dossierDe(racine, slug);
  return sousVerrou(dossier, async () => {
  const meta = await lireMeta(dossier);
  const fiche = meta.mur?.oeuvres?.find(x => x.id === id);
  if (!fiche) throw new Error(`œuvre ${slug}/${id} introuvable`);
  if (retiree) fiche.retiree = true; else delete fiche.retiree;
  await ecrireMeta(dossier, meta);
  return fiche;
  });
}

// Projet sans œuvre au mur, avec la raison (brouillon, essai, ancien logo…).
export async function ecarter(racine, slug, raison) {
  const dossier = await dossierDe(racine, slug);
  await sousVerrou(dossier, async () => {
    const meta = await lireMeta(dossier);
    await ecrireMeta(dossier, { ...meta, mur: { ...(meta.mur || {}), ecarte: String(raison || '').trim() || 'pas au mur' } });
  });
}

// revenir et delaiApercu : remplacés par les tests.
export function creerGalerie({ racine, cache, revenir = faireRevenir, delaiApercu = 180_000 }) {
  const rates = new Map();   // aperçu vidéo impossible → heure de l'échec : pas de nouvel essai avant dix minutes
  const mesures = new Map();   // chemin|date|taille → { w, h, icone }
  const enCours = new Map();
  let actifs = 0; const file = [];
  const tour = async (f) => {
    if (actifs >= 4) await new Promise(ok => file.push(ok)); else actifs++;
    try { return await f(); } finally { const s = file.shift(); if (s) s(); else actifs--; }
  };
  const fichierMesures = path.join(cache, 'mesures.json');
  const lues = fs.readFile(fichierMesures, 'utf8').then(t => { for (const [k, v] of Object.entries(JSON.parse(t))) mesures.set(k, v); }).catch(() => {});
  const cle = (f, st) => `${f}|${Math.round(st.mtimeMs)}|${st.size}`;

  async function mesurer(f, st) {
    const k = cle(f, st);
    if (mesures.has(k)) return mesures.get(k);
    const m = await tour(async () => {
      if (semblevide(st)) await revenir(f, { attente: 8000 });
      if (!await avecFfmpeg()) return tailleDe(f);
      const s = JSON.parse(String(await lancer('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:stream_side_data=rotation:stream_tags=rotate', '-of', 'json', f]))).streams?.[0] || {};
      // Vidéo de téléphone : codée couchée, avec une rotation que ffmpeg et le navigateur appliquent.
      const tourne = Number(s.side_data_list?.find(d => d.rotation != null)?.rotation ?? s.tags?.rotate ?? 0);
      const [w, h] = Math.abs(tourne) % 180 === 90 ? [s.height, s.width] : [s.width, s.height];
      if (!w || !h) throw new Error(`taille illisible : ${f}`);
      // Icône détourée : le coin est transparent.
      const coin = estVideo(f) ? null : await lancer('ffmpeg', ['-v', 'error', '-i', f, '-frames:v', '1', '-vf', 'format=rgba,crop=2:2:0:0', '-f', 'rawvideo', '-']).catch(() => null);
      return { w, h, icone: !!coin && coin[3] < 40 };
    });
    mesures.set(k, m);
    return m;
  }

  async function lister() {
    await lues;
    const avant = mesures.size, projets = [], oeuvres = [], illisibles = [];
    for (const e of await fs.readdir(racine, { withFileTypes: true }).catch(() => [])) {
      if (!e.isDirectory() || /^[._]/.test(e.name)) continue;
      const meta = await lireMeta(path.join(racine, e.name), revenir).catch(x => {
        console.warn(`[my art] ${e.name} :`, x.message); illisibles.push({ projet: e.name, erreur: x.message }); return null;
      });
      if (!meta) continue;
      const au = (meta.mur?.oeuvres || []).filter(o => !o.retiree);
      projets.push({ projet: e.name, titre: meta.titre || e.name, oeuvres: au.length, retirees: (meta.mur?.oeuvres || []).length - au.length, ecarte: meta.mur?.ecarte || '' });
      for (const o of au) oeuvres.push([e.name, o]);
    }
    const adresse = (rel, st, t) => `/mur/${rel.split(path.sep).map(encodeURIComponent).join('/')}?t=${t}&d=${Math.round(st.mtimeMs)}`;
    const liste = await Promise.all(oeuvres.map(async ([slug, o]) => {
      try {
        const f = absolu(racine, slug, o.fichier), st = await fs.stat(f), rel = path.relative(path.resolve(racine), f), video = estVideo(f);
        const v = [];
        for (const x of o.variantes || []) {
          const a = absolu(racine, slug, x), s = await fs.stat(a).catch(() => null);
          if (s) { const r = path.relative(path.resolve(racine), a); v.push({ p: adresse(r, s, 'p'), g: adresse(r, s, 'g') }); }
        }
        const pose = o.pose ? `&pose=${o.pose}` : '';
        return { id: `${slug}~${o.id}`, projet: slug, r: o.rubrique, m: o.marque, t: o.titre, ty: o.type, ...await mesurer(f, st), d: Math.round(st.mtimeMs / 1000), src: f,
          p: adresse(rel, st, 'p'), g: adresse(rel, st, 'g'), v, ...(video ? { video: true, a: adresse(rel, st, 'a') + pose } : {}), ...cartelDe(o.idee, o.choix) };
      } catch (e) { console.warn(`[my art] ${slug}/${o.id} :`, e.message); return { manque: `${slug}/${o.id}` }; }
    }));
    if (mesures.size !== avant) await fs.mkdir(cache, { recursive: true }).then(() => fs.writeFile(fichierMesures, JSON.stringify(Object.fromEntries(mesures)))).catch(() => {});
    return { rubriques: RUBRIQUES, oeuvres: liste.filter(o => !o.manque).sort((a, b) => b.d - a.d), manquantes: liste.filter(o => o.manque).map(o => o.manque), illisibles, projets };
  }

  // Version allégée d'un fichier : t = p (vignette), g (grand format), a (affiche d'une vidéo), o (original, pour copier).
  async function leger(rel, t, pose = 0) {
    const f = cheminSur(racine, rel), st = await fs.stat(f).catch(() => null);
    if (!st?.isFile() || !estOeuvre(f) || !['p', 'g', 'a', 'o'].includes(t)) throw Object.assign(new Error('introuvable'), { statut: 404 });
    const video = estVideo(f);
    if (t === 'o') return f;
    if (video && t === 'g') return f;                                   // la vraie vidéo
    if (path.extname(f).toLowerCase() === '.gif' && t === 'g') return f;  // l'animation
    if (!await avecFfmpeg()) { if (video && t === 'a') throw Object.assign(new Error('introuvable'), { statut: 404 }); return f; }
    await lues;
    const m = await mesurer(f, st), max = t === 'g' ? 1800 : 720, instant = t === 'a' ? Math.max(0, Math.min(Number(pose) || 1, 600)) : 0;
    const ext = video ? (t === 'a' ? '.jpg' : '.mp4') : m.icone ? '.png' : '.jpg';
    if (!video && Math.max(m.w, m.h) <= max && st.size < 400_000) return f;
    const sortie = path.join(cache, crypto.createHash('sha1').update(`${cle(f, st)}|${t}|${instant}`).digest('hex').slice(0, 24) + ext);
    if (await existe(sortie)) return sortie;
    if (Date.now() - (rates.get(sortie) ?? -Infinity) < 600_000) return f;
    if (semblevide(st)) await revenir(f, { attente: 20_000 });
    if (!enCours.has(sortie)) enCours.set(sortie, tour(async () => {
      await fs.mkdir(cache, { recursive: true });
      const tmp = sortie.replace(ext, `.${crypto.randomBytes(3).toString('hex')}.tmp${ext}`);
      const taille = `scale='if(gte(iw,ih),min(iw,${max}),-2)':'if(gte(iw,ih),-2,min(ih,${max}))':flags=lanczos`;
      const args = video && t === 'p'
        ? ['-t', '90', '-i', f, '-an', '-vf', `${taille},scale=trunc(iw/2)*2:trunc(ih/2)*2`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']
        : [...(instant ? ['-ss', String(instant)] : []), '-i', f, '-frames:v', '1', '-vf', taille, ...(ext === '.jpg' ? ['-q:v', '3'] : [])];
      try { await lancer('ffmpeg', ['-v', 'error', '-y', ...args, tmp], video && t === 'p' ? delaiApercu : 180_000); await fs.rename(tmp, sortie); }
      catch (e) {
        await fs.rm(tmp, { force: true });
        if (!video || t !== 'p') throw e;
        console.warn(`[my art] aperçu de ${rel} impossible, l'original est servi :`, e.killed ? 'trop long' : e.message);
        rates.set(sortie, Date.now());
        return f;
      }
      return sortie;
    }).finally(() => enCours.delete(sortie)));
    return enCours.get(sortie);
  }

  // Prépare d'avance les versions allégées, pour que la galerie s'ouvre sans attendre.
  async function prechauffer() {
    const { oeuvres } = await lister();
    const demandes = oeuvres.flatMap(o => [o.p, o.g, o.a, ...o.v.flatMap(v => [v.p, v.g])].filter(Boolean));
    await Promise.all(demandes.map(a => { const u = new URL(a, 'http://x'); return leger(decodeURIComponent(u.pathname.slice(5)), u.searchParams.get('t'), u.searchParams.get('pose')).catch(e => console.warn('[my art]', e.message)); }));
    return demandes.length;
  }
  return { lister, leger, prechauffer };
}
