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
  try {
    tun({
      setze: (lager, wert) => tx.objectStore(lager).put(wert),
      loesche: (lager, id) => tx.objectStore(lager).delete(id),
      leere: (lager) => tx.objectStore(lager).clear()
    });
  } catch (f) { // Ohne Abbruch bliebe gespeichert, was vor dem Fehler schon geändert war.
    tx.abort();
    await fertig.catch(() => {});
    throw f;
  }
  await fertig;
}

export async function sicherung() {
  const daten = { format: 'laufbuch', version: 1, erstellt: new Date().toISOString() };
  for (const l of LAGER) daten[l] = await alle(l);
  const strom = new Blob([JSON.stringify(daten)]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(strom).blob();
}

async function entpackt(blob) {
  const kopf = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  return kopf[0] === 0x1f && kopf[1] === 0x8b ? blob.stream().pipeThrough(new DecompressionStream('gzip')) : blob.stream();
}

/* Erkennt eine Sicherung an ihrem Anfang, egal wie die Datei heißt. */
export async function istSicherung(blob) {
  try {
    const leser = (await entpackt(blob)).getReader(), { value } = await leser.read();
    leser.cancel().catch(() => {});
    return /^\s*\{\s*"format"\s*:\s*"laufbuch"/.test(new TextDecoder().decode(value?.slice(0, 200)));
  } catch { return false; }
}

/* Ist jeder Eintrag vollständig? Sonst fiele das erst auf, wenn die alten Daten schon ersetzt werden. */
const HEIL = {
  laeufe: (l) => /^\d{4}-\d\d-\d\d$/.test(l.datum) && Number.isFinite(l.distanz) && l.distanz > 0,
  spuren: (s) => Array.isArray(s.spur?.d) && Array.isArray(s.runden),
  schuhe: (s) => typeof s.name === 'string' && Number.isFinite(s.startKm),
  einstellungen: () => true
};
const heil = (daten) => LAGER.every((l) => daten[l].every((x) => typeof x?.id === 'string' && HEIL[l](x)) && new Set(daten[l].map((x) => x.id)).size === daten[l].length);

export async function leseSicherung(blob) {
  let daten;
  try {
    daten = JSON.parse(await new Response(await entpackt(blob)).text());
  } catch {
    throw new Error('Das ist keine lesbare Sicherung.');
  }
  if (daten?.format !== 'laufbuch' || daten.version !== 1 || !LAGER.every((l) => Array.isArray(daten[l]))) {
    throw new Error('Das ist keine Sicherung aus dem Laufbuch.');
  }
  if (!heil(daten)) throw new Error('Die Sicherung ist beschädigt. In der App hat sich nichts geändert.');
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
