// Accrocher une création venue de n'importe où : elle est copiée dans la galerie, l'original n'est jamais touché.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { accrocher, controler, garderFinales, lireMeta } from './galerie.mjs';
import { slugifier } from './chemins.mjs';

const empreinte = async (f) => crypto.createHash('sha1').update(await fs.readFile(f)).digest('hex');
async function copier(de, vers) {
  if (await fs.realpath(de) === await fs.realpath(vers).catch(() => null)) return;
  await fs.mkdir(path.dirname(vers), { recursive: true });
  const tmp = `${vers}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  try { await fs.copyFile(de, tmp); await fs.rename(tmp, vers); } finally { await fs.rm(tmp, { force: true }); }
}

export async function deposer(racine, source, o) {
  const sources = [source, ...(o.variantes || [])].map(f => path.resolve(f));
  for (const f of sources) if (!(await fs.stat(f).catch(() => null))?.isFile()) throw new Error(`fichier introuvable : ${f}`);
  const slug = slugifier(o.projet || o.marque || ''), id = slugifier(o.id || o.titre || ''), dossier = path.join(racine, slug);
  const ext = (f) => path.extname(f).toLowerCase(), fichier = `oeuvres/${id}${ext(source)}`;
  await fs.mkdir(dossier, { recursive: true });
  let avant;
  try {
    avant = (await lireMeta(dossier)).mur?.oeuvres?.find(x => x.id === id);
    if (avant && !o.id && avant.empreinte !== await empreinte(sources[0])) throw new Error(`« ${avant.titre} » est déjà au mur : ajoute --id ${id} pour la remplacer (l’ancienne reste en variante), ou change le titre`);
    await controler(racine, slug, { ...o, id, fichier, variantes: undefined }, { aVenir: true });
  } catch (e) { await fs.rmdir(dossier).catch(() => {}); throw e; }   // seulement s'il est vide
  const variantes = [...(avant?.variantes || [])];
  for (const f of sources.slice(1)) {
    const v = `oeuvres/${id}--variante-${(await empreinte(f)).slice(0, 8)}${ext(f)}`;
    await copier(f, path.join(dossier, v));
    if (!variantes.includes(v)) variantes.push(v);
  }
  const nettoyer = await garderFinales(racine, slug, [fichier]);
  await copier(sources[0], path.join(dossier, fichier));
  await nettoyer();
  return { projet: slug, ...await accrocher(racine, slug, { ...o, id, fichier, variantes }) };
}
