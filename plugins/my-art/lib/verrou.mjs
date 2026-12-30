// Verrou d'un dossier de projet, partagé entre processus (le serveur, la commande) : lire projet.json, le modifier et le
// réécrire se fait en une seule fois. Sur macOS, verrou système posé sur le dossier : il se libère seul si le processus
// meurt. Ailleurs, un petit dossier .verrou, repris s'il a plus de 30 secondes.
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';

const EXCLUSIF = 0x20;   // O_EXLOCK de macOS, absent des constantes de Node
async function prendre(dossier) {
  if (process.platform === 'darwin') {
    try { const p = await fs.open(dossier, constants.O_RDONLY | constants.O_NONBLOCK | EXCLUSIF); return () => p.close(); }
    catch (e) { if (e.code === 'EAGAIN') return null; throw e; }
  }
  const v = path.join(dossier, '.verrou');
  try { await fs.mkdir(v); return () => fs.rmdir(v).catch(() => {}); }
  catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const st = await fs.stat(v).catch(() => null);
    if (st && Date.now() - st.mtimeMs > 30_000) await fs.rmdir(v).catch(() => {});
    return null;
  }
}
export async function sousVerrou(dossier, faire, { attente = 15_000 } = {}) {
  const fin = Date.now() + attente;
  let rendre;
  while (!(rendre = await prendre(dossier))) {
    if (Date.now() > fin) throw new Error('projet occupé par une autre écriture, réessaie');
    await new Promise(ok => setTimeout(ok, 20 + Math.random() * 30));
  }
  try { return await faire(); } finally { await rendre(); }
}
