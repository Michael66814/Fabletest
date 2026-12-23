/* Liest ZIP-Archive ohne Fremdbibliothek. Es wird immer nur der gerade benötigte
   Ausschnitt geladen, damit auch der große Garmin-Gesamtexport aufs Handy passt. */

const MAX_TIEFE = 3; // Garmin packt ZIPs in ZIPs

async function ansicht(blob, von, bis) {
  return new DataView(await blob.slice(von, bis).arrayBuffer());
}

export async function istZip(blob) {
  if (blob.size < 22) return false;
  const v = await ansicht(blob, 0, 4);
  const sig = v.getUint32(0, true);
  return sig === 0x04034b50 || sig === 0x06054b50;
}

async function verzeichnis(blob) {
  const start = Math.max(0, blob.size - 65557);
  const ende = await ansicht(blob, start, blob.size);
  let p = ende.byteLength - 22;
  while (p >= 0 && ende.getUint32(p, true) !== 0x06054b50) p--;
  if (p < 0) throw new Error('Das ZIP-Archiv ist beschädigt oder unvollständig.');
  const anzahl = ende.getUint16(p + 10, true);
  const groesse = ende.getUint32(p + 12, true);
  const offset = ende.getUint32(p + 16, true);
  if (anzahl === 0xffff || offset === 0xffffffff) {
    throw new Error('Dieses ZIP-Archiv ist zu groß. Bitte entpacke es und wähle die Dateien darin einzeln aus.');
  }
  const v = await ansicht(blob, offset, offset + groesse);
  const text = new TextDecoder();
  const liste = [];
  for (let i = 0, q = 0; i < anzahl; i++) {
    if (q + 46 > v.byteLength || v.getUint32(q, true) !== 0x02014b50) {
      throw new Error('Das ZIP-Archiv ist beschädigt.');
    }
    const n = v.getUint16(q + 28, true);
    liste.push({
      name: text.decode(new Uint8Array(v.buffer, q + 46, n)),
      verschluesselt: (v.getUint16(q + 8, true) & 1) === 1,
      methode: v.getUint16(q + 10, true),
      gepackt: v.getUint32(q + 20, true),
      offset: v.getUint32(q + 42, true)
    });
    q += 46 + n + v.getUint16(q + 30, true) + v.getUint16(q + 32, true);
  }
  return liste;
}

async function auspacken(blob, e) {
  if (e.verschluesselt) throw new Error('Das ZIP-Archiv ist mit einem Passwort geschützt.');
  const kopf = await ansicht(blob, e.offset, e.offset + 30);
  const von = e.offset + 30 + kopf.getUint16(26, true) + kopf.getUint16(28, true);
  const daten = blob.slice(von, von + e.gepackt);
  if (e.methode === 0) return daten;
  if (e.methode !== 8) throw new Error('Unbekanntes Packverfahren im ZIP-Archiv.');
  return new Response(daten.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
}

/* Liefert nacheinander alle Dateien, deren Name zu `passt` passt – auch aus ZIPs im ZIP. */
export async function* dateienImZip(blob, passt, tiefe = 1) {
  for (const e of await verzeichnis(blob)) {
    const innen = /\.zip$/i.test(e.name) && tiefe < MAX_TIEFE;
    if (!innen && !passt(e.name)) continue;
    const inhalt = await auspacken(blob, e);
    if (innen) yield* dateienImZip(inhalt, passt, tiefe + 1);
    else yield { name: e.name, blob: inhalt };
  }
}
