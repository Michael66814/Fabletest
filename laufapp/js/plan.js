/* Trainingspläne: einlesen und den passenden finden. Aufbau der Datei: siehe README. */
import { leseDatum } from './format.js';

const text = (x) => typeof x === 'string';
const texte = (x) => x === undefined || (Array.isArray(x) && x.every(text));
const zeilen = (x) => Array.isArray(x) && x.every((z) => text(z) || (Array.isArray(z) && z.length === 2 && z.every(text)));

export function lesePlan(roh) {
  let p;
  try { p = JSON.parse(roh.replace(/^\uFEFF/, '')); } catch { throw new Error('Das ist kein lesbarer Trainingsplan.'); }
  if (p?.format !== 'laufplan' || p.version !== 1) throw new Error('Das ist kein Trainingsplan für das Laufbuch.');
  const kraft = p.kraft || {}, infos = p.infos || [];
  const tagOk = (t) => t && leseDatum(t.datum) === t.datum && text(t.titel) && texte(t.schritte) && (t.hinweis === undefined || text(t.hinweis)) &&
    (t.km === undefined || t.km >= 0) && (t.kraft === undefined || Object.hasOwn(kraft, t.kraft));
  const ok = text(p.name) && p.name && Array.isArray(p.wochen) && p.wochen.length &&
    p.wochen.every((w) => Array.isArray(w?.tage) && w.tage.length && w.tage.every(tagOk)) &&
    Object.values(kraft).every((k) => text(k?.name) && zeilen(k.uebungen)) && Array.isArray(infos) && infos.every((i) => text(i?.titel) && zeilen(i.zeilen));
  if (!ok) throw new Error('Der Trainingsplan ist unvollständig oder hat einen Fehler. Es wurde nichts geändert.');
  return p;
}

/* Eine neue Fassung ersetzt den Plan mit gleichem Namen oder gleichem Beginn. */
export function einordnen(plaene, p) {
  const { von } = zeitraum(p);
  return [...plaene.filter((x) => x.name !== p.name && zeitraum(x).von !== von), p];
}

export const alleTage = (p) => p.wochen.flatMap((w) => w.tage);
export const planKm = (tage) => tage.reduce((s, t) => s + (t.km || 0), 0);
export function zeitraum(p) {
  const d = alleTage(p).map((t) => t.datum).sort();
  return { von: d[0], bis: d.at(-1) };
}

/* Der laufende Plan, sonst der nächste kommende. Laufen zwei gleichzeitig, gilt der später begonnene. */
export function aktueller(plaene, heute) {
  const offen = plaene.map((p) => ({ p, ...zeitraum(p) })).filter((x) => x.bis >= heute).sort((a, b) => a.von.localeCompare(b.von));
  return (offen.findLast((x) => x.von <= heute) || offen[0])?.p || null;
}

/* Woche, in der der Tag liegt; davor die erste, danach die letzte */
export function wocheMit(p, tag) {
  const i = p.wochen.findIndex((w) => w.tage.some((t) => t.datum >= tag));
  return i < 0 ? p.wochen.length - 1 : i;
}
