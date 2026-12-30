// Taille d'une image ou d'une vidéo lue dans l'en-tête du fichier, pour les machines sans ffmpeg.
import fs from 'node:fs/promises';
import zlib from 'node:zlib';

const lire = async (h, debut, taille) => { const b = Buffer.alloc(taille); const { bytesRead } = await h.read(b, 0, taille, debut); return b.subarray(0, bytesRead); };

// Premier pixel transparent : une icône détourée, montrée sans cadre.
function coinTransparent(b) {
  if (b[24] !== 8 || b[25] !== 6 || b[28]) return false;   // 8 bits, RVBA, non entrelacé
  const morceaux = [];
  for (let p = 8; p + 8 < b.length;) {
    const n = b.readUInt32BE(p);
    if (b.toString('latin1', p + 4, p + 8) === 'IDAT') { morceaux.push(b.subarray(p + 8, p + 8 + n)); break; }
    p += n + 12;
  }
  // La première ligne n'a ni voisin de gauche ni voisin du haut : le premier pixel est lisible quel que soit le filtre.
  try { const d = zlib.inflateSync(Buffer.concat(morceaux), { finishFlush: zlib.constants.Z_SYNC_FLUSH }); return d[4] < 40; } catch { return false; }
}

// Vidéo MP4 ou MOV : moov > trak > tkhd porte la taille et la rotation.
async function video(h, fin) {
  const boites = async function* (de, a) {
    for (let p = de; p + 8 <= a;) {
      const t = await lire(h, p, 16);
      if (t.length < 8) return;
      let n = t.readUInt32BE(0), tete = 8;
      if (n === 1) { n = Number(t.readBigUInt64BE(8)); tete = 16; } else if (n === 0) n = a - p;
      if (n < tete) return;
      yield { nom: t.toString('latin1', 4, 8), de: p + tete, a: p + n };
      p += n;
    }
  };
  for await (const m of boites(0, fin)) if (m.nom === 'moov') for await (const k of boites(m.de, m.a)) if (k.nom === 'trak') for await (const c of boites(k.de, k.a)) if (c.nom === 'tkhd') {
    const b = await lire(h, c.de, c.a - c.de), o = b[0] === 1 ? 52 : 40;
    if (b.length < o + 44) continue;
    const w = b.readUInt32BE(o + 36) >>> 16, ht = b.readUInt32BE(o + 40) >>> 16, couche = b.readInt32BE(o) === 0;
    if (w && ht) return couche ? { w: ht, h: w } : { w, h: ht };
  }
}

export async function tailleDe(fichier) {
  const h = await fs.open(fichier);
  try {
    const { size } = await h.stat(), b = await lire(h, 0, Math.min(size, 1_000_000));
    if (b.toString('latin1', 1, 4) === 'PNG') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), icone: coinTransparent(b) };
    if (b.toString('latin1', 0, 3) === 'GIF') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8), icone: false };
    if (b.toString('latin1', 8, 12) === 'WEBP') {
      const t = b.toString('latin1', 12, 16);
      if (t === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3), icone: false };
      if (t === 'VP8L') { const n = b.readUInt32LE(21); return { w: 1 + (n & 0x3fff), h: 1 + ((n >>> 14) & 0x3fff), icone: false }; }
      return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, icone: false };
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let tourne = false;
      for (let p = 2; p + 9 < b.length;) {
        if (b[p] !== 0xff) { p++; continue; }
        const m = b[p + 1], n = b.readUInt16BE(p + 2);
        if (m === 0xe1 && b.toString('latin1', p + 4, p + 8) === 'Exif') {   // photo de téléphone : codée couchée
          const t = p + 10, le = b.toString('latin1', t, t + 2) === 'II', u16 = q => le ? b.readUInt16LE(q) : b.readUInt16BE(q), u32 = q => le ? b.readUInt32LE(q) : b.readUInt32BE(q);
          try { const ifd = t + u32(t + 4); for (let i = 0; i < u16(ifd); i++) if (u16(ifd + 2 + i * 12) === 0x112) tourne = u16(ifd + 10 + i * 12) >= 5; } catch { /* Exif abîmé : ignoré */ }
        }
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { const ht = b.readUInt16BE(p + 5), w = b.readUInt16BE(p + 7); return tourne ? { w: ht, h: w, icone: false } : { w, h: ht, icone: false }; }
        p += 2 + n;
      }
    }
    const v = await video(h, size);
    if (v) return { ...v, icone: false };
  } finally { await h.close(); }
  throw new Error(`taille illisible : ${fichier}`);
}
