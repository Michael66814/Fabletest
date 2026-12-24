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

/* ---------- Geänderte Tage ----------
   Der Plan selbst bleibt unverändert. `tausch` merkt sich nur, was an einem Tag stattdessen dran ist:
   { angezeigter Tag: [Teil, …] }. Ein Teil ist { von: Tag im Plan, titel } oder eine eigene Einheit { eigen: Kennung,
   tag: gewählter Tag, titel, km, hart, schritte }. Mehrere Teile sind ein Doppeltraining, keiner ist ein freier Tag.
   So überleben Änderungen auch eine neue Fassung des Plans. Ältere Stände haben statt der Liste ein einzelnes Teil. */

const nachTag = (p) => new Map(alleTage(p).map((t) => [t.datum, t]));
export const istFrei = (t) => /^frei\b/i.test(t.titel);
/* Die Einheiten eines angezeigten Tages */
export const teileVon = (t) => t.teile || [t];
/* Woran das Häkchen einer Einheit hängt: Es zieht mit ihr um. */
export const quelle = (teil) => teil.eigen || teil.statt || teil.datum;

const teile = (tage, tausch, d) => (tausch[d] === undefined ? [{ von: d, titel: tage.get(d).titel }] : [].concat(tausch[d]));
const ohneFrei = (tage, liste) => liste.filter((x) => x.eigen || !istFrei(tage.get(x.von)));
/* Tage, an denen wieder der Plan gilt, brauchen keinen Eintrag. */
function aufraeumen(tage, neu) {
  for (const [d, liste] of Object.entries(neu)) {
    const l = [].concat(liste);
    if (l.length === 1 ? l[0].von === d : !l.length && istFrei(tage.get(d))) delete neu[d];
  }
  return neu;
}

/* Passt die Änderungen an eine neue Fassung an: Was sie schon enthält, entfällt, und keine Einheit geht verloren. */
export function gueltigerTausch(p, tausch = {}, alt) {
  const tage = nachTag(p), vorher = alt ? nachTag(alt) : new Map(), gut = {}, fertig = new Set();
  const zeigt = (d) => [].concat(tausch[d]), nachbarn = (d) => Object.keys(tausch).filter((k) => k === d || zeigt(k).some((x) => x.von === d));
  for (const start of Object.keys(tausch)) {
    if (fertig.has(start)) continue;
    const gruppe = new Set([start]); // Tage, die durch Tauschen oder Zusammenlegen zusammenhängen
    for (const d of gruppe) for (const k of nachbarn(d)) { gruppe.add(k); for (const x of zeigt(k)) if (x.von) gruppe.add(x.von); }
    const orte = [...gruppe].filter((d) => tausch[d] !== undefined);
    for (const d of orte) fertig.add(d);
    const titel = (d) => zeigt(d).map((x) => x.titel).join(' + ') || 'Frei';
    if (orte.every((d) => tage.has(d) && tage.get(d).titel === titel(d))) continue;
    const passt = [...gruppe].every((d) => tage.has(d)), belegt = new Set(orte.flatMap((d) => zeigt(d).map((x) => x.von)));
    for (const d of orte) {
      if (!tage.has(d)) continue;
      const neu = tage.get(d).titel, drin = (x) => neu.includes(x.titel) && vorher.has(d) && !vorher.get(d).titel.includes(x.titel);
      const eigene = zeigt(d).filter((x) => x.eigen && !drin(x));
      if (passt) gut[d] = [...(belegt.has(d) || istFrei(tage.get(d)) ? [] : [{ von: d, titel: neu }]), ...zeigt(d).filter((x) => x.von || eigene.includes(x))];
      else if (eigene.length) gut[d] = [...ohneFrei(tage, [{ von: d, titel: neu }]), ...eigene];
    }
  }
  return aufraeumen(tage, gut);
}

export function mitTausch(p, tausch = {}) {
  if (!Object.keys(tausch).length) return p;
  const tage = nachTag(p);
  const einheit = (d, x) => (x.eigen ? { ...x, datum: d } : tage.has(x.von) && { ...tage.get(x.von), datum: d, ...(x.von !== d && { statt: x.von }) });
  const zeige = (d) => {
    const alle = [].concat(tausch[d]).map((x) => einheit(d, x)).filter(Boolean), l = alle.length > 1 ? alle.filter((x) => !istFrei(x)) : alle;
    if (l.length < 2) return l[0] || alle[0] || { datum: d, titel: 'Frei' };
    return { datum: d, titel: l.map((x) => x.titel).join(' + '), km: planKm(l), hart: l.some((x) => x.hart), schritte: l.flatMap((x) => x.schritte || []), teile: l };
  };
  return { ...p, wochen: p.wochen.map((w) => ({ ...w, tage: w.tage.map((t) => (tausch[t.datum] === undefined ? t : zeige(t.datum))) })) };
}

/* Tauscht, was an den Tagen a und b angezeigt wird. */
export function tausche(p, tausch, a, b) {
  const tage = nachTag(p);
  return aufraeumen(tage, { ...tausch, [a]: teile(tage, tausch, b), [b]: teile(tage, tausch, a) });
}

/* Legt die Einheiten des Tages `weg` zu denen am Tag `ziel`; `weg` wird frei. */
export function legeZusammen(p, tausch, ziel, weg) {
  const tage = nachTag(p);
  return aufraeumen(tage, { ...tausch, [ziel]: ohneFrei(tage, [...teile(tage, tausch, ziel), ...teile(tage, tausch, weg)]), [weg]: [] });
}

/* Verschiebt eine einzelne Einheit (kennung: ihre `quelle`) eines Doppeltrainings auf einen anderen Tag. */
export function trenne(p, tausch, ort, kennung, ziel) {
  const tage = nachTag(p), hier = teile(tage, tausch, ort), ist = (x) => (x.eigen || x.von) === kennung;
  return aufraeumen(tage, { ...tausch, [ort]: hier.filter((x) => !ist(x)), [ziel]: [...ohneFrei(tage, teile(tage, tausch, ziel)), ...hier.filter(ist)] });
}

export function ohneEigene(p, tausch, id) {
  return aufraeumen(nachTag(p), Object.fromEntries(Object.entries(tausch).map(([d, l]) => [d, [].concat(l).filter((x) => x.eigen !== id)])));
}

/* Setzt eine eigene Einheit auf ihren Tag: Ein freier Tag wird ersetzt, sonst entsteht ein Doppeltraining. */
export function mitEigener(p, tausch, neu) {
  const tage = nachTag(p), hier = teile(tage, tausch, neu.tag);
  if (hier.some((x) => x.eigen === neu.eigen)) return { ...tausch, [neu.tag]: hier.map((x) => (x.eigen === neu.eigen ? neu : x)) };
  const rest = ohneEigene(p, tausch, neu.eigen);
  return { ...rest, [neu.tag]: [...ohneFrei(tage, teile(tage, rest, neu.tag)), neu] };
}

/* Alles steht wieder an seinem Tag. Eigene Einheiten bleiben an dem Tag, für den sie erstellt wurden. */
export function zurueckgelegt(p, tausch, orte) {
  const neu = Object.fromEntries(Object.entries(tausch).filter(([d]) => !orte.includes(d)));
  return orte.flatMap((d) => [].concat(tausch[d] ?? [])).filter((x) => x.eigen).reduce((t, x) => mitEigener(p, t, x), neu);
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

/* Beim Trennen gehen die Läufe mit der Laufeinheit. Bleibt dort noch eine andere, entscheidet das Datum des Laufs. */
export function laeufeTrennen(p, orte, laufTage, ort, kennung, ziel) {
  const alle = teileVon(nachTag(p).get(ort)), mit = (x) => quelle(x) === kennung;
  if (!(alle.find(mit)?.km > 0)) return orte;
  const bleibtLauf = alle.some((x) => !mit(x) && x.km > 0), neu = { ...orte };
  for (const t of laufTage) if ((orte[t] || t) === ort && (!bleibtLauf || t === ziel)) { if (t === ziel) delete neu[t]; else neu[t] = ziel; }
  return neu;
}

/* Beim Zusammenlegen ziehen die Läufe mit, wenn an dem frei werdenden Tag eine Laufeinheit stand. */
export function laeufeZusammenlegen(p, orte, laufTage, ziel, weg) {
  if (!(nachTag(p).get(weg).km > 0)) return orte;
  const neu = { ...orte };
  for (const t of laufTage) if ((orte[t] || t) === weg) { if (t === ziel) delete neu[t]; else neu[t] = ziel; }
  return neu;
}
