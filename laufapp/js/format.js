/* Zahlen, Zeiten und Datumsangaben: anzeigen und einlesen. Datum immer als JJJJ-MM-TT. */

const zwei = (n) => String(n).padStart(2, '0');

export const km = (m, stellen = 1) => (m / 1000).toLocaleString('de-DE', {
  minimumFractionDigits: stellen, maximumFractionDigits: stellen
});

export function dauer(sek) {
  if (sek === null || sek === undefined) return '–';
  const s = Math.round(sek);
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h}:${zwei(m)}:${zwei(s % 60)}` : `${m}:${zwei(s % 60)}`;
}

/* Sekunden pro Kilometer */
export const tempo = (lauf) => (lauf.dauer && lauf.distanz ? lauf.dauer / (lauf.distanz / 1000) : null);
export const pace = (sekProKm) => (sekProKm ? dauer(sekProKm) : '–');

export const alsIso = (d) => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
export const ausIso = (s) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
export const datum = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
export const datumKurz = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(2, 4)}`;
export const datumLang = (iso) => ausIso(iso).toLocaleDateString('de-DE', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
});
export const monatJahr = (iso) => ausIso(iso.slice(0, 7) + '-01').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });

export function leseDatum(text) {
  const s = String(text).trim();
  let m = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})$/.exec(s);
  let j, mo, t;
  if (m) [t, mo, j] = [Number(m[1]), Number(m[2]), Number(m[3].length === 2 ? '20' + m[3] : m[3])];
  else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [j, mo, t] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else return null;
  const d = new Date(j, mo - 1, t);
  return d.getMonth() === mo - 1 && d.getDate() === t ? alsIso(d) : null;
}

/* "10,5", "10.5" oder "10,5 km" -> Meter */
export function leseKm(text) {
  const m = /^(\d+(?:[.,]\d+)?)\s*(?:km)?$/i.exec(String(text).trim());
  return m ? Math.round(Number(m[1].replace(',', '.')) * 1000) : null;
}

/* "52:30" = Minuten:Sekunden, "1:05:30" = Stunden:Minuten:Sekunden, "52" = Minuten.
   Statt der Doppelpunkte geht auch "52,30". "52,5" nicht, das könnten auch zweiundfünfzigeinhalb Minuten sein. */
export function leseDauer(text) {
  const m = /^(?:(\d+):)?(\d+)(?::(\d{1,2}))?$/.exec(String(text).trim().replace(/[,.](?=\d\d(?!\d))/g, ':'));
  if (!m) return null;
  let h = 0, min, s = 0;
  if (m[3] !== undefined) { h = Number(m[1] || 0); min = Number(m[2]); s = Number(m[3]); }
  else if (m[1] !== undefined) { min = Number(m[1]); s = Number(m[2]); }
  else min = Number(m[2]);
  if (s > 59 || (h && min > 59)) return null;
  return h * 3600 + min * 60 + s;
}

/* Lange Zeiten als Teile: [[4, 'T'], [7, 'h'], [28, 'min']]; Tage und Stunden nur, wenn nötig */
export function tageStundenMinuten(sek) {
  const min = Math.round((sek || 0) / 60);
  const t = Math.floor(min / 1440), h = Math.floor(min / 60) % 24;
  return [t && [t, 'T'], (t || h) && [h, 'h'], [min % 60, 'min']].filter(Boolean);
}
