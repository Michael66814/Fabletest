/* Alle Daten liegen in der Datenbank des Browsers auf diesem Gerät. */

const LAGER = ['laeufe', 'spuren', 'schuhe', 'einstellungen'];
let verbindung = null;

function oeffnen() {
  verbindung ||= new Promise((ok, fehler) => {
    const r = indexedDB.open('laufbuch', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('laeufe', { keyPath: 'id' });
      r.result.createObjectStore('spuren', { keyPath: 'id' });
      r.result.createObjectStore('schuhe', { keyPath: 'id' });
      r.result.createObjectStore('einstellungen', { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { verbindung = null; fehler(r.error); };
  });
  return verbindung;
}

const warte = (r) => new Promise((ok, fehler) => {
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fehler(r.error);
});

export const neueId = () => 'e' + crypto.randomUUID();

export async function alle(lager) {
  return warte((await oeffnen()).transaction(lager).objectStore(lager).getAll());
}

export async function hole(lager, id) {
  return warte((await oeffnen()).transaction(lager).objectStore(lager).get(id));
}

/* Führt mehrere Änderungen gemeinsam aus: entweder alle oder keine. */
export async function aendern(tun) {
  const tx = (await oeffnen()).transaction(LAGER, 'readwrite');
  const fertig = new Promise((ok, fehler) => {
    tx.oncomplete = ok;
    tx.onabort = tx.onerror = () => fehler(tx.error || new Error('Speichern fehlgeschlagen.'));
  });
  tun({
    setze: (lager, wert) => tx.objectStore(lager).put(wert),
    loesche: (lager, id) => tx.objectStore(lager).delete(id),
    leere: (lager) => tx.objectStore(lager).clear()
  });
  await fertig;
}

export async function sicherung() {
  const daten = { format: 'laufbuch', version: 1, erstellt: new Date().toISOString() };
  for (const l of LAGER) daten[l] = await alle(l);
  const strom = new Blob([JSON.stringify(daten)]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(strom).blob();
}

export async function leseSicherung(blob) {
  const kopf = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  const gepackt = kopf[0] === 0x1f && kopf[1] === 0x8b;
  let daten;
  try {
    const strom = gepackt ? blob.stream().pipeThrough(new DecompressionStream('gzip')) : blob.stream();
    daten = JSON.parse(await new Response(strom).text());
  } catch {
    throw new Error('Das ist keine lesbare Sicherung.');
  }
  if (daten?.format !== 'laufbuch' || daten.version !== 1 || !LAGER.every((l) => Array.isArray(daten[l]))) {
    throw new Error('Das ist keine Sicherung aus dem Laufbuch.');
  }
  return daten;
}

export function einspielen(daten) {
  return aendern((a) => {
    for (const l of LAGER) {
      a.leere(l);
      for (const w of daten[l]) a.setze(l, w);
    }
  });
}
