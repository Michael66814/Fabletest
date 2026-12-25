/* node --test laufapp/test/ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { leseKm, leseDauer, leseDatum, dauer, tageStundenMinuten } from '../js/format.js';
import { leseTabelle } from '../js/csv.js';
import { leseFit } from '../js/fit.js';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as st from '../js/stats.js';
import * as pl from '../js/plan.js';
import { verschliesse, oeffne } from '../js/planpost.js';

const lauf = (id, datum, km, zeit, mehr = {}) => ({ id, datum, distanz: km * 1000, dauer: zeit, schuhId: null, hatSpur: false, best: null, notiz: '', ...mehr });

test('liest deutsche Eingaben', () => {
  assert.equal(leseKm('10,5 km'), 10500);
  assert.equal(leseKm('abc'), null);
  assert.equal(leseDauer('52:30'), 3150);
  assert.equal(leseDauer('1:05:30'), 3930);
  assert.equal(leseDauer('52'), 3120);
  assert.equal(leseDauer('52:75'), null);
  assert.deepEqual(['52,30', '1,05,30', '1:05,30', '52.30', ' 9,05 '].map(leseDauer), [3150, 3930, 3930, 3150, 545]);
  assert.deepEqual(['52,5', '52,75', '52,300', ',30', '5230 min'].map(leseDauer), [null, null, null, null, null]);
  assert.equal(leseDatum('3.8.26'), '2026-08-03');
  assert.equal(leseDatum('31.02.2026'), null);
  assert.equal(dauer(3930), '1:05:30');
});

test('Tabelle: Anführungszeichen, Fehler mit Zeilennummer, fehlende Spalten', () => {
  const t = leseTabelle('\uFEFFDatum;Distanz;Zeit;Schuh;5 km\r\n1.2.26;10,5;52:30;"Peg; 41";24:10\r\n32.1.26;5;;;\r\n');
  assert.equal(t.laeufe.length, 1);
  assert.equal(t.laeufe[0].schuh, 'Peg; 41');
  assert.equal(t.laeufe[0].best5, 1450);
  assert.match(t.fehler[0], /^Zeile 3: Datum/);
  assert.throws(() => leseTabelle('Hallo\nWelt'), /Datum/);
});

test('Wochen beginnen montags, auch über den Jahreswechsel und die Zeitumstellung', () => {
  assert.equal(st.montag('2026-01-01'), '2025-12-29');
  assert.equal(st.montag('2026-03-29'), '2026-03-23');
  const w = st.wochen([lauf(1, '2026-03-29', 10), lauf(2, '2026-03-30', 5)], '2026-04-01', 3);
  assert.deepEqual(w.map((x) => [x.ab, x.distanz]), [['2026-03-16', 0], ['2026-03-23', 10000], ['2026-03-30', 5000]]);
});

test('Schuhkilometer: Startwert, Zuordnung, Läufe ohne Schuh', () => {
  const r = st.schuhKm([{ id: 's', startKm: 100 }], [lauf(1, '2026-01-01', 10, 1, { schuhId: 's' }), lauf(2, '2026-01-02', 5)]);
  assert.equal(r.schuhe[0].distanz, 110000);
  assert.equal(r.schuhe[0].zuletzt, '2026-01-01');
  assert.equal(r.ohne.distanz, 5000);
});

test('schnellste Teilstrecke liegt in der Mitte', () => {
  const s = { t: [0], d: [0] };
  for (let i = 1; i <= 300; i++) { s.t.push(i * 10); s.d.push(s.d.at(-1) + (i > 100 && i <= 200 ? 40 : 25)); }
  assert.ok(Math.abs(st.schnellste(s, 4000) - 1000) < 1e-6);
  assert.ok(Math.abs(st.schnellste(s, 1000) - 250) < 1e-6);
  assert.equal(st.schnellste(s, 20000), null);
});

test('Strecken: ein Lauf zählt zur längsten Strecke, die er schafft', () => {
  const f = (k) => st.streckeVon(lauf(1, '2026-01-01', k, 1));
  assert.deepEqual([4.99, 5, 9.99, 10, 14.99, 15, 21.09, 21.1, 29.9, 30, 42.1, 42.2, 49.9, 50, 99.9, 100, 120].map(f),
    [0, 5000, 5000, 10000, 10000, 15000, 15000, 21097.5, 21097.5, 30000, 30000, 42195, 42195, 50000, 50000, 100000, 100000]);
});

test('Abgleich: zwei gleiche Läufe am selben Tag bleiben zwei, erneuter Import ändert nichts', () => {
  const zwei = [lauf('a', '2025-05-05', 10, 3600), lauf('b', '2025-05-05', 10, 3600)];
  assert.equal(st.abgleich([], zwei).neu.length, 2);
  const nochmal = st.abgleich(zwei, zwei.map((l) => ({ ...l, id: l.id + '2' })));
  assert.equal(nochmal.neu.length, 0);
  assert.equal(nochmal.doppelt, 2);
});

test('Abgleich: Garmin-Datei ergänzt den notierten Lauf und behält den Schuh', () => {
  const alt = lauf('a', '2026-01-01', 10, 3000, { schuhId: 's', notiz: 'kalt' });
  const r = st.abgleich([alt], [lauf('g1', '2026-01-01', 10.04, 3004, { hatSpur: true }), lauf('g2', '2026-01-01', 5, 1500, { hatSpur: true })]);
  assert.equal(r.ergaenzt[0].neu.schuhId, 's');
  assert.equal(r.ergaenzt[0].neu.notiz, 'kalt');
  assert.deepEqual(r.neu.map((l) => l.id), ['g2']);
  // Eigene Angaben bleiben, soweit Garmin nichts Genaueres hat.
  const g = st.abgleich([{ ...alt, puls: 150, pulsMax: 180, anstieg: 90, anstrengung: 7 }], [lauf('g1', '2026-01-01', 10, 3000, { hatSpur: true, puls: 148, pulsMax: null, anstieg: 95 })]).ergaenzt[0].neu;
  assert.deepEqual([g.puls, g.pulsMax, g.anstieg, g.anstrengung], [148, 180, 95, 7]);
});

test('Höhenmeter und maximaler Puls aus der Notiz füllen nur leere Felder', () => {
  const f = (notiz, mehr) => { const l = st.mitNotizwerten({ notiz, ...mehr }); return [l.anstieg ?? null, l.pulsMax ?? null]; };
  assert.deepEqual(f('250 HM'), [250, null]);
  assert.deepEqual(f('3× 8 min @ 4:10 · Puls max. 188 · Nacht'), [null, 188]);
  assert.deepEqual(f('250 HM, Puls max 188', { anstieg: 0, pulsMax: 170 }), [0, 170]);
  assert.deepEqual(f('Puls 150, 3 Hmm, max. 4:10'), [null, null]);
  const l = lauf('a', '2026-01-01', 10, 3000);
  assert.equal(st.mitNotizwerten(l), l);
  assert.equal(st.abgleich([l], [lauf('x', '2026-01-01', 10, null, { notiz: '80 HM' })]).notizen[0].anstieg, 80);
});

test('Suche in Notizen: alle Wörter, Groß- und Kleinschreibung und Schreibweise von 3 × 8 egal', () => {
  const f = st.fundstellen;
  assert.deepEqual(f('Nacht, Schnee', 'schnee NACHT'), [[0, 5], [7, 13]]);
  assert.equal(f('Nacht, Schnee', 'Nacht Regen'), null);
  for (const s of ['3x8', '3 × 8', '3X 8 min', '3x']) assert.equal(f('3× 8 min @ 4:10', s)[0][0], 0, s);
  assert.deepEqual(f('km 17–19 (viel)', '17-19 (v'), [[3, 8], [9, 11]]);
  assert.deepEqual(f('aaa', 'a aa'), [[0, 3]]);
});

test('unplausible Eingaben fallen auf', () => {
  const f = (k, s) => !!st.unplausibel(lauf(1, '2026-01-01', k, s));
  assert.deepEqual([f(10.5, 3150), f(5, null), f(42.2, 14000)], [false, false, false]);
  assert.deepEqual([f(10.5, 5230 * 60), f(105, 3150), f(105, null), f(95, null), f(9.5, 95)], [true, true, true, true, true]);
});

test('Abgleich: Tabelle trägt Notizen bei vorhandenen Läufen nach, einmal und ohne etwas zu überschreiben', () => {
  const da = [lauf('a', '2026-01-01', 10, 3000, { schuhId: 's', puls: 150 }), lauf('b', '2026-01-02', 5, 1500, { notiz: 'kalt' })];
  const tabelle = [lauf('x', '2026-01-01', 10, null, { notiz: 'Nacht' }), lauf('y', '2026-01-02', 5, null, { notiz: 'Schnee' })];
  const r = st.abgleich(da, tabelle);
  assert.deepEqual(r.notizen, [{ ...da[0], notiz: 'Nacht' }, { ...da[1], notiz: 'kalt · Schnee' }]);
  assert.equal(r.neu.length + r.doppelt, 0);
  const nochmal = st.abgleich(r.notizen, tabelle);
  assert.equal(nochmal.notizen.length, 0);
  assert.equal(nochmal.doppelt, 2);
});

test('FIT: fremde und abgeschnittene Dateien werden abgelehnt', () => {
  assert.throws(() => leseFit(new ArrayBuffer(4)), /keine FIT-Datei/);
  assert.throws(() => leseFit(new TextEncoder().encode('Das ist nur Text, kein Lauf').buffer), /keine FIT-Datei/);
});

test('Laufzeit in Tagen, Stunden und Minuten', () => {
  const f = (s) => tageStundenMinuten(s).map((x) => x.join(' ')).join(' ');
  assert.equal(f(2 * 86400 + 3 * 3600 + 4 * 60), '2 T 3 h 4 min');
  assert.equal(f(86400), '1 T 0 h 0 min');
  assert.equal(f(86400 - 10), '1 T 0 h 0 min');
  assert.equal(f(5400), '1 h 30 min');
  assert.equal(f(0), '0 min');
});

test('Verlauf reicht bis zum ersten Lauf zurück, mindestens 12 Einträge', () => {
  const l = [{ datum: '2024-12-30', distanz: 5000 }, { datum: '2026-02-01', distanz: 7000 }];
  const w = st.wochen(l, '2026-02-01'), m = st.monate(l, '2026-02-01');
  assert.equal(w[0].ab, '2024-12-30');
  assert.equal(w.at(-1).ab, '2026-01-26');
  assert.equal(m[0].ab, '2024-12-01');
  assert.equal(m.length, 15);
  for (const x of [w, m]) assert.equal(x.reduce((a, y) => a + y.distanz, 0), 12000);
  assert.equal(st.wochen([], '2026-02-01').length, 12);
  assert.equal(st.monate([], '2026-02-01').length, 12);
});

test('Schuhfarben folgen dem ersten Lauf, neue Schuhe kommen hinten dran', () => {
  const schuhe = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
  const l = [{ schuhId: 'a', datum: '2026-03-01' }, { schuhId: 'b', datum: '2026-01-01' }, { schuhId: 'a', datum: '2026-02-01' }];
  assert.deepEqual(st.schuhReihe(schuhe, l), ['b', 'a', 'c']);
});

test('Zusammengezählte Läufe eines Tages gelten als ein Lauf, bei den Schuhen einzeln', () => {
  const l = [lauf(1, '2026-01-05', 12, 3600, { schuhId: 'a', zusammen: true }), lauf(2, '2026-01-05', 11, 3000, { schuhId: 'b', zusammen: true }),
    lauf(3, '2026-01-05', 3, 900), lauf(4, '2026-01-06', 5, null, { zusammen: true })];
  const g = st.gesamtlaeufe(l);
  assert.deepEqual(g.map((x) => [x.distanz, x.dauer, st.streckeVon(x)]), [[23000, 6600, 21097.5], [3000, 900, 0], [5000, null, 5000]]);
  assert.deepEqual(g[0].teile.map((x) => x.schuhId), ['a', 'b']);
  const mitPuls = (a, b) => st.gesamtlaeufe([{ ...l[0], dauer: 3000, puls: a }, { ...l[1], dauer: 1000, puls: b }])[0].puls;
  assert.equal(mitPuls(140, 160), 145);
  assert.equal(mitPuls(140, null), null);
  assert.deepEqual(st.summe(g), { anzahl: 3, distanz: 31000, dauer: 7500 });
  assert.equal(st.jahre(g)[0].anzahl, 3);
  assert.equal(l[0].distanz, 12000);
  assert.equal(st.schuhKm([{ id: 'a', startKm: 0 }], l).schuhe[0].distanz, 12000);
  const garmin = lauf(9, '2026-01-05', 12, 3600, { hatSpur: true });
  assert.equal(st.abgleich(l, [garmin]).ergaenzt[0].neu.zusammen, true);
});

const plan = (name, von, bis, mehr = {}) => ({ format: 'laufplan', version: 1, name, wochen: [{ tage: [{ datum: von, titel: 'Lauf', km: 8 }, { datum: bis, titel: 'Frei' }] }], ...mehr });

test('Trainingsplan: Prüfung, aktueller Plan und Austausch', () => {
  assert.equal(pl.lesePlan(JSON.stringify(plan('A', '2026-01-01', '2026-01-31'))).name, 'A');
  assert.throws(() => pl.lesePlan('{'), /kein lesbarer/);
  assert.throws(() => pl.lesePlan(JSON.stringify(plan('A', '2026-02-30', '2026-03-01'))), /unvollständig/);
  const [a, b, c] = [plan('A', '2026-01-01', '2026-01-31'), plan('B', '2026-02-01', '2026-02-28'), plan('C', '2026-04-01', '2026-04-30')];
  assert.equal(pl.aktueller([c, a, b], '2026-01-31'), a);
  assert.equal(pl.aktueller([c, a, b], '2026-02-01'), b);
  assert.equal(pl.aktueller([c, a, b], '2026-03-05'), c);
  assert.equal(pl.aktueller([a, b], '2026-03-05'), null);
  assert.deepEqual(pl.einordnen([a, b], plan('B neu', '2026-02-01', '2026-03-07')).map((p) => p.name), ['A', 'B neu']);
});

test('verschlüsselter Plan lässt sich nur mit dem privaten Schlüssel öffnen', async () => {
  const paar = () => crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['wrapKey', 'unwrapKey']);
  const jwk = async (k) => { const { key_ops, ...r } = await crypto.subtle.exportKey('jwk', k); return r; };
  const [k, fremd] = await Promise.all([paar(), paar()]);
  const post = await verschliesse('Größe: 8 × 1′', await jwk(k.publicKey));
  assert.equal(await oeffne(post, await jwk(k.privateKey)), 'Größe: 8 × 1′');
  await assert.rejects(oeffne(post, await jwk(fremd.privateKey)));
  const oeffentlich = JSON.parse(readFileSync(new URL('../plan/schluessel.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(oeffentlich).sort(), ['alg', 'e', 'kty', 'n'], 'hier darf nur der öffentliche Teil liegen');
});

test('getauschte Tage überstehen eine neue Fassung des Plans', () => {
  const tag = (datum, titel, hart) => ({ datum, titel, ...(hart && { hart }) });
  const p = (...titel) => ({ ...plan('A', '2026-01-05', '2026-01-08'), wochen: [{ tage: titel.map((t, i) => tag(`2026-01-0${5 + i}`, t, /!/.test(t))) }] });
  const titel = (x) => pl.alleTage(x).map((t) => t.titel).join(' ');
  const roh = p('Kraft', 'Sprint!', 'Locker', 'Lang!');
  let t = pl.tausche(roh, {}, '2026-01-06', '2026-01-07');
  const neu = pl.mitTausch(roh, t);
  assert.equal(titel(neu), 'Kraft Locker Sprint! Lang!');
  assert.deepEqual(pl.neueHarteFolgen(roh, neu), [['2026-01-07', '2026-01-08']]);
  assert.equal(titel(roh), 'Kraft Sprint! Locker Lang!');
  // andere Einheit an einem der Tage: Der Tausch bleibt. Tausch schon im neuen Plan: Er entfällt.
  const b = p('Kraft', 'Sprint neu!', 'Locker', 'Lang!');
  assert.equal(titel(pl.mitTausch(b, pl.gueltigerTausch(b, t))), 'Kraft Locker Sprint neu! Lang!');
  assert.deepEqual(pl.gueltigerTausch(neu, t), {});
  t = pl.tausche(roh, t, '2026-01-07', '2026-01-05');
  assert.equal(titel(pl.mitTausch(roh, t)), 'Sprint! Locker Kraft Lang!');
  t = pl.tausche(roh, pl.tausche(roh, t, '2026-01-07', '2026-01-05'), '2026-01-06', '2026-01-07');
  assert.deepEqual(t, {});
});

test('ein Lauf zieht beim Tausch mit seiner Laufeinheit um', () => {
  const [mo, di, mi, tu] = [5, 6, 7, 8].map((t) => `2026-01-0${t}`);
  const roh = { ...plan('A', mo, tu), wochen: [{ tage: [{ datum: mo, titel: 'Kraft' }, { datum: di, titel: 'Sprint', km: 6 }, { datum: mi, titel: 'Locker', km: 8 }, { datum: tu, titel: 'Ski' }] }] };
  let t = {}, orte = {};
  const tausch = (a, b, gelaufen) => { orte = pl.laeufeMitnehmen(pl.mitTausch(roh, t), orte, gelaufen, a, b); t = pl.tausche(roh, t, a, b); return orte; };
  assert.deepEqual(tausch(mo, di, [di]), { [di]: mo });       // Sprint samt Lauf auf Montag
  assert.deepEqual(tausch(mo, tu, [di]), { [di]: tu });       // weiter auf Donnerstag
  assert.deepEqual(tausch(mi, tu, [di]), { [di]: mi });       // auch gegen eine andere Laufeinheit
  assert.deepEqual(tausch(mi, di, [di]), {});                 // zurück am eigenen Datum
  [t, orte] = [{}, {}];
  assert.deepEqual(tausch(mo, di, [mo]), {});                 // am Krafttag gelaufen, Plan danach angepasst: Lauf bleibt am Datum
  [t, orte] = [{}, {}];
  assert.deepEqual(tausch(di, mi, [di]), {});                 // zwei Laufeinheiten: das Datum entscheidet
});

test('Doppeltraining und eigene Einheiten im Plan', () => {
  const [mo, di, mi, tu] = [5, 6, 7, 8].map((t) => `2026-01-0${t}`);
  const roh = (...titel) => ({ ...plan('A', mo, tu), wochen: [{ tage: [mo, di, mi, tu].map((datum, i) => ({ datum, titel: titel[i], ...(/km/.test(titel[i]) && { km: 8 }) })) }] });
  const p = roh('Kraft', '8 km', 'Frei', 'Ski'), zeigt = (x, t) => pl.alleTage(pl.mitTausch(x, t)).map((d) => d.titel).join(' | ');
  const eigene = (tag, titel, eigen = 'x1') => ({ eigen, tag, titel });
  // zusammenlegen: der andere Tag wird frei, der Lauf zieht mit
  let t = pl.legeZusammen(p, {}, mo, di);
  assert.equal(zeigt(p, t), 'Kraft + 8 km | Frei | Frei | Ski');
  assert.equal(pl.planKm(pl.alleTage(pl.mitTausch(p, t))), 8);
  assert.deepEqual(pl.teileVon(pl.alleTage(pl.mitTausch(p, t))[0]).map(pl.quelle), [mo, di]);
  assert.deepEqual(pl.laeufeZusammenlegen(p, {}, [di], mo, di), { [di]: mo });
  assert.deepEqual(pl.laeufeZusammenlegen(p, {}, [mo], di, mo), {});
  // ein Doppeltraining lässt sich als Ganzes tauschen und wieder auflösen
  t = pl.tausche(p, t, mo, tu);
  assert.equal(zeigt(p, t), 'Ski | Frei | Frei | Kraft + 8 km');
  assert.deepEqual(pl.zurueckgelegt(p, t, [mo, di, mi, tu]), {});
  // trennen: eine Einheit auf einen anderen Tag, der Lauf geht mit
  t = pl.legeZusammen(p, {}, mo, di);
  const doppelt = pl.mitTausch(p, t);
  assert.deepEqual(pl.trenne(p, t, mo, di, di), {});
  assert.equal(zeigt(p, pl.trenne(p, t, mo, di, mi)), 'Kraft | Frei | 8 km | Ski');
  assert.equal(zeigt(p, pl.trenne(p, t, mo, mo, tu)), '8 km | Frei | Frei | Ski + Kraft');
  assert.deepEqual(pl.laeufeTrennen(doppelt, { [di]: mo }, [di], mo, di, di), {});
  assert.deepEqual(pl.laeufeTrennen(doppelt, { [di]: mo }, [di], mo, di, mi), { [di]: mi });
  assert.deepEqual(pl.laeufeTrennen(doppelt, { [di]: mo }, [di], mo, mo, tu), { [di]: mo });
  // eigene Einheit: ersetzt den freien Tag, sonst Doppeltraining
  assert.equal(zeigt(p, pl.mitEigener(p, {}, eigene(mi, 'Fußball'))), 'Kraft | 8 km | Fußball | Ski');
  t = pl.mitEigener(p, {}, eigene(mo, 'Fußball'));
  assert.equal(zeigt(p, t), 'Kraft + Fußball | 8 km | Frei | Ski');
  assert.equal(zeigt(p, pl.mitEigener(p, t, eigene(mi, 'Rad'))), 'Kraft | 8 km | Rad | Ski');
  assert.deepEqual(pl.ohneEigene(p, t, 'x1'), {});
  assert.equal(zeigt(p, pl.zurueckgelegt(p, pl.tausche(p, t, mo, di), [mo, di, mi, tu])), 'Kraft + Fußball | 8 km | Frei | Ski');
  // neue Fassung des Plans: nichts geht verloren, nichts steht doppelt da
  t = pl.mitEigener(p, {}, eigene(mi, 'Fußball'));
  const neu = roh('Kraft', '8 km', 'Beine', 'Ski'), mit = roh('Kraft', '8 km', 'Fußball', 'Ski'), dazu = roh('Kraft + Fußball', '8 km', 'Frei', 'Ski');
  assert.equal(zeigt(neu, pl.gueltigerTausch(neu, t, p)), 'Kraft | 8 km | Beine + Fußball | Ski');
  assert.deepEqual(pl.gueltigerTausch(mit, t, p), {});
  assert.deepEqual(pl.gueltigerTausch(dazu, pl.mitEigener(p, {}, eigene(mo, 'Fußball')), p), {});
  t = pl.legeZusammen(p, {}, mo, di);
  const fertig = roh('Kraft + 8 km', 'Frei', 'Frei', 'Ski'), anders = roh('Kraft B', '8 km', 'Frei', 'Ski');
  assert.deepEqual(pl.gueltigerTausch(fertig, t, p), {});
  assert.equal(zeigt(anders, pl.gueltigerTausch(anders, t, p)), 'Kraft B + 8 km | Frei | Frei | Ski');
  // Stand aus einer älteren Fassung der App
  assert.equal(zeigt(p, { [mo]: { von: tu, titel: 'Ski' }, [tu]: { von: mo, titel: 'Kraft' } }), 'Ski | 8 km | Frei | Kraft');
});

test('Form: nur lockere Läufe, umgerechnet auf Puls 150', () => {
  const l = (datum, km, sek, puls, notiz = '') => ({ datum, distanz: km * 1000, dauer: km * sek, puls, notiz });
  const f = st.lockereLaeufe([l('2026-03-03', 10, 360, 150), l('2026-03-01', 10, 360, 140), l('2026-03-04', 10, 300, 155, '3× 8 min @ 4:10'), l('2026-03-05', 4, 360, 140),
    l('2026-03-06', 10, 320, 170), l('2026-03-07', 10, 360, null), l('2026-03-08', 10, 340, 150), l('2026-03-09', 18, 340, 150, 'am Ende 5k 4:50'), l('2026-03-10', 9, 360, 150, '6 Steigerungen, bis 0:10 Uhr')], (x) => x.datum === '2026-03-08');
  assert.deepEqual(f.map((x) => [x.datum, Math.round(x.form)]), [['2026-03-01', 336], ['2026-03-03', 360], ['2026-03-10', 360]]);
  const locker = (notiz) => st.lockereLaeufe([l('2026-03-01', 10, 360, 140, notiz)]).length;
  assert.deepEqual(['neue Schuhe getestet', 'am weitesten', '5-km-Test', 'Testlauf', 'Fahrtspiel', '5 km 19:50'].map(locker), [1, 1, 0, 0, 0, 0]);
  assert.equal(st.mitte([3, 1, 2]), 2);
  assert.equal(st.mitte([4, 1, 2, 3]), 2.5);
  assert.equal(Math.round(st.glaette([{ x: 0, y: 10 }, { x: 10, y: 20 }], 5)), 15);
});

test('Tempoeinheiten stehen in den Notizen', () => {
  const lies = (notiz) => { const e = st.tempoEinheiten([{ datum: '2026-01-01', notiz }])[0]; return e && [e.art, e.name, Math.round(e.zeit || e.pace)]; };
  assert.deepEqual(lies('Wind · 3× 7 min @ 4:20 (4:16)'), ['schwelle', '3 × 7 min', 256]); // Klammer: wirklich gelaufen
  assert.deepEqual(lies('3x7min 4:20'), ['schwelle', '3 × 7 min', 260]);
  assert.deepEqual(lies('2 × 10 Minuten mit 4:05–4:11 min/km (2:00 Trab)'), ['schwelle', '2 × 10 min', 248]);
  assert.deepEqual(lies('4x1 km @ 3:58'), ['intervalle', '4 × 1000 m', 238]);
  assert.deepEqual(lies('6× 400 m in 1:32 (1:30)'), ['intervalle', '6 × 400 m', 225]);
  assert.deepEqual(lies('10 min 5:20, 20 min 4:30, 10 min 5:40'), ['schwelle', '20 min', 270]);
  assert.deepEqual(lies('2× 8 min @ 4:15 + 4× 1 min @ 3:30'), ['schwelle', '2 × 8 min', 255]); // der größere Teil
  assert.deepEqual(lies('10 km 43:20'), ['schwelle', '10 km', 260]);
  assert.deepEqual(lies('5-km-Test: 19:50'), ['test', '5 km', 1190]);
  assert.deepEqual(lies('2× 5 km in 22:30'), ['schwelle', '2 × 5 km', 270]);
  for (const n of ['', '8× 1 min, 1:30 min Pause', '8× 1 min 3:00 Pause', 'km 10–12 @ 4:50 (4:35)', '20 min 4:55', '5 km, um 18:30 Uhr los', '30 km 2:35:10', '6 km à 5:25']) assert.equal(lies(n), undefined, n);

  // Verglichen wird dieselbe Einheit, mit dem letzten und dem ersten Mal
  const e = st.tempoEinheiten([['2026-03-01', '3× 7 min @ 4:10'], ['2026-01-01', '3× 7 min @ 4:20'], ['2026-02-01', '3x7 min 4:16'], ['2026-02-10', '3× 8 min @ 4:15'], ['2026-02-20', 'Locker']].map(([datum, notiz]) => ({ datum, notiz })));
  assert.deepEqual(e.map((x) => [x.datum, x.davor?.datum, x.erste?.datum]), [['2026-01-01', undefined, undefined], ['2026-02-01', '2026-01-01', '2026-01-01'], ['2026-02-10', undefined, undefined], ['2026-03-01', '2026-02-01', '2026-01-01']]);
});

test('sw.js kennt alle Dateien und trägt die Kennung ihres Inhalts', () => {
  const wurzel = new URL('../', import.meta.url), sw = readFileSync(new URL('sw.js', wurzel), 'utf8');
  const [, liste] = /const DATEIEN = (\[[\s\S]*?\]);/.exec(sw);
  const dateien = new Function(`return ${liste}`)().map((d) => (d === './' ? 'index.html' : d)).sort();
  for (const ordner of ['js/', 'css/']) for (const n of readdirSync(new URL(ordner, wurzel))) assert.ok(dateien.includes(ordner + n), `${ordner}${n} fehlt in sw.js`);
  const h = createHash('sha256');
  for (const d of dateien) h.update(d).update(readFileSync(new URL(d, wurzel)));
  assert.equal(/'laufbuch-(\w+)'/.exec(sw)[1], h.digest('hex').slice(0, 6), 'Kennung in sw.js anpassen (LAGER)');
});
