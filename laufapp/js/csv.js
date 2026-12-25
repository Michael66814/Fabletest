/* Liest die Tabelle mit den alten Läufen. Erste Zeile: Spaltennamen. */
import { leseDatum, leseKm, leseDauer } from './format.js';

const SPALTEN = {
  datum: ['datum', 'tag', 'date'],
  distanz: ['distanz', 'km', 'kilometer', 'strecke', 'distanz (km)', 'distanz in km'],
  dauer: ['zeit', 'dauer', 'laufzeit'],
  schuh: ['schuh', 'schuhe', 'laufschuh'],
  puls: ['puls', 'ø puls', 'hf', 'herzfrequenz'],
  best5: ['5 km', '5km'], // Zeit über 5 km innerhalb eines längeren Laufs
  notiz: ['notiz', 'bemerkung', 'kommentar']
};

function zerlege(text, trenner) {
  const zeilen = [];
  let zeile = [], feld = '', inAnf = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inAnf) {
      if (c !== '"') feld += c;
      else if (text[i + 1] === '"') { feld += '"'; i++; }
      else inAnf = false;
    } else if (c === '"' && !feld) inAnf = true;
    else if (c === trenner) { zeile.push(feld); feld = ''; }
    else if (c === '\n') { zeile.push(feld); zeilen.push(zeile); zeile = []; feld = ''; }
    else if (c !== '\r') feld += c;
  }
  zeile.push(feld);
  zeilen.push(zeile);
  return zeilen.map((z) => z.map((f) => f.trim()));
}

export function leseTabelle(text) {
  const roh = text.replace(/^\uFEFF/, '');
  const kopfzeile = roh.trimStart().split('\n')[0];
  const trenner = [';', '\t', ','].find((t) => kopfzeile.includes(t)) || ';';
  const zeilen = zerlege(roh, trenner);
  const k = zeilen.findIndex((z) => z.some(Boolean));
  const kopf = k < 0 ? [] : zeilen[k].map((s) => s.toLowerCase());
  const spalte = {};
  for (const [name, namen] of Object.entries(SPALTEN)) spalte[name] = kopf.findIndex((s) => namen.includes(s));
  if (spalte.datum < 0 || spalte.distanz < 0) {
    throw new Error('Die Tabelle braucht in der ersten Zeile mindestens die Spalten „Datum“ und „Distanz“.');
  }

  const laeufe = [], fehler = [];
  zeilen.forEach((z, i) => {
    if (i <= k || !z.some(Boolean)) return;
    const wert = (n) => (spalte[n] < 0 ? '' : z[spalte[n]] || '');
    const datum = leseDatum(wert('datum'));
    const distanz = leseKm(wert('distanz'));
    const dauer = wert('dauer') ? leseDauer(wert('dauer')) : null;
    const puls = wert('puls') ? Math.round(Number(wert('puls').replace(',', '.'))) : null;
    const best5 = wert('best5') ? leseDauer(wert('best5')) : null;
    const falsch = [];
    if (!datum) falsch.push(`Datum „${wert('datum')}“`);
    if (!distanz) falsch.push(`Distanz „${wert('distanz')}“`);
    if (wert('dauer') && !dauer) falsch.push(`Zeit „${wert('dauer')}“`);
    if (wert('best5') && !best5) falsch.push(`5-km-Zeit „${wert('best5')}“`);
    if (puls !== null && !(puls > 30 && puls < 250)) falsch.push(`Puls „${wert('puls')}“`);
    if (falsch.length) fehler.push(`Zeile ${i + 1}: ${falsch.join(', ')} nicht lesbar`);
    else laeufe.push({ datum, distanz, dauer, puls, best5, schuh: wert('schuh'), notiz: wert('notiz') });
  });
  return { laeufe, fehler };
}
