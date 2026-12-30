// Où vivent la galerie et son cache. La galerie est dans le dossier personnel, hors du plugin : une mise à jour n'y touche pas.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const VERSION = '1.0.0';
export const PORT = Number(process.env.MY_ART_PORT) || 4610;
export const RACINE = path.resolve(process.env.MY_ART_DOSSIER || path.join(os.homedir(), 'My Art'));
export const CACHE = path.resolve(process.env.MY_ART_CACHE || path.join(process.platform === 'win32' ? process.env.LOCALAPPDATA || os.homedir() : path.join(os.homedir(), '.cache'), 'my-art'));

const fichier = (racine) => path.join(racine, 'reglages.json');
export const lireReglages = (racine) => fs.readFile(fichier(racine), 'utf8').then(JSON.parse).catch(() => ({}));
export async function ecrireReglages(racine, r) {
  await fs.mkdir(racine, { recursive: true });
  await fs.writeFile(fichier(racine), JSON.stringify({ ...await lireReglages(racine), ...r }, null, 2) + '\n');
}
