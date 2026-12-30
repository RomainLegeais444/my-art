#!/usr/bin/env node
// La commande my-art, utilisée par l'IA ou à la main. Aide : node my-art.mjs aide
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { creerGalerie, decrocher, poserCartel, avecFfmpeg, RUBRIQUES } from '../lib/galerie.mjs';
import { chercher } from '../lib/chercher.mjs';
import { deposer } from '../lib/deposer.mjs';
import { VERSION, PORT, RACINE, CACHE, lireReglages, ecrireReglages } from '../lib/reglages.mjs';

const AIDE = `My Art ${VERSION} : la galerie de tes créations, sur ta machine.

  ouvrir [--sans-navigateur]     démarre la galerie et l'ouvre
  arreter                        l'arrête
  accrocher <fichier> --titre "…" --marque "…" --rubrique … --type "…"
            [--idee "l'idée en une phrase"] [--choix "pourquoi cette version"]
            [--variante autre.png]… [--id nom] [--projet nom] [--pose secondes]
  chercher <dossier>…            les images et vidéos à importer, les plus récentes d'abord [--limite 60]
  importer <liste.json>          accroche une liste : [{ "fichier", "titre", "marque", "rubrique", "type", "idee"? }]
  liste                          les œuvres au mur, avec leur nom projet/id
  decrocher <projet/id>          la retire du mur, le fichier reste (raccrocher annule)
  cartel <projet/id> "phrase"    change la phrase du cartel
  nom "…"                        le nom affiché au début d'une exposition
  etat                           version, adresse, dossier, ffmpeg

Rubriques : ${RUBRIQUES.map(r => r[0]).join(', ')}
Fichiers : PNG, JPG, WebP, GIF, MP4, MOV, M4V. Galerie : ${RACINE}`;

const [commande, ...args] = process.argv.slice(2), options = { variantes: [] }, reste = [];
const sortir = (m) => { console.error(m); process.exit(2); };
for (let i = 0; i < args.length; i++) {
  const m = /^--(titre|marque|rubrique|type|variante|pose|limite|id|projet|idee|choix)$/.exec(args[i]);
  if (args[i] === '--sans-navigateur') options.muet = true;
  else if (!m) { if (args[i].startsWith('--')) sortir(`option inconnue : ${args[i]}`); reste.push(args[i]); }
  else if (args[i + 1] == null) sortir(`valeur manquante après ${args[i]}`);
  else if (m[1] === 'variante') options.variantes.push(args[++i]); else options[m[1]] = args[++i];
}
const pause = (ms) => new Promise(ok => setTimeout(ok, ms));

// La galerie déjà ouverte, si c'est bien elle qui répond, et pour ce dossier.
async function enMarche() {
  const { port } = await fs.readFile(path.join(CACHE, 'serveur.json'), 'utf8').then(JSON.parse).catch(() => ({}));
  for (const p of new Set([port, PORT].filter(Boolean))) {
    const url = `http://127.0.0.1:${p}`, s = await fetch(url + '/api/sante', { signal: AbortSignal.timeout(2000) }).then(r => r.json()).catch(() => null);
    if (s?.app === 'my-art' && s.racine === RACINE) return { url, ...s };
  }
}
async function arreter(s) {
  await fetch(s.url + '/api/arreter', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  for (let i = 0; i < 50 && await enMarche(); i++) await pause(100);
}
async function ouvrir() {
  let s = await enMarche();
  if (s && s.version !== VERSION) { await arreter(s); s = null; }   // plugin mis à jour
  if (!s) {
    await fs.mkdir(CACHE, { recursive: true });
    const journal = await fs.open(path.join(CACHE, 'serveur.log'), 'w');
    spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], { detached: true, stdio: ['ignore', journal.fd, journal.fd] }).unref();
    for (let i = 0; i < 100 && !(s = await enMarche()); i++) await pause(100);
    await journal.close();
    if (!s) sortir(`My Art ne démarre pas :\n${await fs.readFile(path.join(CACHE, 'serveur.log'), 'utf8')}`);
  }
  if (!options.muet) {
    const [cmd, a] = process.platform === 'darwin' ? ['open', [s.url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', s.url]] : ['xdg-open', [s.url]];
    spawn(cmd, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  }
  console.log(`My Art est ouvert : ${s.url}`);
  const { oeuvres } = await fetch(s.url + '/api/galerie').then(r => r.json()).catch(() => ({}));
  if (oeuvres && !oeuvres.length) console.log('Le mur est vide : propose à l’utilisateur d’importer ses créations.');
}
const cible = () => { const [projet, id, trop] = String(reste[0] || '').split('/'); if (!projet || !id || trop) sortir('donne le nom projet/id, comme dans la commande liste'); return [projet, id]; };

try {
  if (commande === 'ouvrir') await ouvrir();
  else if (commande === 'arreter') { const s = await enMarche(); if (s) await arreter(s); console.log(s ? 'My Art est arrêté' : 'My Art était déjà arrêté'); }
  else if (commande === 'accrocher') {
    if (!reste[0]) sortir('donne le fichier à accrocher');
    const pose = options.pose == null ? undefined : Number(options.pose);
    if (pose !== undefined && !(pose >= 0)) sortir('--pose attend un nombre de secondes');
    const r = await deposer(RACINE, reste[0], { ...options, pose });
    console.log(`${r.remplace ? 'Mise à jour' : 'Accrochée'} : ${r.fiche.titre} (${r.projet}/${r.fiche.id}), ${r.fiche.variantes.length} variante(s)`);
    const s = await enMarche(); console.log(s ? `${s.url}/#oeuvre=${r.projet}~${r.fiche.id}` : 'Pour la voir : my-art.mjs ouvrir');
  } else if (commande === 'chercher') {
    if (!reste.length) sortir('donne au moins un dossier, choisi par l’utilisateur');
    const n = options.limite == null ? 60 : Number(options.limite); if (!(n > 0)) sortir('--limite attend un nombre');
    const r = await chercher(RACINE, reste), l = r.garde.slice(0, n);
    for (const x of l) console.log(`${x.date} ${x.video ? 'vidéo' : 'image'} ${x.w}x${x.h} ${x.fichier}`);
    console.log(`${r.garde.length} création(s) possible(s)${l.length < r.garde.length ? `, ${l.length} montrée(s) : --limite ${r.garde.length} pour tout voir` : ''}. Écartées : ${r.petits} trop petite(s) ou illisible(s), ${r.doubles} déjà au mur ou en double, ${r.nuage} restée(s) dans iCloud.`);
    for (const d of r.refuses) console.log(`DOSSIER NON LU (accès refusé) : ${d}`);
  } else if (commande === 'importer') {
    if (!reste[0]) sortir('donne le fichier de la liste');
    let l; try { l = JSON.parse(await fs.readFile(reste[0], 'utf8')); } catch (e) { sortir(`liste illisible : ${e.message}`); }
    if (!Array.isArray(l) || !l.length) sortir('la liste doit être un tableau JSON non vide');
    let ok = 0;
    for (const x of l) try {
      if (!x || typeof x.fichier !== 'string') throw new Error('il manque : fichier');
      const r = await deposer(RACINE, x.fichier, x); ok++; console.log(`Accrochée : ${r.fiche.titre} (${r.projet}/${r.fiche.id})`);
    } catch (e) { console.log(`REFUSÉE : ${x?.fichier || JSON.stringify(x)} : ${e.message}`); }
    console.log(`${ok} accrochée(s) sur ${l.length}`); if (ok < l.length) process.exitCode = 1;
  } else if (commande === 'liste') {
    const { oeuvres, manquantes, illisibles } = await creerGalerie({ racine: RACINE, cache: CACHE }).lister();
    for (const o of oeuvres) console.log(`${o.id.replace('~', '/')} : ${o.t} (${o.m}, ${o.ty})`);
    if (!oeuvres.length) console.log('Le mur est vide');
    for (const m of manquantes) console.log(`FICHIER PERDU : ${m}`);
    for (const p of illisibles) console.log(`ILLISIBLE : ${p.projet}, ${p.erreur}`);
  } else if (commande === 'decrocher' || commande === 'raccrocher') {
    const f = await decrocher(RACINE, ...cible(), commande === 'decrocher'); console.log(`${commande === 'decrocher' ? 'Décrochée' : 'Raccrochée'} : ${f.titre}`);
  } else if (commande === 'cartel') {
    if (reste[1] == null) sortir('donne la phrase, ou "" pour vider le cartel');
    const f = await poserCartel(RACINE, ...cible(), reste[1], options.choix); console.log(`Cartel de ${f.titre} : ${f.idee || 'vide'}`);
  } else if (commande === 'nom') { if (!reste[0]?.trim()) sortir('donne un nom'); await ecrireReglages(RACINE, { nom: reste[0].trim().slice(0, 80) }); console.log(`Nom de la galerie : ${reste[0].trim()}`); }
  else if (commande === 'etat') { const s = await enMarche(); console.log(`Version : ${VERSION}\nAdresse : ${s ? s.url : 'arrêté'}\nGalerie : ${RACINE}\nNom : ${(await lireReglages(RACINE)).nom || 'non choisi'}\nffmpeg : ${await avecFfmpeg() ? 'oui' : 'non, les originaux sont montrés tels quels'}`); }
  else if (!commande || commande === 'aide' || commande === '--help') console.log(AIDE);
  else sortir(`commande inconnue : ${commande}\n\n${AIDE}`);
} catch (e) { sortir(e.message); }
