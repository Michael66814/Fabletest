/* Liest FIT-Dateien, das Originalformat der Garmin-Uhren.
   Ausgewertet wird nur, was das Laufbuch braucht. */

const EPOCHE = 631065600; // FIT zählt Sekunden ab 31.12.1989, 00:00 UTC
const GRAD = 180 / 2 ** 31;

// Basistyp -> [Bytes, Lesefunktion, Wert für "nicht vorhanden"]
const TYPEN = {
  0x00: [1, 'getUint8', 0xff],
  0x01: [1, 'getInt8', 0x7f],
  0x02: [1, 'getUint8', 0xff],
  0x83: [2, 'getInt16', 0x7fff],
  0x84: [2, 'getUint16', 0xffff],
  0x85: [4, 'getInt32', 0x7fffffff],
  0x86: [4, 'getUint32', 0xffffffff],
  0x88: [4, 'getFloat32', NaN],
  0x89: [8, 'getFloat64', NaN],
  0x0a: [1, 'getUint8', 0],
  0x8b: [2, 'getUint16', 0],
  0x8c: [4, 'getUint32', 0]
};

const DATEI = 0, SITZUNG = 18, RUNDE = 19, PUNKT = 20, AKTIVITAET = 34;
const GEBRAUCHT = new Set([DATEI, SITZUNG, RUNDE, PUNKT, AKTIVITAET]);

function nachrichten(buffer) {
  const v = new DataView(buffer);
  const kopf = v.byteLength >= 12 ? v.getUint8(0) : 0;
  if (kopf < 12 || v.getUint32(8, false) !== 0x2e464954) throw new Error('Das ist keine FIT-Datei.');
  const ende = kopf + v.getUint32(4, true);
  if (ende > v.byteLength) throw new Error('Die FIT-Datei ist unvollständig.');

  const defs = [];
  const liste = [];
  let p = kopf;
  let letzteZeit = 0;

  while (p < ende) {
    const h = v.getUint8(p++);
    const gepackteZeit = (h & 0x80) !== 0;
    const lokal = gepackteZeit ? (h >> 5) & 3 : h & 15;

    if (!gepackteZeit && (h & 0x40)) {
      const klein = v.getUint8(p + 1) === 0;
      const d = { nummer: v.getUint16(p + 2, klein), klein, felder: [], extra: 0 };
      const n = v.getUint8(p + 4);
      p += 5;
      for (let i = 0; i < n; i++, p += 3) {
        d.felder.push([v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2)]);
      }
      if (h & 0x20) {
        const m = v.getUint8(p++);
        for (let i = 0; i < m; i++, p += 3) d.extra += v.getUint8(p + 1);
      }
      defs[lokal] = d;
      continue;
    }

    const d = defs[lokal];
    if (!d) throw new Error('Die FIT-Datei ist beschädigt.');
    const w = {};
    for (const [nr, groesse, basis] of d.felder) {
      const typ = TYPEN[basis];
      if (typ && groesse === typ[0]) {
        const x = v[typ[1]](p, d.klein);
        if (x !== typ[2] && !Number.isNaN(x)) w[nr] = x;
      }
      p += groesse;
    }
    p += d.extra;
    if (gepackteZeit) {
      const o = h & 31;
      letzteZeit += (o - (letzteZeit & 31) + 32) % 32;
      w[253] = letzteZeit;
    } else if (w[253] !== undefined) {
      letzteZeit = w[253];
    }
    if (GEBRAUCHT.has(d.nummer)) liste.push([d.nummer, w]);
  }
  return liste;
}

const geteilt = (x, d) => (x === undefined ? null : x / d);
const oderNull = (x) => (x === undefined ? null : x);

function meter(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * r / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function spurAus(punkte, start) {
  const s = { t: [], d: [], lat: [], lon: [], hr: [], ele: [] };
  let weg = 0, vorher = null, letztes = -Infinity;
  punkte.forEach((w, i) => {
    const lat = w[0] === undefined || w[1] === undefined ? null : w[0] * GRAD;
    const lon = lat === null ? null : w[1] * GRAD;
    if (w[5] !== undefined) weg = w[5] / 100;
    else if (lat !== null && vorher) weg += meter(vorher[0], vorher[1], lat, lon);
    if (lat !== null) vorher = [lat, lon];
    const t = w[253] - start;
    // Alle 2 Sekunden ein Punkt genügt und halbiert den Speicherbedarf.
    if (t - letztes < 2 && i !== punkte.length - 1) return;
    letztes = t;
    const h = w[78] !== undefined ? w[78] : w[2];
    s.t.push(t);
    s.d.push(Math.round(weg * 10) / 10);
    s.lat.push(lat === null ? null : Math.round(lat * 1e5) / 1e5);
    s.lon.push(lon === null ? null : Math.round(lon * 1e5) / 1e5);
    s.hr.push(oderNull(w[3]));
    s.ele.push(h === undefined ? null : Math.round((h / 5 - 500) * 10) / 10);
  });
  return s;
}

/* Ergebnis: null, wenn die Datei keine Aktivität ist (z. B. Schlaf- oder Schrittdaten),
   sonst eine Liste von Einheiten. Bei Mehrkampf stehen mehrere in einer Datei. */
export function leseFit(buffer) {
  const alle = nachrichten(buffer);
  const von = (nr) => alle.filter((m) => m[0] === nr).map((m) => m[1]);
  const datei = von(DATEI)[0];
  if (!datei || datei[0] !== 4) return null;

  const akt = von(AKTIVITAET)[0];
  const versatz = akt && akt[5] !== undefined && akt[253] !== undefined ? akt[5] - akt[253] : null;
  const punkte = von(PUNKT).filter((w) => w[253] !== undefined);
  const runden = von(RUNDE);

  return von(SITZUNG).filter((s) => s[2] !== undefined).map((s) => {
    const start = s[2];
    const dauer = s[7] !== undefined ? s[7] / 1000 : (s[253] || start) - start;
    const drin = (t) => t >= start && t <= start + dauer + 1;
    const spur = spurAus(punkte.filter((w) => drin(w[253])), start);
    return {
      laufen: s[5] === 1,
      startUtc: (start + EPOCHE) * 1000,
      versatz,
      distanz: s[9] !== undefined ? s[9] / 100 : spur.d.at(-1) || 0,
      dauer: s[8] !== undefined ? s[8] / 1000 : dauer,
      puls: oderNull(s[16]),
      pulsMax: oderNull(s[17]),
      anstieg: oderNull(s[22]),
      runden: runden.filter((r) => r[2] !== undefined && r[2] >= start && r[2] < start + dauer).map((r) => ({
        distanz: geteilt(r[9], 100), dauer: geteilt(r[8], 1000), puls: oderNull(r[15])
      })),
      spur
    };
  });
}
