// La commande et le serveur, comme chez quelqu'un qui vient d'installer le plugin. Aucun outil à installer pour ces tests.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import http from 'node:http';
import { execFileSync, spawnSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tailleDe } from '../plugins/my-art/lib/taille.mjs';

const ICI = path.join(import.meta.dirname, '..'), PLUGIN = path.join(ICI, 'plugins/my-art');
const base = await fs.mkdtemp(path.join(os.tmpdir(), 'myart commande ')), racine = path.join(base, 'My Art');
const env = { ...process.env, MY_ART_DOSSIER: racine, MY_ART_CACHE: path.join(base, 'cache'), MY_ART_PORT: String(20000 + process.pid % 20000), MY_ART_SANS_FFMPEG: '1' };
const cmd = path.join(PLUGIN, 'bin/my-art.mjs');
const lancer = (...a) => execFileSync(process.execPath, [cmd, ...a], { env, encoding: 'utf8' });
const rate = (...a) => { const r = spawnSync(process.execPath, [cmd, ...a], { env, encoding: 'utf8' }); assert.equal(r.status, 2, r.stdout); return r.stderr; };
const lire = async (p) => JSON.parse(await fs.readFile(path.join(racine, p, 'projet.json'), 'utf8'));
function png(w, h, [r, v, b, a = 255]) {
  const bloc = (n, d) => { const t = Buffer.concat([Buffer.from(n), d]), o = Buffer.alloc(8 + t.length); o.writeUInt32BE(d.length); t.copy(o, 4); o.writeUInt32BE(zlib.crc32(t), 4 + t.length); return o; };
  const tete = Buffer.alloc(13); tete.writeUInt32BE(w); tete.writeUInt32BE(h, 4); tete[8] = 8; tete[9] = 6;
  const ligne = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(w).fill(Buffer.from([r, v, b, a])))]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), bloc('IHDR', tete), bloc('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(ligne)))), bloc('IEND', Buffer.alloc(0))]);
}
const image = async (nom, couleur, w = 60, h = 40) => { const f = path.join(base, nom); await fs.writeFile(f, png(w, h, couleur)); return f; };
const fiche = ['--marque', 'Marée', '--rubrique', 'affiches', '--type', 'Affiche'];
after(async () => { try { lancer('arreter'); } finally { await fs.rm(base, { recursive: true, force: true }); } });

test('accrocher : copie le fichier, garde l’original, puis l’ancienne version devient une variante', async () => {
  const a = await image('a.png', [200, 0, 0]), b = await image('b.png', [0, 0, 200]), c = await image('c.png', [0, 200, 0]);
  assert.match(lancer('accrocher', a, '--titre', 'La mer', ...fiche, '--idee', 'Une vague.', '--variante', c), /Accrochée : La mer \(maree\/la-mer\), 1 variante/);
  assert.match(lancer('accrocher', a, '--titre', 'La mer', ...fiche), /Mise à jour.*1 variante/);
  assert.match(rate('accrocher', b, '--titre', 'La mer', ...fiche), /--id la-mer/);
  assert.match(lancer('accrocher', b, '--titre', 'La mer', '--id', 'la-mer', ...fiche), /Mise à jour.*2 variante/);
  const o = (await lire('maree')).mur.oeuvres; assert.equal(o.length, 1); assert.equal(o[0].idee, 'Une vague.');
  for (const v of o[0].variantes) await fs.stat(path.join(racine, 'maree', v));
  assert.deepEqual(await fs.readFile(path.join(racine, 'maree', o[0].fichier)), await fs.readFile(b)); await fs.stat(a);
});

test('refus : rubrique inconnue, fichier absent, texte, vidéo mal rangée, option fausse, et aucun dossier laissé', async () => {
  const a = await image('d.png', [1, 2, 3]), t = path.join(base, 'x.txt'); await fs.writeFile(t, 'x');
  const f = ['--titre', 'X', '--marque', 'Refus', '--type', 'T', '--rubrique'];
  assert.match(rate('accrocher', a, ...f, 'autre'), /rubrique inconnue/); assert.match(rate('accrocher', a + 'x', ...f, 'affiches'), /introuvable/);
  assert.match(rate('accrocher', t, ...f, 'affiches'), /ni une image/); assert.match(rate('accrocher', a, ...f, 'videos'), /vidéo/);
  assert.match(rate('accrocher', a, ...f, 'affiches', '--titr', 'y'), /option inconnue/); assert.match(rate('accrocher', a, ...f, 'affiches', '--choix', 'y'), /--idee/);
  await assert.rejects(fs.stat(path.join(racine, 'refus')));
});

test('décrocher, raccrocher, cartel, nom', async () => {
  lancer('decrocher', 'maree/la-mer'); assert.match(lancer('liste'), /vide/); lancer('raccrocher', 'maree/la-mer'); assert.match(lancer('liste'), /maree\/la-mer : La mer/);
  lancer('cartel', 'maree/la-mer', 'Deux vagues.'); assert.equal((await lire('maree')).mur.oeuvres[0].idee, 'Deux vagues.');
  lancer('nom', 'Ada'); assert.match(lancer('etat'), /Nom : Ada/); assert.match(rate('decrocher', '../x/y'), /projet\/id/);
});

test('ouvrir et arrêter : un seul serveur, fermé aux autres sites et aux autres dossiers', async () => {
  const url = lancer('ouvrir', '--sans-navigateur').match(/http\S+/)[0]; assert.equal(lancer('ouvrir', '--sans-navigateur').match(/http\S+/)[0], url);
  const d = await (await fetch(url + '/api/galerie')).json(); assert.equal(d.artiste, 'Ada'); assert.deepEqual([d.oeuvres[0].w, d.oeuvres[0].h], [60, 40]);
  assert.equal((await fetch(url + d.oeuvres[0].g)).headers.get('content-type'), 'image/png');
  const statut = (chemin, headers = {}, method = 'GET') => new Promise((ok, ko) => http.request(url, { path: chemin, method, headers }, r => { r.resume(); ok(r.statusCode); }).on('error', ko).end(method === 'POST' ? '{}' : undefined));
  assert.equal(await statut('/api/galerie', { host: 'mechant.test' }), 403); assert.equal(await statut('/api/galerie', { origin: 'https://mechant.test' }), 403);
  assert.equal(await statut('/api/galerie', { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'no-cors' }), 403); assert.equal(await statut('/api/arreter', { 'content-type': 'text/plain' }, 'POST'), 415);
  assert.equal(await statut('/mur/..%2f..%2fetc%2fpasswd'), 403); assert.equal(await statut('/static/myart/..%2fserver.mjs'), 403); assert.equal(await statut('/mur/maree/projet.json'), 404);
  await fs.writeFile(path.join(base, 'secret.png'), png(2, 2, [0, 0, 0])); await fs.symlink(path.join(base, 'secret.png'), path.join(racine, 'maree', 'lien.png')); assert.equal(await statut('/mur/maree/lien.png'), 404);
  assert.match(lancer('arreter'), /est arrêté/); assert.match(lancer('arreter'), /déjà arrêté/);
});

test('plusieurs accrochages en même temps : aucune œuvre perdue', async () => {
  const f = await Promise.all([...Array(8)].map((_, i) => image(`p${i}.png`, [i * 20, 0, 0])));
  await Promise.all(f.map((x, i) => promisify(execFile)(process.execPath, [cmd, 'accrocher', x, '--titre', `Vague ${i}`, '--marque', 'Ensemble', '--rubrique', 'logos', '--type', 'Logo'], { env })));
  assert.equal((await lire('ensemble')).mur.oeuvres.length, 8);
});

test('taille lue sans ffmpeg : icône détourée, photo et film tournés par le téléphone', async () => {
  assert.deepEqual(await tailleDe(await image('i.png', [0, 0, 0, 0], 9, 9)), { w: 9, h: 9, icone: true });
  const exif = Buffer.from('ffe100224578696600004d4d002a00000008000101120003000000010006000000000000', 'hex'), sof = Buffer.from('ffc0001108001e0028030111000211010311010000000000', 'hex');
  const j = path.join(base, 'j.jpg'); await fs.writeFile(j, Buffer.concat([Buffer.from('ffd8', 'hex'), exif, sof])); assert.deepEqual(await tailleDe(j), { w: 30, h: 40, icone: false });
  const boite = (n, d) => { const b = Buffer.alloc(8); b.writeUInt32BE(8 + d.length); b.write(n, 4); return Buffer.concat([b, d]); }, tk = Buffer.alloc(84); tk.writeInt32BE(0x10000, 44); tk.writeUInt32BE(1920 << 16 >>> 0, 76); tk.writeUInt32BE(1080 << 16 >>> 0, 80);
  const v = path.join(base, 'v.mp4'); await fs.writeFile(v, Buffer.concat([boite('ftyp', Buffer.alloc(8)), boite('moov', boite('trak', boite('tkhd', tk)))])); assert.deepEqual(await tailleDe(v), { w: 1080, h: 1920, icone: false });
});

test('importer : cherche dans le dossier choisi, écarte petits, doubles, captures et déjà au mur, puis accroche la liste', async () => {
  const d = path.join(base, 'Mes créations'); await fs.mkdir(path.join(d, 'node_modules'), { recursive: true });
  const g = (n, c, w = 500, h = 400) => fs.writeFile(path.join(d, n), png(w, h, c));
  await g('affiche.png', [9, 9, 9]); await g('copie.png', [9, 9, 9]); await g('logo.png', [90, 9, 9]); await g('mini.png', [1, 1, 1], 50, 50); await g('Capture d’écran 1.png', [4, 4, 4]); await g('node_modules/x.png', [5, 5, 5]); await fs.writeFile(path.join(d, 'faux.png'), 'x');
  const r = lancer('chercher', d); assert.match(r, /2 création/); assert.match(r, /2 trop petite\(s\) ou illisible\(s\), 1 déjà/); assert.doesNotMatch(r, /écran|node_modules|mini/);
  assert.match(lancer('chercher', d, '--limite', '1'), /1 montrée/); assert.match(rate('chercher'), /dossier/); assert.match(rate('chercher', d + 'x'), /introuvable/);
  const l = path.join(base, 'liste.json'), o = { marque: 'Import', rubrique: 'affiches', type: 'Affiche' };
  await fs.writeFile(l, JSON.stringify([{ ...o, fichier: path.join(d, 'affiche.png'), titre: 'Une' }, { ...o, fichier: path.join(d, 'logo.png'), titre: 'Deux', rubrique: 'autre' }]));
  const s = spawnSync(process.execPath, [cmd, 'importer', l], { env, encoding: 'utf8' }); assert.equal(s.status, 1); assert.match(s.stdout, /Accrochée : Une[\s\S]*REFUSÉE[\s\S]*rubrique[\s\S]*1 accrochée\(s\) sur 2/);
  assert.match(lancer('chercher', d), /1 création/);
});

test('skill relié par un lien symbolique : la commande marche', async () => {
  const l = path.join(base, 'lien-skill'); await fs.symlink(path.join(PLUGIN, 'skills/my-art'), l);
  assert.match(execFileSync(process.execPath, [path.join(l, 'my-art.mjs'), 'etat'], { env, encoding: 'utf8' }), /Version : /);
});

test('même numéro de version partout', async () => {
  const v = async (f) => JSON.parse(await fs.readFile(path.join(ICI, f), 'utf8')).version, { VERSION } = await import('../plugins/my-art/lib/reglages.mjs');
  for (const f of ['package.json', 'plugins/my-art/.claude-plugin/plugin.json', 'plugins/my-art/.codex-plugin/plugin.json']) assert.equal(await v(f), VERSION, f);
});
