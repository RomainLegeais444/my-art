// La page, jouée dans un vrai navigateur. Il faut ffmpeg et Chrome (ou le Chromium de Playwright).
import { test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { demarrer } from '../plugins/my-art/server.mjs';
import { accrocher, decrocher } from '../plugins/my-art/lib/galerie.mjs';

let studio, racine, base, nav, contexte, p, erreurs;
const lire = async (slug) => JSON.parse(await fs.readFile(path.join(racine, slug, 'projet.json'), 'utf8'));
const ff = (f, source, ...reste) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', source, ...reste, f]);
const oeuvre = async (slug, titre, { couleur = 'red', taille = '900x600', film = 0, ...o } = {}) => {
  const d = path.join(racine, slug, 'export'), fichier = `export/a.${film ? 'mp4' : 'png'}`; await fs.mkdir(d, { recursive: true });
  if (film) ff(path.join(d, 'a.mp4'), `testsrc=s=320x180:r=10:d=${film}`, '-pix_fmt', 'yuv420p', '-preset', 'ultrafast');
  else ff(path.join(d, 'a.png'), `color=${couleur}:s=${taille}`, '-frames:v', '1');
  for (const v of o.variantes || []) ff(path.join(racine, slug, v), `color=blue:s=${taille}`, '-frames:v', '1');
  await accrocher(racine, slug, { titre, marque: 'Marée', rubrique: film ? 'videos' : 'affiches', type: 'Affiche', fichier, ...o });
};
const ouvrir = async (adresse = '/', memoire = {}) => {
  await p.addInitScript(m => { if (!sessionStorage.pret) { sessionStorage.pret = 1; for (const k in m) localStorage.setItem('myart-' + k, m[k]); } }, memoire);
  await p.goto(studio.url + adresse); await p.waitForSelector('.carte', { state: 'attached' });
};
const vu = (s) => p.$eval(s, e => e.classList.contains('on'));
const memoire = (k) => p.evaluate(k => localStorage.getItem('myart-' + k), k);

before(async () => {
  base = await fs.mkdtemp(path.join(os.tmpdir(), 'myart-idees-')); racine = path.join(base, 'projets'); await fs.mkdir(racine);
  await oeuvre('mer', 'La mer', { variantes: ['export/a--avant-12345678.png', 'export/b.png'], idee: 'Une vague tient dans un verre.', choix: 'Secret : préférée au phare.' });
  await oeuvre('port', 'Le port', { couleur: 'green' });
  await oeuvre('grande', 'La grande', { couleur: 'orange', taille: '1024x1024', marque: 'Dune' });
  await oeuvre('film', 'Le film', { film: 2 }); await oeuvre('film2', 'Le second film', { film: 2 });
  studio = await demarrer({ racine, cache: path.join(base, 'cache'), port: 0 });
  try { nav = await chromium.launch({ channel: 'chrome' }); } catch { nav = await chromium.launch(); }
});
after(async () => { await nav?.close(); await studio?.fermer(); await fs.rm(base, { recursive: true, force: true }); });
beforeEach(async () => { contexte = await nav.newContext({ viewport: { width: 1440, height: 900 } }); p = await contexte.newPage(); p.setDefaultTimeout(40_000); erreurs = []; p.on('pageerror', e => erreurs.push(e.message)); });
afterEach(async () => { await contexte.close(); assert.deepEqual(erreurs, []); });
const essai = (nom, f) => test(nom, { timeout: 120_000 }, f);

essai('1. cadre de travers : se redresse à la souris ou d’un clic, sans ouvrir la fiche', async () => {
  await ouvrir('/#galerie'); const t = p.locator('.travers'); assert.equal(await t.count(), 1); assert.equal(await p.locator('.plan .indice').count(), 1);
  const id = await t.getAttribute('data-id');
  await p.evaluate(id => document.querySelector(`.oeuvre[data-id="${id}"]`).focus(), id);
  const a = await t.evaluate(e => parseFloat(e.style.getPropertyValue('--a'))); assert.ok(Math.abs(a) >= 6);
  await p.waitForTimeout(900);
  const r = await t.evaluate(e => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top, h: b.height }; }), y = r.y + r.h * .7, d = Math.tan(a / 57.3) * (y - r.y + 38);
  await p.mouse.move(r.x, y); await p.mouse.down(); await p.mouse.move(r.x + d, y, { steps: 6 }); await p.mouse.up();
  await p.waitForFunction(() => !document.querySelector('.travers')); await p.waitForTimeout(300);
  assert.equal(await vu('.fiche'), false); assert.equal(await memoire('redresses'), '1');
  await p.waitForSelector('.halo.on', { state: 'attached' }); await p.evaluate(() => document.querySelector('#galerie').dispatchEvent(new WheelEvent('wheel', { deltaY: 200, cancelable: true }))); await p.waitForFunction(() => !document.querySelector('.halo.on'), null, { timeout: 1500 });
  await p.reload(); await p.waitForSelector('.travers'); await p.locator('.travers').evaluate(e => e.click());
  assert.equal(await p.locator('.travers').count(), 0); assert.equal(await vu('.fiche'), false); assert.equal(await memoire('redresses'), '2');
});

essai('2. vernissage : œuvre jamais vue seulement, « Plus tard » la garde, le retour au mur ne le rejoue pas', async () => {
  const ids = ['port~le-port', 'grande~la-grande', 'film~le-film', 'film2~le-second-film'];
  await ouvrir('/', { connues: JSON.stringify(ids) });
  await p.waitForSelector('.vernis.pret'); await p.click('[data-w=tard]'); assert.equal(await vu('.vernis'), false);
  await p.reload(); await p.waitForSelector('.vernis.pret'); await p.click('[data-w=leve]');
  await p.waitForSelector('[data-w=mur]'); assert.match(await p.textContent('.vernis .cartel6'), /La mer[\s\S]*Une vague/);
  await p.click('[data-w=mur]'); assert.equal(await p.evaluate(() => document.body.dataset.vue), 'galerie');
  await decrocher(racine, 'mer', 'la-mer'); await p.reload(); await p.waitForSelector('.carte', { state: 'attached' });
  await decrocher(racine, 'mer', 'la-mer', false); await p.reload(); await p.waitForSelector('.carte', { state: 'attached' }); await p.waitForTimeout(500);
  assert.equal(await vu('.vernis'), false);
});

essai('2 bis. première visite, ou œuvre ouverte par son lien : pas de drap', async () => {
  await ouvrir('/'); await p.waitForTimeout(400); assert.equal(await vu('.vernis'), false);
  await p.evaluate(() => localStorage.setItem('myart-connues', '["port~le-port","grande~la-grande","film~le-film","film2~le-second-film"]'));
  await p.goto(studio.url + '/?lien#oeuvre=mer~la-mer'); await p.waitForSelector('.fiche.on .grand'); await p.waitForTimeout(400);
  assert.equal(await vu('.vernis'), false); assert.ok((await memoire('connues')).includes('mer~la-mer'));
});

essai('3. télécommande : chaînes, chaîne vide, année, son, fiche', async () => {
  await ouvrir('/#teles'); await p.click('.prendre'); const canal = () => p.textContent('.canal');
  assert.equal(await canal(), '01'); await p.click('[data-k="+"]'); assert.equal(await canal(), '02'); await p.keyboard.press('ArrowUp'); assert.equal(await canal(), '01');
  await p.keyboard.press('9'); await p.keyboard.press('9'); assert.equal(await p.textContent('.titre'), 'PAS DE SIGNAL');
  await p.keyboard.press('ArrowUp'); await p.waitForSelector('.zap:not(.brouille)');
  assert.equal(await p.$eval('.zap video', v => v.muted), true); await p.click('[data-k=son]'); assert.equal(await p.$eval('.zap video', v => v.muted), false);
  // Haut-parleur coupé : la télé rouvre en silence, et la touche SON rallume tout.
  await p.click('[data-k=off]'); await p.click('#son'); await p.click('.prendre'); await p.waitForSelector('.zap.on:not(.brouille)');
  assert.equal(await p.$eval('.zap video', v => v.muted), true); assert.equal(await memoire('muet'), 'true');
  await p.click('[data-k=son]'); assert.equal(await p.$eval('.zap video', v => v.muted), false); assert.equal(await memoire('muet'), 'false');
  const avant = await p.$eval('.zap .poste', e => e.className); await p.click('[data-k=ere]'); await p.waitForFunction(a => document.querySelector('.zap .poste').className !== a, avant);
  assert.equal(await p.$$eval('.murtv video', l => l.every(v => v.paused)), true);
  await p.click('[data-k=voir]'); assert.equal(await vu('.fiche'), true); assert.equal(await vu('.zap'), false);
});

essai('4. gardien de nuit : torche en thème Nuit, interrupteur retenu', async () => {
  await ouvrir('/#galerie'); assert.equal(await p.isVisible('.interrupteur'), false);
  await p.click('[data-t=nuit]'); await p.waitForSelector('#galerie.noirci'); await p.click('.interrupteur');
  assert.equal(await p.locator('#galerie.noirci').count(), 0); await p.reload(); await p.waitForSelector('.interrupteur'); assert.equal(await p.locator('#galerie.noirci').count(), 0);
});

essai('5. avant / après : poignée, noms justes, Échap ferme la comparaison puis la fiche', async () => {
  await ouvrir('/#oeuvre=mer~la-mer'); await p.click('.comparer'); await p.waitForSelector('.duel'); assert.equal(await p.textContent('.ag'), 'Avant');
  await p.waitForTimeout(800); const b = await p.locator('.duel').boundingBox();
  await p.mouse.move(b.x + b.width / 2, b.y + 60); await p.mouse.down(); await p.mouse.move(b.x + b.width / 4, b.y + 60, { steps: 4 }); await p.mouse.up();
  assert.ok(Math.abs(Number(await p.getAttribute('.poignee', 'aria-valuenow')) - 25) <= 1);
  await p.locator('.vars [data-v]').nth(2).click(); assert.equal(await p.textContent('.ag'), 'Variante 2');
  await p.keyboard.press('Escape'); assert.equal(await p.locator('.duel').count(), 0); assert.equal(await vu('.fiche'), true);
  await p.click('.comparer'); await p.waitForSelector('.duel'); await p.click('.ferme'); await p.waitForFunction(() => !document.querySelector('.fiche.on')); await p.keyboard.press('Escape');
});

essai('6. exposition : une marque, sans les raisons, pause, fin, et suit la taille de l’écran', async () => {
  await ouvrir('/'); await p.evaluate(() => { document.documentElement.requestFullscreen = undefined; });
  await p.click('#expo'); await p.click('[data-expo="Marée"]'); await p.waitForFunction(() => document.querySelector('.expo h1')?.textContent === 'Marée');
  await p.waitForTimeout(500); await p.keyboard.press(' ');
  const textes = [];
  for (let i = 0; i < 4; i++) { const t = await p.textContent('.barre span'); await p.keyboard.press('ArrowRight'); await p.waitForFunction(t => document.querySelector('.barre span').textContent !== t, t); textes.push(await p.textContent('.expo')); }
  assert.match(textes.join(), /Une vague tient/); assert.doesNotMatch(textes.join(), /Secret|La grande/);
  await p.setViewportSize({ width: 1800, height: 1000 }); await p.waitForTimeout(700);
  assert.ok(await p.$$eval('.expo .mur div', l => Math.max(...l.map(e => e.getBoundingClientRect().right))) >= 1800); assert.match(await p.textContent('.barre span'), /4 sur 4/);
  await p.keyboard.press('ArrowRight'); await p.waitForFunction(() => document.querySelector('.expo h1')?.textContent === 'Fin de la visite');
  await p.keyboard.press('Escape'); assert.equal(await vu('.expo'), false);
});

essai('7. cartel : écrit dans la fiche, gardé quand l’œuvre est remplacée, refusé hors de projets/', async () => {
  await ouvrir('/#oeuvre=port~le-port'); await p.click('[data-c=ecrire]'); await p.keyboard.type('Un <b>quai</b> vide.'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.querySelector('.phrase p')?.textContent === 'Un <b>quai</b> vide.');
  assert.equal((await lire('port')).mur.oeuvres[0].idee, 'Un <b>quai</b> vide.');
  await accrocher(racine, 'port', { titre: 'Le port', marque: 'Marée', rubrique: 'affiches', type: 'Affiche', fichier: 'export/a.png' });
  assert.equal((await lire('port')).mur.oeuvres[0].idee, 'Un <b>quai</b> vide.');
  const envoi = (c) => fetch(studio.url + '/api/galerie/cartel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(c) }).then(r => r.status);
  assert.equal(await envoi({ projet: '../ailleurs', id: 'x', idee: 'non' }) >= 400, true); assert.equal(await envoi({ projet: 'port', id: 'absente', idee: 'non' }), 404); assert.equal(await envoi({ projet: 'port', id: 'le-port' }), 400);
  assert.equal(await envoi({ projet: 'port', id: 'le-port', idee: '' }), 200); assert.equal('idee' in (await lire('port')).mur.oeuvres[0], false);
});

essai('8. alerte : absente quand tout va bien, visible pour un fichier perdu, en-tête intact à 1280', async () => {
  await ouvrir('/'); assert.equal(await p.isVisible('.alerte'), false);
  const f = path.join(racine, 'port', 'export', 'a.png'); await fs.rename(f, f + '.loin');
  try {
    await p.setViewportSize({ width: 1280, height: 800 }); await p.reload(); await p.waitForSelector('.alerte:visible'); assert.match(await p.textContent('.alerte'), /1 à réparer/);
    assert.ok(await p.$eval('header', h => Math.max(...[...h.querySelectorAll('button,label')].filter(e => e.offsetWidth).map(e => e.getBoundingClientRect().right))) <= 1280, 'rien ne dépasse');
    await p.click('.alerte'); assert.match(await p.textContent('.va'), /port[\s\S]*Demander à l’IA/);
  } finally { await fs.rename(f + '.loin', f); }
});

essai('9. grande image carrée : entière dans sa fiche', async () => {
  await ouvrir('/#oeuvre=grande~la-grande'); await p.waitForSelector('.fiche.on .grand'); await p.waitForTimeout(600);
  const r = await p.$eval('.grand', async i => { await i.decode(); const b = i.getBoundingClientRect(); return [b.top, b.bottom, b.width / b.height]; });
  assert.ok(r[0] >= 55 && r[1] <= 845, String(r)); assert.ok(Math.abs(r[2] - 1) < .02);
});

essai('10. thème choisi : son nom reste lisible sous la souris', async () => {
  await ouvrir('/#galerie'); await p.click('[data-t=versailles]'); await p.waitForFunction(() => document.body.dataset.theme === 'versailles'); await p.hover('[data-t=versailles]'); await p.waitForTimeout(400);
  const [texte, fond] = await p.$eval('[data-t=versailles]', e => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]); assert.notEqual(texte, fond);
});

const attendre = (ms) => p.waitForTimeout(ms);
const exposer = async (marque) => {
  await p.click('#expo'); await p.click(`[data-expo="${marque}"]`); await p.waitForSelector('.expo:not(.noirci6) h1');
};
const avancer = async (i) => { await p.keyboard.press('ArrowRight'); await p.waitForFunction(i => document.querySelector('.barre span').textContent.startsWith(`${i} sur`) && !document.querySelector('.noirci6'), i); };
const sansPleinEcran = () => p.evaluate(() => { document.documentElement.requestFullscreen = undefined; });

essai('11. télé : un chiffre en attente est oublié à la fermeture et sur +, Espace ne relance pas la chaîne', async () => {
  await ouvrir('/#teles'); await p.click('.prendre'); await p.waitForSelector('.zap:not(.brouille)');
  await p.$eval('.zap video', v => { window.departs = 0; v.addEventListener('loadstart', () => window.departs++); });
  await p.keyboard.press(' '); await p.keyboard.press('Enter'); await attendre(400); assert.equal(await p.evaluate(() => window.departs), 0);
  await p.keyboard.press('1'); await p.click('[data-k="+"]'); await attendre(1800); assert.equal(await p.textContent('.canal'), '02');
  await p.keyboard.press('1'); await p.keyboard.press('Escape'); await attendre(1800);
  assert.equal(await p.$eval('.zap video', v => v.hasAttribute('src')), false);
});

essai('12. exposition : images avant vidéos, pause tenue sur une vidéo, aucune œuvre sautée', async () => {
  await ouvrir('/'); await sansPleinEcran(); await exposer('');
  await p.keyboard.press(' '); for (let i = 1; i <= 4; i++) { await avancer(i); assert.equal(await p.locator('.tableau video').count(), i > 3 ? 1 : 0, `œuvre ${i}`); }
  await attendre(500); assert.equal(await p.$eval('.tableau video', v => v.paused && v.currentTime < .2), true);
  await p.keyboard.press(' ');
  await p.evaluate(() => { const v = document.querySelector('.tableau video'); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); v.dispatchEvent(new Event('ended')); });
  await attendre(900); assert.match(await p.textContent('.barre span'), /^5 sur 5/);
});

essai('13. film long : joué jusqu’au bout, et pas de comparaison proposée sur une vidéo', async () => {
  await fs.mkdir(path.join(racine, 'long', 'export'), { recursive: true }); ff(path.join(racine, 'long', 'export', 'vieux.mp4'), 'testsrc=s=160x90:r=5:d=1', '-pix_fmt', 'yuv420p');
  await accrocher(racine, 'long', { titre: 'Vieux', marque: 'Long', rubrique: 'videos', type: 'Film', fichier: 'export/vieux.mp4' });
  await oeuvre('long', 'Le long', { film: 30, marque: 'Long', id: 'vieux' });
  await oeuvre('long2', 'Autre', { marque: 'Long' });
  try {
    await ouvrir('/#oeuvre=long~vieux'); await p.waitForSelector('.vars'); assert.equal(await p.locator('.comparer').count(), 0); await p.click('.ferme'); await p.waitForFunction(() => !document.querySelector('.fiche.on'));
    await sansPleinEcran(); await exposer('Long'); await avancer(1);
    await p.evaluate(() => { window.delais = []; const s = window.setTimeout; window.setTimeout = (f, ms, ...r) => { window.delais.push(ms); return s(f, ms, ...r); }; });
    await avancer(2); await p.waitForFunction(() => window.delais.some(d => d > 30_000));
  } finally { await decrocher(racine, 'long', 'vieux'); await decrocher(racine, 'long2', 'autre'); }
});

essai('14. exposition quittée pendant le passage en plein écran : le plein écran est rendu', async () => {
  await ouvrir('/');
  await p.evaluate(() => { window.sorties = 0; document.documentElement.requestFullscreen = () => new Promise(r => { window.plein = r; }); document.exitFullscreen = async () => { window.sorties++; }; });
  await p.click('#expo'); await p.click('[data-expo="Marée"]'); await p.keyboard.press('Escape'); await p.evaluate(() => window.plein());
  await p.waitForFunction(() => window.sorties === 1);
});

essai('15. comparer puis changer d’œuvre ou fermer aussitôt : rien ne reste ouvert', async () => {
  await ouvrir('/#oeuvre=mer~la-mer'); await p.waitForSelector('.comparer'); await attendre(500);
  // Le décodage ne finit que lorsque le test le décide : le résultat ne dépend pas de la vitesse du Mac.
  await p.evaluate(() => { window.attente = []; HTMLImageElement.prototype.decode = () => new Promise(r => window.attente.push(r)); });
  const comparer = async () => { const n = await p.evaluate(() => window.attente.length); await p.click('.comparer'); await p.waitForFunction(n => window.attente.length > n, n); };
  const finir = async () => { await p.evaluate(() => window.attente.splice(0).forEach(r => r())); await attendre(300); };
  await comparer(); await p.keyboard.press('ArrowRight'); await finir(); assert.equal(await p.locator('.duel').count(), 0); assert.equal(await vu('.fiche'), true);
  await p.keyboard.press('ArrowLeft'); await p.waitForSelector('.comparer'); await finir(); await comparer(); await p.keyboard.press('Escape'); await finir();
  assert.equal(await p.locator('.duel').count(), 0); await p.keyboard.press('Escape'); await p.keyboard.press('ArrowRight'); await p.waitForFunction(() => !document.querySelector('.fiche.on'));
});

essai('16. cadre de travers : lâché si le geste est annulé, ignoré au ctrl-clic', async () => {
  await ouvrir('/#galerie'); const t = p.locator('.travers'); await p.evaluate(() => document.querySelector('.travers').focus()); await attendre(900);
  const lit = () => t.evaluate(e => e.style.getPropertyValue('--a')), r = await t.evaluate(e => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height * .6 }; }), a = await lit();
  const envoie = (ctrlKey) => t.evaluate((e, c) => e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, ctrlKey: c.ctrlKey, clientX: c.x, clientY: c.y })), { ...r, ctrlKey });
  await envoie(true); await p.mouse.move(r.x + 60, r.y); assert.equal(await lit(), a);
  await envoie(false); assert.equal(await p.locator('.tenu').count(), 1); await p.evaluate(() => dispatchEvent(new PointerEvent('pointercancel')));
  await p.mouse.move(r.x - 60, r.y); assert.equal(await lit(), a); assert.equal(await p.locator('.tenu').count(), 0);
});

essai('17. cartel : corriger la phrase garde la raison du choix, même au-delà de 120 caractères', async () => {
  const longue = 'Une vague '.repeat(15).trim();
  await accrocher(racine, 'mer', { titre: 'La mer', marque: 'Marée', rubrique: 'affiches', type: 'Affiche', fichier: 'export/a.png', idee: longue, choix: 'Préférée au phare.' });
  await ouvrir('/#oeuvre=mer~la-mer'); await p.click('[data-c=ecrire]'); await p.keyboard.press('End'); await p.keyboard.type('.'); await p.keyboard.press('Enter');
  await p.waitForFunction(t => document.querySelector('.phrase p')?.textContent === t, longue + '.');
  assert.equal(await p.textContent('.phrase small'), 'Préférée au phare.');
  const f = (await lire('mer')).mur.oeuvres[0]; assert.equal(f.idee, longue + '.'); assert.equal(f.choix, 'Préférée au phare.');
});

essai('18. galerie vide : trois pages accueillantes, puis la première œuvre arrive toute seule, sous son drap', async () => {
  const seule = path.join(base, 'neuve'), s = await demarrer({ racine: seule, cache: path.join(base, 'cache2'), port: 0 });
  try {
    await p.goto(s.url); await p.waitForSelector('.rien'); assert.match(await p.textContent('#rubriques'), /Le mur est vide/); assert.equal(await p.isVisible('#expo'), false);
    await p.click('[data-vue=galerie]'); assert.match(await p.textContent('.piste'), /À remplir/); await p.click('[data-vue=teles]'); assert.match(await p.textContent('.murtv'), /Aucune vidéo/); await p.click('[data-vue=rubriques]');
    await fs.cp(path.join(racine, 'port'), path.join(seule, 'port'), { recursive: true });
    await p.waitForSelector('.vernis.pret'); await p.click('[data-w=leve]'); await p.waitForSelector('[data-w=mur]'); assert.match(await p.textContent('.vernis .cartel6'), /Le port/);
  } finally { await s.fermer(); }
});
