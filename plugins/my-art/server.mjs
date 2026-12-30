// My Art : le petit serveur de la galerie. Il n'écoute que cette machine (127.0.0.1) et n'appelle jamais internet.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { creerGalerie, decrocher, estVideo, poserCartel } from './lib/galerie.mjs';
import { cheminSur } from './lib/chemins.mjs';
import { VERSION, PORT, RACINE, CACHE, lireReglages } from './lib/reglages.mjs';

const PAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'page');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.txt': 'text/plain; charset=utf-8',
};
const refus = (statut, message) => Object.assign(new Error(message), { statut });
const json = (res, code, d) => { res.writeHead(code, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' }); res.end(JSON.stringify(d)); };

async function lireCorps(req) {
  const m = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 100_000) throw refus(413, 'corps trop gros'); m.push(c); }
  let d; try { d = JSON.parse(Buffer.concat(m).toString('utf8') || '{}'); } catch { throw refus(400, 'JSON invalide'); }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw refus(400, 'un objet JSON est attendu');
  return d;
}

// Seule la page de My Art parle au serveur : un site ouvert dans le navigateur ne peut ni lire ni modifier la galerie.
function verifierProvenance(req, port) {
  const permis = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  if (!permis.has(String(req.headers.host || '').toLowerCase())) throw refus(403, 'hôte refusé');
  const origine = req.headers.origin, site = req.headers['sec-fetch-site'];
  if (origine && !permis.has(origine.replace(/^http:\/\//, '').toLowerCase())) throw refus(403, 'origine refusée');
  // Un lien vers la galerie, depuis un autre site, peut ouvrir la page, rien d'autre.
  if (site && !['same-origin', 'none'].includes(site) && req.headers['sec-fetch-mode'] !== 'navigate') throw refus(403, 'requête d’une autre page refusée');
  if (!['GET', 'HEAD'].includes(req.method) && !/^application\/json\b/i.test(req.headers['content-type'] || '')) throw refus(415, 'content-type application/json obligatoire');
}

async function servir(req, res, fichier, garder = false, entetes = {}) {
  const st = await fsp.stat(fichier).catch(() => null);
  if (!st?.isFile()) throw refus(404, 'introuvable');
  const h = { 'content-type': TYPES[path.extname(fichier).toLowerCase()] || 'application/octet-stream', 'cache-control': garder ? 'private, max-age=31536000, immutable' : 'no-store', 'x-content-type-options': 'nosniff', 'accept-ranges': 'bytes', ...entetes };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let options = {}, code = 200, taille = st.size;
  if (m && (m[1] || m[2])) {
    const de = m[1] ? +m[1] : Math.max(0, st.size - +m[2]), a = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
    if (de >= st.size || de > a) { res.writeHead(416, { ...h, 'content-range': `bytes */${st.size}` }); return res.end(); }
    options = { start: de, end: a }; code = 206; taille = a - de + 1; h['content-range'] = `bytes ${de}-${a}/${st.size}`;
  }
  res.writeHead(code, { ...h, 'content-length': taille });
  if (req.method === 'HEAD') return res.end();
  pipeline(fs.createReadStream(fichier, options), res, () => {});
}

const montrerFichier = (f) => {
  const [cmd, args] = process.platform === 'darwin' ? ['open', ['-R', f]] : process.platform === 'win32' ? ['explorer', [`/select,${f}`]] : ['xdg-open', [path.dirname(f)]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
};

export async function demarrer({ racine = RACINE, cache = CACHE, port = PORT, montrer = montrerFichier, arreter = () => process.exit(0) } = {}) {
  await fsp.mkdir(racine, { recursive: true });
  const galerie = creerGalerie({ racine, cache }), abonnes = new Set();
  let portReel = port;

  // Un lien symbolique ne sort pas de la galerie.
  async function dansLaGalerie(rel) {
    const [reel, base] = await Promise.all([fsp.realpath(cheminSur(racine, rel)), fsp.realpath(racine)]).catch(() => { throw refus(404, 'introuvable'); });
    if (!reel.startsWith(base + path.sep)) throw refus(404, 'introuvable');
    return reel;
  }

  async function repondre(req, res) {
    const url = new URL(req.url, 'http://x'), m = req.method;
    let p; try { p = decodeURIComponent(url.pathname); } catch { throw refus(400, 'adresse illisible'); }
    verifierProvenance(req, portReel);
    if (m === 'GET' || m === 'HEAD') {
      if (p === '/') return servir(req, res, path.join(PAGE, 'index.html'), false, { 'content-security-policy': "frame-ancestors 'none'" });
      if (p === '/api/sante') return json(res, 200, { app: 'my-art', version: VERSION, racine });
      if (p === '/api/galerie') { const [g, r] = await Promise.all([galerie.lister(), lireReglages(racine)]); return json(res, 200, { artiste: r.nom || '', ...g }); }
      if (p === '/api/evenements') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); res.write('retry: 2000\n\n');
        abonnes.add(res); const b = setInterval(() => res.write(': ok\n\n'), 25_000);
        return req.on('close', () => { clearInterval(b); abonnes.delete(res); });
      }
      if (p.startsWith('/mur/')) {
        const rel = p.slice(5), t = url.searchParams.get('t') || 'g'; await dansLaGalerie(rel);
        const f = await galerie.leger(rel, t, url.searchParams.get('pose'));
        const brut = t === 'p' && estVideo(f) && path.dirname(f) !== path.resolve(cache);   // aperçu raté : à redemander
        // L'adresse porte la date du fichier (d=) : modifié, il change d'adresse, le navigateur peut donc garder.
        return servir(req, res, f, url.searchParams.has('d') && !brut, { 'content-security-policy': 'sandbox' });
      }
      // Les décors changent d'adresse à chaque version, pour être gardés par le navigateur sans jamais dater.
      if (p === '/static/myart/myart.css' || p === '/static/myart/myart.js') {
        const f = path.join(PAGE, path.basename(p)); res.writeHead(200, { 'content-type': TYPES[path.extname(p)], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        return res.end((await fsp.readFile(f, 'utf8')).replaceAll('/static/myart/decor/', `/static/myart/decor/v-${VERSION}/`));
      }
      if (p.startsWith('/static/myart/')) { const rel = p.slice(14).replace(/^decor\/v-[^/]+\//, 'decor/'); return servir(req, res, cheminSur(PAGE, rel), rel.startsWith('decor/')); }
    }
    if (m === 'POST' && p.startsWith('/api/')) {
      const c = await lireCorps(req), projet = String(c.projet ?? ''), id = String(c.id ?? '');
      const essayer = (f) => f.catch(e => { throw refus(/introuvable|interdit/.test(e.message) ? 404 : 400, e.message); });
      if (p === '/api/galerie/decrocher') return json(res, 200, { fiche: await essayer(decrocher(racine, projet, id, c.annuler !== true)) });
      if (p === '/api/galerie/cartel') { if (typeof c.idee !== 'string') throw refus(400, 'phrase manquante'); return json(res, 200, { fiche: await essayer(poserCartel(racine, projet, id, c.idee)) }); }
      if (p === '/api/galerie/montrer') {
        const o = (await galerie.lister()).oeuvres.find(x => x.id === `${projet}~${id}`); if (!o) throw refus(404, 'œuvre introuvable');
        const f = await dansLaGalerie(path.relative(path.resolve(racine), o.src)); montrer(f); return json(res, 200, { ok: true });
      }
      if (p === '/api/arreter') { json(res, 200, { ok: true }); return setTimeout(arreter, 50); }
    }
    throw refus(404, 'introuvable');
  }

  const serveur = http.createServer((req, res) => repondre(req, res).catch(e => {
    const code = e.statut || (/interdit/.test(e.message) ? 403 : 500); if (code === 500) console.error('[my art]', e);
    if (res.headersSent) res.end(); else json(res, code, { erreur: e.message });
  }));
  await new Promise((ok, ko) => { serveur.once('error', ko); serveur.listen(port, '127.0.0.1', ok); });
  portReel = serveur.address().port;

  // Une œuvre accrochée pendant que la page est ouverte y apparaît toute seule.
  let veilleur, attente;
  try { veilleur = fs.watch(racine, { recursive: true }, () => { clearTimeout(attente); attente = setTimeout(() => abonnes.forEach(r => r.write('data: maj\n\n')), 300); }); veilleur.on('error', () => {}); }
  catch (e) { console.warn('[my art] mise à jour automatique indisponible, recharge la page :', e.message); }

  return { url: `http://127.0.0.1:${portReel}`, port: portReel, galerie,
    async fermer() { clearTimeout(attente); veilleur?.close(); abonnes.forEach(r => r.end()); serveur.closeAllConnections(); await new Promise(ok => serveur.close(ok)); } };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Port pris par une autre application : le suivant.
  for (let port = PORT; ; port++) {
    try {
      const s = await demarrer({ port });
      await fsp.mkdir(CACHE, { recursive: true }); await fsp.writeFile(path.join(CACHE, 'serveur.json'), JSON.stringify({ port: s.port }));
      console.log(`My Art est ouvert : ${s.url}`);
      s.galerie.prechauffer().catch(e => console.warn('[my art]', e.message));
      break;
    } catch (e) { if (e.code !== 'EADDRINUSE' || port >= PORT + 9) { console.error(e.message); process.exit(1); } }
  }
}
