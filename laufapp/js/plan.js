/* Trainingspläne: einlesen und den passenden finden. Aufbau der Datei: siehe README. */
import { leseDatum, ausIso } from './format.js';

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

/* ---------- Getauschte Tage ----------
   Der Plan selbst bleibt unverändert. `tausch` merkt sich nur, was an einem Tag stattdessen dran ist:
   { angezeigter Tag: { von: Tag im Plan, titel } }. So überlebt ein Tausch auch eine neue Fassung des Plans. */

const nachTag = (p) => new Map(alleTage(p).map((t) => [t.datum, t]));

/* Nur Einträge, die noch passen: Der Tag muss es noch geben, und der neue Plan darf den Tausch nicht schon selbst enthalten. */
export function gueltigerTausch(p, tausch = {}) {
  const tage = nachTag(p), gut = {}, fertig = new Set();
  for (const start of Object.keys(tausch)) {
    if (fertig.has(start)) continue;
    const kreis = [];
    let d = start;
    while (tausch[d] && !fertig.has(d)) { fertig.add(d); kreis.push(d); d = tausch[d].von; }
    if (d !== start || kreis.some((x) => !tage.has(x)) || kreis.every((x) => tage.get(x).titel === tausch[x].titel)) continue;
    for (const x of kreis) gut[x] = tausch[x];
  }
  return gut;
}

export function mitTausch(p, tausch = {}) {
  if (!Object.keys(tausch).length) return p;
  const tage = nachTag(p);
  return { ...p, wochen: p.wochen.map((w) => ({ ...w, tage: w.tage.map((t) => {
    const statt = tage.get(tausch[t.datum]?.von);
    return statt ? { ...statt, datum: t.datum, statt: statt.datum } : t;
  }) })) };
}

/* Tauscht, was an den Tagen a und b angezeigt wird. */
export function tausche(p, tausch, a, b) {
  const tage = nachTag(p), neu = { ...tausch }, von = (d) => tausch[d]?.von || d;
  for (const [ort, her] of [[a, von(b)], [b, von(a)]]) {
    if (ort === her) delete neu[ort]; else neu[ort] = { von: her, titel: tage.get(her).titel };
  }
  return neu;
}

/* Zwei harte Tage hintereinander, die es im ursprünglichen Plan nicht gab: [[Tag, Folgetag], …] */
export function neueHarteFolgen(plan, geaendert) {
  const folgen = (p) => {
    const t = alleTage(p);
    return t.slice(1).map((x, i) => [t[i], x]).filter(([x, y]) => x.hart && y.hart && Math.round((ausIso(y.datum) - ausIso(x.datum)) / 864e5) === 1).map((f) => f.map((x) => x.datum));
  };
  const alt = new Set(folgen(plan).map((f) => f[0]));
  return folgen(geaendert).filter((f) => !alt.has(f[0]));
}

/* Ein gelaufener Lauf gehört zur Laufeinheit seines Tages. Wird die mit einem Tag ohne Lauf getauscht, zieht er mit um.
   `orte`: { Tag des Laufs: Tag, bei dem er im Plan steht }, `laufTage`: alle Tage mit Lauf, `p`: der Plan vor dem Tausch */
export function laeufeMitnehmen(p, orte, laufTage, a, b) {
  const tage = nachTag(p), hier = (d) => laufTage.filter((t) => (orte[t] || t) === d), neu = { ...orte };
  const vonA = hier(a), vonB = hier(b), [laufA, laufB] = [a, b].map((d) => tage.get(d).km > 0);
  // Bei zwei Laufeinheiten entscheidet das Datum, außer der Lauf ist schon einmal umgezogen.
  const alle = laufA !== laufB && (laufA ? vonA : vonB).length > 0;
  for (const [liste, ziel] of [[vonA, b], [vonB, a]]) {
    for (const t of liste) if (alle || (laufA && laufB && orte[t])) { if (t === ziel) delete neu[t]; else neu[t] = ziel; }
  }
  return neu;
}
