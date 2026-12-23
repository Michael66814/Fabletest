/* node --test laufapp/test/ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { leseKm, leseDauer, leseDatum, dauer } from '../js/format.js';
import { leseTabelle } from '../js/csv.js';
import { leseFit } from '../js/fit.js';
import * as st from '../js/stats.js';

const lauf = (id, datum, km, zeit, mehr = {}) => ({ id, datum, distanz: km * 1000, dauer: zeit, schuhId: null, hatSpur: false, best: null, notiz: '', ...mehr });

test('liest deutsche Eingaben', () => {
  assert.equal(leseKm('10,5 km'), 10500);
  assert.equal(leseKm('abc'), null);
  assert.equal(leseDauer('52:30'), 3150);
  assert.equal(leseDauer('1:05:30'), 3930);
  assert.equal(leseDauer('52'), 3120);
  assert.equal(leseDauer('52:75'), null);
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
  assert.deepEqual([4.99, 5, 9.99, 10, 14.99, 15, 21.09, 21.1, 29.9, 30, 42.1, 42.2].map(f),
    [null, 5000, 5000, 10000, 10000, 15000, 15000, 21097.5, 21097.5, 30000, 30000, 42195]);
});

test('Rekorde: gemessen vor berechnet, berechnet nur für die eigene Strecke', () => {
  const r = Object.fromEntries(st.rekorde([
    lauf(1, '2026-01-01', 10.02, 3000), lauf(2, '2026-01-02', 12, 3480), lauf(3, '2026-01-03', 8, null, { best: { 5000: 1200 } }), lauf(4, '2026-01-04', 6, 1500)
  ]).map((x) => [x.meter, x.best]));
  assert.deepEqual([r[10000].lauf.id, r[10000].zeit, r[10000].berechnet], [2, 2900, true]);
  assert.deepEqual([r[5000].lauf.id, r[5000].zeit, r[5000].berechnet], [3, 1200, false]);
  assert.equal(r[1000], null);
  assert.deepEqual(st.zeitUeber(lauf(1, '2026-01-01', 10.02, 3000), 10000), { zeit: 3000, berechnet: false });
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
});

test('FIT: fremde und abgeschnittene Dateien werden abgelehnt', () => {
  assert.throws(() => leseFit(new ArrayBuffer(4)), /keine FIT-Datei/);
  assert.throws(() => leseFit(new TextEncoder().encode('Das ist nur Text, kein Lauf').buffer), /keine FIT-Datei/);
});
