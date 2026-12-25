/* Reine Rechenfunktionen, ohne Oberfläche und Datenbank. */
import { alsIso, ausIso, tempo } from './format.js';

export const STRECKEN = [
  { meter: 0, name: '<5 km' },
  { meter: 5000, name: '5 km' }, { meter: 10000, name: '10 km' }, { meter: 15000, name: '15 km' },
  { meter: 21097.5, name: 'Halbmarathon' }, { meter: 30000, name: '30 km' }, { meter: 42195, name: 'Marathon' },
  { meter: 50000, name: '50 km' }, { meter: 100000, name: '100 km' }
];

export const nachZeit = (a, b) => (b.datum + (b.zeit || '')).localeCompare(a.datum + (a.zeit || ''));

export function montag(iso) {
  const d = ausIso(iso);
  d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return alsIso(d);
}

export function summe(laeufe) {
  let distanz = 0, dauer = 0;
  for (const l of laeufe.flatMap((x) => x.teile || x)) { distanz += l.distanz; dauer += l.dauer || 0; }
  return { anzahl: laeufe.length, distanz, dauer };
}

/* Wie viele Wochen oder Monate bis zum ersten Lauf zurückreichen: mindestens 12, höchstens 20 Jahre */
const ersterTag = (laeufe, heute) => laeufe.reduce((a, l) => (l.datum < a ? l.datum : a), heute);
const alleWochen = (laeufe, heute) => Math.min(1040, Math.max(12,
  Math.round((ausIso(montag(heute)) - ausIso(montag(ersterTag(laeufe, heute)))) / 6048e5) + 1));
const alleMonate = (laeufe, heute) => {
  const a = ausIso(ersterTag(laeufe, heute)), b = ausIso(heute);
  return Math.min(240, Math.max(12, (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() + 1));
};

/* Kilometer der letzten n Wochen, älteste zuerst, auch Wochen ohne Lauf. Ohne n: seit dem ersten Lauf */
export function wochen(laeufe, heute, n = alleWochen(laeufe, heute)) {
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

/* Kilometer der letzten n Monate, älteste zuerst. Ohne n: seit dem ersten Lauf */
export function monate(laeufe, heute, n = alleMonate(laeufe, heute)) {
  const h = ausIso(heute);
  const liste = [];
  for (let i = n - 1; i >= 0; i--) {
    liste.push({ ab: alsIso(new Date(h.getFullYear(), h.getMonth() - i, 1)), distanz: 0, anzahl: 0 });
  }
  const nach = new Map(liste.map((w) => [w.ab.slice(0, 7), w]));
  for (const l of laeufe) {
    const w = nach.get(l.datum.slice(0, 7));
    if (!w) continue;
    w.distanz += l.distanz;
    w.anzahl++;
  }
  return liste;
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
  for (const m of [1000, ...STRECKEN.slice(1).map((x) => x.meter)]) {
    const s = schnellste(spur, m);
    if (s) b[m] = Math.round(s);
  }
  return b;
}

/* Jeder Lauf zählt zur längsten Strecke, die er schafft: 5 bis unter 10 km als 5 km und so weiter. */
/* Läufe eines Tages, die als `zusammen` markiert sind (z. B. Schuhwechsel unterwegs), zu einem
   Gesamtlauf mit `teile` verbinden. Nur die Schuhe zählen einzeln. */
export function gesamtlaeufe(laeufe) {
  const tage = new Map(), liste = [];
  for (const l of laeufe) {
    const g = l.zusammen && tage.get(l.datum);
    if (g) {
      g.teile.push(l);
      g.distanz += l.distanz;
      // Durchschnittspuls nach Zeit gewichtet
      g.puls = g.puls && l.puls && g.dauer && l.dauer ? (g.puls * g.dauer + l.puls * l.dauer) / (g.dauer + l.dauer) : null;
      g.dauer = g.dauer && l.dauer ? g.dauer + l.dauer : null;
    } else if (l.zusammen) {
      const neu = { ...l, teile: [l] };
      tage.set(l.datum, neu);
      liste.push(neu);
    } else liste.push(l);
  }
  return liste;
}

export const streckeVon = (l) => STRECKEN.findLast((s) => l.distanz >= s.meter).meter;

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

/* Reihenfolge, in der die Schuhe zum ersten Mal gelaufen wurden. Daran hängt ihre Farbe,
   damit ein neuer Schuh die Farben der anderen nicht verändert. */
export function schuhReihe(schuhe, laeufe) {
  const erster = new Map();
  for (const l of laeufe) if (l.schuhId && !(erster.get(l.schuhId) <= l.datum)) erster.set(l.schuhId, l.datum);
  const wann = (s) => erster.get(s.id) || '9999';
  return [...schuhe].sort((a, b) => wann(a).localeCompare(wann(b)) || a.name.localeCompare(b.name, 'de')).map((s) => s.id);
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
  if (!t && l.distanz > 50000) return 'Distanz über 50 km, keine Zeit';
  if (t && t < 150) return 'schneller als 2:30/km';
  if (t && t > 900) return 'langsamer als 15:00/km';
  return null;
}

/* Vergleicht neue Läufe mit den vorhandenen.
   neu: hinzufügen · ergaenzt: Garmin-Datei zu einem von Hand notierten Lauf
   notizen: Lauf ist da, seine Notiz aber noch nicht · doppelt: schon da */
export function abgleich(vorhanden, kandidaten) {
  const ids = new Set(vorhanden.map((l) => l.id));
  const frei = new Set(vorhanden); // jeder vorhandene Lauf passt höchstens zu einem neuen
  const erg = { neu: [], ergaenzt: [], notizen: [], doppelt: 0 };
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
      const { schuhId, notiz, anstrengung, zusammen } = kandidat, eigene = Object.fromEntries(['puls', 'pulsMax', 'anstieg'].map((n) => [n, k[n] ?? kandidat[n] ?? null]));
      erg.ergaenzt.push({ alt: kandidat, neu: { ...k, ...eigene, schuhId, notiz: notiz || k.notiz, ...(anstrengung && { anstrengung }), ...(zusammen && { zusammen: true }) } });
      ids.add(k.id);
    } else if (k.notiz && !(kandidat.notiz || '').includes(k.notiz)) {
      erg.notizen.push(mitNotizwerten({ ...kandidat, notiz: [kandidat.notiz, k.notiz].filter(Boolean).join(' · ') }));
    } else erg.doppelt++;
  }
  return erg;
}

/* Übernimmt Höhenmeter und maximalen Puls, wenn sie nur in der Notiz stehen, z. B. „250 HM“ oder „Puls max. 180“. */
export function mitNotizwerten(l) {
  const zahl = (muster) => { const m = muster.exec(l.notiz || ''); return m ? Number(m[1]) : null; };
  const hm = zahl(/(?<![\d.,])(\d{1,4})\s*(?:HM|Höhenmeter)(?![a-zäöüß])/i), max = zahl(/(?:puls\s*max|max\.?\s*puls)[.:\s]*(\d{2,3})(?!\d)/i);
  const neu = { ...((l.anstieg ?? null) === null && hm !== null && { anstieg: hm }), ...(!l.pulsMax && max > 30 && max < 250 && { pulsMax: max }) };
  return Object.keys(neu).length ? { ...l, ...neu } : l;
}

/* Sucht in einer Notiz: Alle Wörter müssen vorkommen, die Reihenfolge ist egal. „3x8“ findet auch „3× 8 min“.
   Liefert die Fundstellen als [von, bis], ohne Treffer null. */
export function fundstellen(notiz, suche) {
  const woerter = suche.trim().replace(/(\d)\s*[x×](?:\s*(?=\d)|$)/gi, '$1×').split(/\s+/).filter(Boolean), stellen = [];
  for (const w of woerter) {
    const muster = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[-–]/g, '[-–]').replace(/(\d)[x×](\d?)/gi, (_, a, b) => `${a}\\s*[x×]${b && '\\s*' + b}`);
    const funde = [...notiz.matchAll(new RegExp(muster, 'gi'))].map((m) => [m.index, m.index + m[0].length]);
    if (!funde.length) return null;
    stellen.push(...funde);
  }
  // Überlappende Fundstellen zusammenfassen
  return stellen.sort((a, b) => a[0] - b[0]).reduce((alle, s) => { const l = alle.at(-1); if (l && s[0] <= l[1]) l[1] = Math.max(l[1], s[1]); else alle.push(s); return alle; }, []);
}

/* ---------- Form ----------
   Bei lockeren Läufen steigt das Tempo ungefähr im selben Verhältnis wie der Puls. Umgerechnet auf Puls 150
   lassen sie sich vergleichen: Wird dieses Tempo schneller, wird man fitter. */
export const FORMPULS = 150;
const SCHNELL = /@|\d\s*[×x]\s*\d|\b[34]:\d\d\b|sprint|fahrtspiel|intervall|schwelle|test(?:lauf)?\b/i;

/* Lockere Läufe mit Puls, ältester zuerst: [{lauf, datum, form}], form in s/km. `hart(lauf)`: Tempotraining laut Plan */
export function lockereLaeufe(laeufe, hart = () => false) {
  return laeufe.filter((l) => l.puls && l.dauer && l.distanz >= 5000 && l.puls <= 160 && l.dauer / l.distanz * 1000 <= 435 && !hart(l) &&
    !(l.teile || [l]).some((t) => SCHNELL.test(t.notiz || '') || ausNotiz(t.notiz || '')))
    .map((l) => ({ lauf: l, datum: l.datum, form: l.dauer / l.distanz * 1000 * l.puls / FORMPULS })).sort((a, b) => a.datum.localeCompare(b.datum));
}

export function mitte(zahlen) {
  const z = [...zahlen].sort((a, b) => a - b), m = z.length >> 1;
  return z.length % 2 ? z[m] : (z[m - 1] + z[m]) / 2;
}

/* Geglätteter Verlauf: nahe Läufe zählen mehr als entfernte. punkte: [{x, y}] mit x in Tagen */
export function glaette(punkte, x, breite = 21) {
  let summe = 0, gewicht = 0;
  for (const p of punkte) { const g = Math.exp(-0.5 * ((p.x - x) / breite) ** 2); summe += g * p.y; gewicht += g; }
  return summe / gewicht;
}

/* ---------- Tempotraining ----------
   Die Einheiten stehen in den Notizen, z. B. „3× 8 min @ 4:15 (4:12)“ oder „5× 1000 m @ 3:55“. In Klammern steht das
   gelaufene Tempo, es zählt vor dem geplanten. Mit „in“ statt „@“ ist es die Zeit für die Strecke („800 m in 3:00“). */
const ZEIT = '(\\d{1,2}:\\d\\d)', ENDE = '(?![:\\d]|\\s*(?:min(?!\\s*/)|h|uhr|pause|trab)\\b)', CIRCA = '\\s*(?:ca\\.?|~)?\\s*'; // Pausen und Uhrzeiten zählen nicht
const EINHEIT = new RegExp(`((?:\\d+\\s*[×x]\\s*)*)(\\d+(?:[.,]\\d+)?)\\s*(min(?:uten)?|sek|s|km|k|m(?:eter)?)(?![a-zäöüß])\\s*(@|à|in|mit)?${CIRCA}${ZEIT}(?:\\s*[–-]\\s*${ZEIT})?${ENDE}(?:\\s*(?:min\\s*)?/\\s*km)?(?:\\s*\\(${CIRCA}${ZEIT}${ENDE}[^)]*\\))?`, 'gi');
const TEST = new RegExp(`(?<!\\d|[×x]\\s*)5\\s*-?\\s*km?(?![a-zäöüß])[^\\d(]{0,15}(\\d\\d:\\d\\d)(?![:\\d]|\\s*uhr)(?:\\s*min)?(?:\\s*\\(${CIRCA}${ZEIT})?`, 'i');
const TEMPO_AB = 280; // langsamer als 4:40 /km ist kein Tempotraining
const istTempo = (pace) => pace > 150 && pace < TEMPO_AB;
const sek = (t) => { const [m, s] = t.split(':'); return m * 60 + Number(s); };
const mengeText = (m) => (m < 5000 ? `${m} m` : `${(m / 1000).toLocaleString('de-DE')} km`);

function ausNotiz(notiz) {
  const test = TEST.exec(notiz);
  if (test) {
    const zeit = sek(test[1]), pace = test[2] ? sek(test[2]) : zeit / 5;
    if (istTempo(pace)) return { art: 'test', name: '5 km', pace, zeit };
  }
  return [...notiz.matchAll(EINHEIT)].map(([, mal, zahl, einheit, wort, von, bis, gelaufen]) => {
    const n = Number(zahl.replace(',', '.')), meter = /^k/i.test(einheit) ? n * 1000 : /^m(?!in)/i.test(einheit) ? n : 0;
    // Bei Strecken kann es auch die Zeit dafür sein: „800 m in 3:00“, „10 km 41:20“
    const alsPace = (t) => [meter && (/^in$/i.test(wort) || t >= 600) && t / meter * 1000, t].find(istTempo);
    const pace = (gelaufen && alsPace(sek(gelaufen))) || alsPace(bis ? (sek(von) + sek(bis)) / 2 : sek(von));
    const faktoren = (mal.match(/\d+/g) || []).map(Number).filter((x) => x !== 1), min = meter ? meter / 1000 * pace / 60 : /^s/i.test(einheit) ? n / 60 : n;
    return { art: min >= 6 ? 'schwelle' : 'intervalle', pace, umfang: faktoren.reduce((a, b) => a * b, min),
      name: [...faktoren, meter ? mengeText(meter) : `${n.toLocaleString('de-DE')} ${/^s/i.test(einheit) ? 's' : 'min'}`].join(' × ') };
  }).filter((x) => x.pace).sort((a, b) => b.umfang - a.umfang)[0]; // Hauptteil der Einheit
}

/* Tempoeinheiten, älteste zuerst: [{lauf, datum, art, name, pace, zeit, davor, erste}], pace in s/km, zeit nur beim Test.
   `davor` und `erste` sind die letzte und die erste gleiche Einheit vorher. art: schwelle (ab 6 min am Stück), intervalle
   oder test (5 km auf Zeit) */
export function tempoEinheiten(laeufe) {
  const liste = laeufe.map((lauf) => ({ lauf, datum: lauf.datum, ...ausNotiz(lauf.notiz || '') })).filter((x) => x.art).sort((a, b) => a.datum.localeCompare(b.datum));
  liste.forEach((e, i) => { const gleiche = liste.slice(0, i).filter((x) => x.art === e.art && x.name === e.name); e.davor = gleiche.at(-1) || null; e.erste = gleiche[0] || null; });
  return liste;
}
