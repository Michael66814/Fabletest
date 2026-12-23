/* Reine Rechenfunktionen, ohne Oberfläche und Datenbank. */
import { alsIso, ausIso, tempo } from './format.js';

export const BESTZEITEN = [
  [1000, '1 km'], [5000, '5 km'], [10000, '10 km'], [21097.5, 'Halbmarathon'], [42195, 'Marathon']
];

export const nachZeit = (a, b) => (b.datum + (b.zeit || '')).localeCompare(a.datum + (a.zeit || ''));

export function montag(iso) {
  const d = ausIso(iso);
  d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return alsIso(d);
}

export function summe(laeufe) {
  let distanz = 0, dauer = 0;
  for (const l of laeufe) { distanz += l.distanz; dauer += l.dauer || 0; }
  return { anzahl: laeufe.length, distanz, dauer };
}

/* Kilometer der letzten n Wochen, älteste zuerst, auch Wochen ohne Lauf */
export function wochen(laeufe, heute, n = 12) {
  const start = ausIso(montag(heute));
  const liste = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(start);
    d.setDate(d.getDate() - 7 * i);
    liste.push({ ab: alsIso(d), distanz: 0, anzahl: 0 });
  }
  const nach = new Map(liste.map((w) => [w.ab, w]));
  for (const l of laeufe) {
    const w = nach.get(montag(l.datum));
    if (w) { w.distanz += l.distanz; w.anzahl++; }
  }
  return liste;
}

/* Die letzten n Monate mit Kilometern und Durchschnittstempo (nur Läufe mit Zeit) */
export function monate(laeufe, heute, n = 12) {
  const h = ausIso(heute);
  const liste = [];
  for (let i = n - 1; i >= 0; i--) {
    liste.push({ ab: alsIso(new Date(h.getFullYear(), h.getMonth() - i, 1)), distanz: 0, anzahl: 0, m: 0, s: 0 });
  }
  const nach = new Map(liste.map((w) => [w.ab.slice(0, 7), w]));
  for (const l of laeufe) {
    const w = nach.get(l.datum.slice(0, 7));
    if (!w) continue;
    w.distanz += l.distanz;
    w.anzahl++;
    if (l.dauer) { w.m += l.distanz; w.s += l.dauer; }
  }
  return liste.map(({ m, s, ...w }) => ({ ...w, tempo: m ? s / (m / 1000) : null }));
}

export function jahre(laeufe) {
  const nach = new Map();
  for (const l of laeufe) {
    const j = l.datum.slice(0, 4);
    if (!nach.has(j)) nach.set(j, []);
    nach.get(j).push(l);
  }
  return [...nach].sort((a, b) => b[0].localeCompare(a[0])).map(([jahr, l]) => ({ jahr, ...summe(l) }));
}

/* Schnellste Zeit über `ziel` Meter innerhalb einer Aufzeichnung */
export function schnellste(spur, ziel) {
  const { t, d } = spur;
  let best = null;
  for (let ende = 1, anfang = 0; ende < d.length; ende++) {
    if (d[ende] - d[0] < ziel) continue;
    while (d[ende] - d[anfang + 1] >= ziel) anfang++;
    // Der Startpunkt liegt meist zwischen zwei Messpunkten.
    const schritt = d[anfang + 1] - d[anfang];
    const rest = d[ende] - d[anfang] - ziel;
    const start = t[anfang] + (schritt > 0 ? rest / schritt * (t[anfang + 1] - t[anfang]) : 0);
    const zeit = t[ende] - start;
    if (zeit > 0 && (best === null || zeit < best)) best = zeit;
  }
  return best;
}

export function bestwerteAus(spur) {
  const b = {};
  for (const [m] of BESTZEITEN) {
    const s = schnellste(spur, m);
    if (s) b[m] = Math.round(s);
  }
  return b;
}

/* Läufe ohne Aufzeichnung zählen nur, wenn der ganze Lauf etwa die Distanz hatte. */
export function bestzeiten(laeufe) {
  return BESTZEITEN.map(([m, name]) => {
    let best = null;
    for (const l of laeufe) {
      let zeit = l.best?.[m], ganz = false;
      if (!zeit && !l.hatSpur && l.dauer && l.distanz >= m * 0.995 && l.distanz <= m * 1.05) {
        zeit = l.dauer;
        ganz = true;
      }
      if (zeit && (!best || zeit < best.zeit)) best = { zeit, lauf: l, ganz };
    }
    return { meter: m, name, best };
  });
}

/* Kilometer je Schuh: Startwert plus alle zugeordneten Läufe */
export function schuhKm(schuhe, laeufe) {
  const nach = new Map(schuhe.map((s) => [s.id, { schuh: s, distanz: s.startKm * 1000, anzahl: 0, zuletzt: null }]));
  const ohne = { distanz: 0, anzahl: 0 };
  for (const l of laeufe) {
    const e = nach.get(l.schuhId) || ohne;
    e.distanz += l.distanz;
    e.anzahl++;
    if (e !== ohne && (!e.zuletzt || l.datum > e.zuletzt)) e.zuletzt = l.datum;
  }
  return { schuhe: [...nach.values()], ohne };
}

/* Verlauf über die Strecke in gleich langen Abschnitten, damit die Kurve lesbar bleibt */
export function verlauf(spur, teile = 80) {
  const gesamt = spur.d.at(-1) || 0;
  const n = Math.min(teile, Math.floor(gesamt / 50));
  if (n < 2) return [];
  const f = Array.from({ length: n }, () => ({ sek: 0, m: 0, hr: 0, nHr: 0, ele: 0, nEle: 0 }));
  for (let i = 1; i < spur.d.length; i++) {
    const e = f[Math.min(n - 1, Math.floor(spur.d[i] / gesamt * n))];
    const dm = spur.d[i] - spur.d[i - 1], dt = spur.t[i] - spur.t[i - 1];
    if (dm > 0 && dt <= 30) { e.m += dm; e.sek += dt; } // Pausen verfälschen das Tempo nicht
    if (spur.hr[i]) { e.hr += spur.hr[i]; e.nHr++; }
    if (spur.ele[i] !== null) { e.ele += spur.ele[i]; e.nEle++; }
  }
  return f.map((e, i) => ({
    distanz: (i + 0.5) * gesamt / n,
    tempo: e.m > 5 ? e.sek / (e.m / 1000) : null,
    puls: e.nHr ? e.hr / e.nHr : null,
    hoehe: e.nEle ? e.ele / e.nEle : null
  }));
}

export function unplausibel(l) {
  const t = tempo(l);
  if (l.distanz > 100000) return 'Distanz über 100 km';
  if (t && t < 150) return 'schneller als 2:30/km';
  if (t && t > 900) return 'langsamer als 15:00/km';
  return null;
}

/* Vergleicht neue Läufe mit den vorhandenen.
   neu: hinzufügen · ergaenzt: Garmin-Datei zu einem von Hand notierten Lauf · doppelt: schon da */
export function abgleich(vorhanden, kandidaten) {
  const ids = new Set(vorhanden.map((l) => l.id));
  const frei = new Set(vorhanden); // jeder vorhandene Lauf passt höchstens zu einem neuen
  const erg = { neu: [], ergaenzt: [], doppelt: 0 };
  for (const k of kandidaten) {
    if (ids.has(k.id)) { erg.doppelt++; continue; }
    const passt = (l) => l.datum === k.datum &&
      Math.abs(l.distanz - k.distanz) <= Math.max(l.distanz, k.distanz) * 0.03 &&
      (l.dauer === null || k.dauer === null || Math.abs(l.dauer - k.dauer) <= Math.max(60, k.dauer * 0.05));
    const kandidat = [...frei].filter((l) => passt(l) && !(k.hatSpur && l.hatSpur))
      .sort((a, b) => Math.abs(a.distanz - k.distanz) - Math.abs(b.distanz - k.distanz))[0];
    if (!kandidat) {
      erg.neu.push(k);
      ids.add(k.id);
      continue;
    }
    frei.delete(kandidat);
    if (k.hatSpur) {
      erg.ergaenzt.push({ alt: kandidat, neu: { ...k, schuhId: kandidat.schuhId, notiz: kandidat.notiz || k.notiz } });
      ids.add(k.id);
    } else erg.doppelt++;
  }
  return erg;
}
