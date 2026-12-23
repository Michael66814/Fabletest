import { el, meldung, frage } from './ui.js';
import * as db from './db.js';
import { km, dauer, pace, tempo, datum, datumKurz, datumLang, monatJahr, ausIso, leseKm, leseDauer } from './format.js';
import * as st from './stats.js';
import { saeulen, linie } from './charts.js';
import { strecke } from './karte.js';
import { leseDateien, ausTabelle, heute } from './import.js';

const inhalt = document.getElementById('inhalt');
const stand = { laeufe: [], schuhe: [], einst: {} };
let entwurf = null;   // eingelesene, noch nicht übernommene Läufe
let gezeigt = 60;     // Länge der Laufliste
const quer = matchMedia('(orientation: landscape) and (min-width: 640px)'); // wie in app.css

async function laden() {
  const [laeufe, schuhe, einst] = await Promise.all(['laeufe', 'schuhe', 'einstellungen'].map(db.alle));
  stand.laeufe = laeufe.sort(st.nachZeit);
  stand.schuhe = schuhe.sort((a, b) => a.weg - b.weg || a.name.localeCompare(b.name, 'de'));
  stand.einst = Object.fromEntries(einst.map((e) => [e.id, e.wert]));
}

async function speichern(tun) {
  await db.aendern(tun);
  await laden();
}

const gehe = (ziel) => { if (location.hash === ziel) zeichne(); else location.hash = ziel; };
const schuhName = (id) => stand.schuhe.find((s) => s.id === id)?.name || null;
const einheit = (zahl, was) => [zahl, ' ', el('small', null, was)];
const laeufeText = (n) => `${n.toLocaleString('de-DE')} ${n === 1 ? 'Lauf' : 'Läufe'}`;

/* Bricht eine Aktion mit Fehlermeldung ab, statt still zu scheitern. */
const sicher = (tun) => async (e) => {
  e?.preventDefault?.();
  try { await tun(e); } catch (f) {
    console.warn(f);
    meldung(f?.name === 'QuotaExceededError' ? 'Der Speicher auf dem Handy ist voll. Es wurde nichts gespeichert.' : f.message || 'Das hat nicht geklappt.');
  }
};

function schuhWahl(gewaehlt, attr = {}) {
  return el('select', attr, el('option', { value: '' }, 'Kein Schuh'),
    stand.schuhe.filter((s) => !s.weg || s.id === gewaehlt).map((s) => el('option', { value: s.id, selected: s.id === gewaehlt }, s.name)));
}

const feld = (name, eingabe, hinweis) => el('label', { class: 'feld' }, el('span', null, name), eingabe, hinweis && el('small', null, hinweis));
const kachel = (titel, wert) => el('div', { class: 'kachel' }, el('span', null, titel), el('b', null, wert));
const zurueck = (ziel, text) => el('a', { class: 'zurueck', href: ziel }, '‹ ' + text);

/* ---------- Läufe ---------- */

function laufZeile(l) {
  const s = schuhName(l.schuhId);
  return el('li', null, el('a', { class: 'lauf', href: '#/lauf/' + l.id },
    el('span', { class: 'tag' }, el('b', null, String(ausIso(l.datum).getDate())), ausIso(l.datum).toLocaleDateString('de-DE', { weekday: 'short' })),
    el('span', { class: 'weite' }, einheit(km(l.distanz, 2), 'km')),
    el('span', { class: 'werte' }, `${dauer(l.dauer)}  ·  ${pace(tempo(l))} /km`, el('span', null, s || 'Kein Schuh'))));
}

function ansichtLaeufe(filter) {
  let liste = stand.laeufe, kopf;
  if (filter) {
    const id = filter === 'ohne' ? null : filter;
    liste = liste.filter((l) => (schuhName(l.schuhId) ? l.schuhId : null) === id);
    kopf = [zurueck('#/schuhe', 'Schuhe'), el('h1', null, id ? schuhName(id) || 'Schuh' : 'Läufe ohne Schuh')];
  } else {
    const h = heute();
    const seit = (ab) => km(st.summe(liste.filter((l) => l.datum >= ab)).distanz);
    kopf = [
      el('div', { class: 'kopf' }, el('h1', null, 'Läufe'), el('a', { class: 'knopf klein', href: '#/neu' }, 'Eintragen')),
      liste.length > 0 && el('div', { class: 'kacheln' },
        kachel(quer.matches ? 'Woche' : 'Diese Woche', einheit(seit(st.montag(h)), 'km')),
        kachel(quer.matches ? 'Monat' : 'Dieser Monat', einheit(seit(h.slice(0, 7) + '-01'), 'km')),
        kachel(quer.matches ? 'Jahr' : 'Dieses Jahr', einheit(seit(h.slice(0, 4) + '-01-01'), 'km')))
    ];
  }
  if (!liste.length) {
    return [kopf, filter ? el('p', { class: 'leer' }, 'Hier ist noch kein Lauf zugeordnet.')
      : el('div', { class: 'leer' }, el('p', null, 'Noch keine Läufe. Hol sie aus einer Garmin-Datei oder deiner Tabelle, oder trag einen Lauf von Hand ein.'),
        el('a', { class: 'knopf', href: '#/daten' }, 'Läufe importieren'))];
  }
  const teile = [];
  let monat = '', ul = null;
  for (const l of liste.slice(0, gezeigt)) {
    if (l.datum.slice(0, 7) !== monat) {
      monat = l.datum.slice(0, 7);
      const summe = st.summe(liste.filter((x) => x.datum.startsWith(monat)));
      ul = el('ul', { class: 'liste' });
      teile.push(el('h2', { class: 'monat' }, monatJahr(l.datum), el('span', null, km(summe.distanz) + ' km')), ul);
    }
    ul.append(laufZeile(l));
  }
  if (liste.length > gezeigt) teile.push(el('button', { class: 'knopf leise breit', onclick: () => { gezeigt += 200; zeichne(false); } }, 'Ältere Läufe zeigen'));
  return [kopf, teile];
}

async function ansichtLauf(id) {
  const l = stand.laeufe.find((x) => x.id === id);
  if (!l) return [zurueck('#/laeufe', 'Läufe'), el('p', { class: 'leer' }, 'Diesen Lauf gibt es nicht mehr.')];
  const daten = l.hatSpur ? await db.hole('spuren', id) : null;
  const teile = [zurueck('#/laeufe', 'Läufe'),
    el('h1', { class: 'datum' }, datumLang(l.datum), l.zeit && el('span', null, l.zeit + ' Uhr')),
    el('p', { class: 'gross' }, einheit(km(l.distanz, 2), 'km')),
    el('div', { class: 'kacheln' }, kachel('Zeit', dauer(l.dauer)), kachel('Pace', einheit(pace(tempo(l)), '/km')),
      l.puls && kachel('Puls', einheit(String(l.puls), l.pulsMax ? `max. ${l.pulsMax}` : 'Schnitt')),
      l.anstieg !== null && kachel('Anstieg', einheit(String(l.anstieg), 'm')))];

  teile.push(feld('Schuh', schuhWahl(l.schuhId, {
    onchange: sicher(async (e) => {
      await speichern((a) => a.setze('laeufe', { ...l, schuhId: e.target.value || null }));
      meldung('Schuh gespeichert.');
      zeichne(false);
    })
  }), !stand.schuhe.length && 'Schuhe legst du unter „Schuhe“ an.'));
  if (l.notiz) teile.push(el('p', { class: 'notiz' }, l.notiz));

  if (daten) {
    const mit = stand.einst.karte === true;
    const k = strecke(daten.spur, mit);
    if (k) {
      teile.push(k, el('button', { class: 'knopf leise breit', onclick: sicher(async () => {
        await speichern((a) => a.setze('einstellungen', { id: 'karte', wert: !mit }));
        zeichne(false);
      }) }, mit ? 'Kartenhintergrund ausblenden' : 'Kartenhintergrund einblenden'),
      !mit && el('p', { class: 'hinweis' }, 'Dafür lädt die App Kartenbilder von OpenStreetMap. Der Dienst erfährt so, welche Gegend du ansiehst, aber nicht deine Strecke.'));
    }
    const v = st.verlauf(daten.spur);
    if (v.length > 1) {
      const ende = v.at(-1).distanz;
      const schritt = [500, 1000, 2000, 5000, 10000, 20000].find((s) => ende / s <= 6) || 50000;
      const achseX = [];
      for (let x = schritt; x <= ende; x += schritt) achseX.push([x, (x / 1000).toLocaleString('de-DE') + ' km']);
      const kurve = (titel, feldName, zeige, mehr) => linie({
        titel, achseX, punkte: v.map((p) => ({ x: p.distanz, y: p[feldName] })), achseY: zeige,
        ablesen: (i) => [`${zeige(v[i][feldName])} ${mehr.was}`, `bei ${km(v[i].distanz)} km`], ...mehr
      });
      const rund = (w) => String(Math.round(w));
      teile.push(kurve('Tempo', 'tempo', pace, { was: '/km', umgekehrt: true, minSpanne: 60 }),
        kurve('Puls', 'puls', rund, { was: 'Schläge/min', minSpanne: 30 }),
        kurve('Höhe', 'hoehe', rund, { was: 'm', minSpanne: 30 }));
    }
    if (daten.runden.length > 1) {
      teile.push(el('h2', null, 'Runden'), el('table', { class: 'tabelle' },
        el('thead', null, el('tr', null, ['Nr.', 'km', 'Zeit', 'Pace', 'Puls'].map((t) => el('th', { scope: 'col' }, t)))),
        el('tbody', null, daten.runden.map((r, i) => el('tr', null, [i + 1, r.distanz === null ? '–' : km(r.distanz, 2), dauer(r.dauer), pace(tempo(r)), r.puls || '–']
          .map((w) => el('td', null, String(w))))))));
    }
  }
  teile.push(el('div', { class: 'knoepfe' },
    el('a', { class: 'knopf leise', href: '#/bearbeiten/' + l.id }, 'Bearbeiten'),
    el('button', { class: 'knopf leise', onclick: sicher(async () => {
      if (!await frage(`Lauf vom ${datum(l.datum)} über ${km(l.distanz, 2)} km löschen?`, 'Löschen')) return;
      await speichern((a) => { a.loesche('laeufe', l.id); a.loesche('spuren', l.id); });
      meldung('Lauf gelöscht.');
      gehe('#/laeufe');
    }) }, 'Löschen')));
  return teile;
}

function ansichtFormular(id) {
  const alt = id ? stand.laeufe.find((x) => x.id === id) : null;
  if (id && !alt) return ansichtLauf(id);
  const f = {
    datum: el('input', { type: 'date', required: true, max: heute(), value: alt?.datum || heute() }),
    distanz: el('input', { type: 'text', inputmode: 'decimal', required: true, placeholder: '10,5', value: alt ? String(alt.distanz / 1000).replace('.', ',') : '' }),
    dauer: el('input', { type: 'text', placeholder: '52:30', value: alt?.dauer ? dauer(alt.dauer) : '' }),
    puls: el('input', { type: 'number', min: 30, max: 250, value: alt?.puls || '' }),
    schuh: schuhWahl(alt ? alt.schuhId : stand.einst.schuh),
    notiz: el('textarea', { rows: 2, wert: alt?.notiz || '' })
  };
  const absenden = sicher(async () => {
    const distanz = leseKm(f.distanz.value);
    const zeit = f.dauer.value.trim() ? leseDauer(f.dauer.value) : null;
    if (!distanz) { f.distanz.focus(); throw new Error('Die Distanz bitte in Kilometern angeben, z. B. 10,5.'); }
    if (f.dauer.value.trim() && !zeit) { f.dauer.focus(); throw new Error('Die Zeit bitte als 52:30 oder 1:05:30 angeben.'); }
    const l = {
      ...(alt || { id: db.neueId(), quelle: 'hand', zeit: null, pulsMax: null, anstieg: null, hatSpur: false, best: null }),
      datum: f.datum.value, distanz, dauer: zeit, puls: Number(f.puls.value) || null,
      schuhId: f.schuh.value || null, notiz: f.notiz.value.trim()
    };
    await speichern((a) => a.setze('laeufe', l));
    meldung('Lauf gespeichert.');
    gehe('#/lauf/' + l.id);
  });
  return [zurueck(alt ? '#/lauf/' + alt.id : '#/laeufe', 'Zurück'), el('h1', null, alt ? 'Lauf bearbeiten' : 'Lauf eintragen'),
    el('form', { onsubmit: absenden },
      feld('Datum', f.datum), feld('Distanz in km', f.distanz), feld('Zeit', f.dauer, 'Minuten:Sekunden oder Stunden:Minuten:Sekunden'),
      feld('Durchschnittspuls', f.puls), feld('Schuh', f.schuh), feld('Notiz', f.notiz),
      el('button', { class: 'knopf breit' }, 'Speichern'))];
}

/* ---------- Statistik ---------- */

const zeitraum = { jahr: null, monat: null }; // gewählte Rekord-Zeiträume

function rekordTabelle(eng) {
  const l = stand.laeufe;
  const jahre = [...new Set(l.map((x) => x.datum.slice(0, 4)))];
  const monate = [...new Set(l.map((x) => x.datum.slice(0, 7)))];
  if (!jahre.includes(zeitraum.jahr)) zeitraum.jahr = jahre[0]; // Läufe sind absteigend sortiert
  if (!monate.includes(zeitraum.monat)) zeitraum.monat = monate[0];
  const monatKurz = (m) => ausIso(m + '-01').toLocaleDateString('de-DE', { month: 'short' }).replace('.', '').slice(0, 3) + ' ' + m.slice(2, 4);
  const huelle = el('div');

  const zeichneTabelle = () => {
    const spalten = [l, l.filter((x) => x.datum.startsWith(zeitraum.jahr)), l.filter((x) => x.datum.startsWith(zeitraum.monat))];
    const werte = spalten.map(st.rekorde);
    const wahl = (name, feldName, liste, text) => el('select', { 'aria-label': name, onchange: (e) => { zeitraum[feldName] = e.target.value; zeichneTabelle(); } },
      liste.map((x) => el('option', { value: x, selected: x === zeitraum[feldName] }, text(x))));
    const zelle = (lauf, text) => el('td', null, lauf ? el('a', { href: '#/lauf/' + lauf.id }, el('b', null, text), el('small', null, datumKurz(lauf.datum))) : '–');
    const laengster = (liste) => liste.reduce((a, b) => (b.distanz > a.distanz ? b : a));
    huelle.replaceChildren(el('table', { class: 'tabelle rekorde' },
      el('thead', null, el('tr', null, el('th', { scope: 'col' }, 'Strecke'), el('th', { scope: 'col' }, 'Gesamt'),
        el('th', { scope: 'col' }, wahl('Jahr', 'jahr', jahre, String)), el('th', { scope: 'col' }, wahl('Monat', 'monat', monate, monatKurz)))),
      el('tbody', null, werte[0].map((s, i) => s.best && el('tr', null, el('th', { scope: 'row' }, eng && s.kurz || s.name),
        werte.map((w) => zelle(w[i].best?.lauf, w[i].best && (w[i].best.berechnet ? '≈' : '') + dauer(w[i].best.zeit))))),
      el('tr', null, el('th', { scope: 'row' }, 'Längster'), spalten.map((x) => zelle(laengster(x), km(laengster(x).distanz) + ' km'))))),
    el('p', { class: 'hinweis umbruch' }, '≈ aus dem Durchschnittstempo eines längeren Laufs berechnet.'));
  };
  zeichneTabelle();
  return huelle;
}

let sortierung = 'neu';

function ansichtStrecke(wert) {
  const s = st.STRECKEN.find((x) => String(x.meter) === wert) || st.STRECKEN[0];
  const laeufe = stand.laeufe.filter((l) => st.streckeVon(l) === s.meter).map((l) => ({ l, z: st.zeitUeber(l, s.meter) }));
  const nachTempo = laeufe.filter((x) => x.z).sort((a, b) => a.z.zeit - b.z.zeit);
  const liste = sortierung === 'neu' ? laeufe : [...nachTempo, ...laeufe.filter((x) => !x.z)];
  const naechste = st.STRECKEN[st.STRECKEN.indexOf(s) + 1];
  const zeit = (z) => (z ? (z.berechnet ? '≈' : '') + dauer(z.zeit) : '–');
  const knopf = (name, text) => el('button', { 'aria-pressed': String(sortierung === name), onclick: () => { sortierung = name; zeichne(false); } }, text);
  return [zurueck('#/statistik', 'Statistik'), el('h1', null, 'Läufe nach Strecke'),
    el('nav', { class: 'auswahl', 'aria-label': 'Strecke' }, st.STRECKEN.map((x) => el('a', { href: '#/strecke/' + x.meter, 'aria-current': x === s && 'true' }, x.name))),
    el('p', { class: 'hinweis' }, naechste ? `Alle Läufe ab ${km(s.meter, s.meter % 1000 ? 1 : 0)} und unter ${km(naechste.meter, naechste.meter % 1000 ? 1 : 0)} km` : 'Alle Läufe ab 42,195 km'),
    !laeufe.length ? el('p', { class: 'leer' }, 'Hier gibt es noch keinen Lauf.') : [
      el('div', { class: 'kacheln' }, kachel('Läufe', String(laeufe.length)), kachel('Bestzeit', zeit(nachTempo[0]?.z)),
        kachel('Zusammen', einheit(km(st.summe(laeufe.map((x) => x.l)).distanz), 'km'))),
      el('div', { class: 'auswahl', role: 'group', 'aria-label': 'Sortierung' }, knopf('neu', 'Neueste zuerst'), knopf('schnell', 'Schnellste zuerst')),
      el('ul', { class: 'liste' }, liste.map(({ l, z }) => el('li', null, el('a', { class: 'lauf strecke', href: '#/lauf/' + l.id },
        el('span', { class: 'tag' }, el('b', null, l.datum.slice(8, 10) + '.' + l.datum.slice(5, 7) + '.'), l.datum.slice(0, 4)),
        el('span', { class: 'weite' }, zeit(z)),
        el('span', { class: 'werte' }, km(l.distanz, 2) + ' km', l.dauer && ` in ${dauer(l.dauer)}`, el('span', null, l.dauer ? `${pace(tempo(l))} /km` : 'Gesamtzeit nicht notiert')))))),
      el('p', { class: 'hinweis' }, `Groß steht die Zeit über ${s.name}. ≈ heißt: aus dem Durchschnittstempo des ganzen Laufs berechnet.`)]];
}

function ansichtStatistik(_, masse = {}) {
  const l = stand.laeufe;
  if (!l.length) return [el('h1', null, 'Statistik'), el('p', { class: 'leer' }, 'Sobald Läufe da sind, stehen hier Kilometer und Bestzeiten.')];
  const h = heute();
  const gesamt = st.summe(l);
  const w = st.wochen(l, h), m = st.monate(l, h);
  const kurz = (iso) => iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.';
  const monat = (iso) => ausIso(iso).toLocaleDateString('de-DE', { month: 'short' }).replace('.', '').slice(0, 3);
  const laengster = l.reduce((a, b) => (b.distanz > a.distanz ? b : a));
  const eng = masse.breite < 340;
  const jede = masse.breite < 230 ? 4 : 3;
  return [el('h1', null, 'Statistik'),
    el('p', { class: 'gross' }, einheit(km(gesamt.distanz, 0), 'km insgesamt')),
    el('div', { class: 'kacheln' }, kachel('Läufe', gesamt.anzahl.toLocaleString('de-DE')),
      kachel('Schnitt', einheit(km(gesamt.distanz / gesamt.anzahl), 'km')),
      el('a', { class: 'kachel', href: '#/lauf/' + laengster.id }, el('span', null, masse.breite ? 'Längster' : 'Längster Lauf'), el('b', null, einheit(km(laengster.distanz), 'km')))),
    saeulen({ ...masse, titel: 'Kilometer pro Woche', werte: w.map((x) => x.distanz / 1000), beschriftung: (i) => (i % jede === jede - 1 ? kurz(w[i].ab) : ''),
      ablesen: (i) => [km(w[i].distanz) + ' km', `Woche ab ${datum(w[i].ab)}, ${laeufeText(w[i].anzahl)}`],
      tabelle: (i) => ['ab ' + datum(w[i].ab), km(w[i].distanz) + ' km', laeufeText(w[i].anzahl)] }),
    saeulen({ ...masse, titel: 'Kilometer pro Monat', werte: m.map((x) => x.distanz / 1000), beschriftung: (i) => (eng && i % 2 === 0 ? '' : monat(m[i].ab)),
      ablesen: (i) => [km(m[i].distanz) + ' km', `${monatJahr(m[i].ab)}, ${laeufeText(m[i].anzahl)}`],
      tabelle: (i) => [monatJahr(m[i].ab), km(m[i].distanz) + ' km', laeufeText(m[i].anzahl)] }),
    el('h2', null, 'Bestzeiten'), rekordTabelle(eng),
    el('h2', null, 'Läufe nach Strecke'), el('div', { class: 'kacheln strecken' }, st.STRECKEN.map((s) => {
      const n = l.filter((x) => st.streckeVon(x) === s.meter).length;
      return el('a', { class: 'kachel', href: '#/strecke/' + s.meter, 'aria-label': `${s.name}: ${laeufeText(n)}` }, el('span', null, s.name), el('b', null, String(n), ' ›'));
    })),
    el('h2', null, 'Jahre'), el('table', { class: 'tabelle' },
      el('thead', null, el('tr', null, ['Jahr', 'km', 'Läufe', 'Zeit'].map((t) => el('th', { scope: 'col' }, t)))),
      el('tbody', null, st.jahre(l).map((j) => el('tr', null, el('th', { scope: 'row' }, j.jahr), el('td', null, km(j.distanz)), el('td', null, String(j.anzahl)), el('td', null, dauer(j.dauer))))))];
}

/* ---------- Schuhe ---------- */

function ansichtSchuhe() {
  const { schuhe, ohne } = st.schuhKm(stand.schuhe, stand.laeufe);
  const karte = ({ schuh: s, distanz, anzahl, zuletzt }) => {
    const anteil = s.grenzeKm ? distanz / 1000 / s.grenzeKm : 0;
    return el('li', { class: 'schuh' + (s.weg ? ' weg' : '') },
      el('div', { class: 'kopf' }, el('h2', null, s.name), el('a', { class: 'knopf leise klein', href: '#/schuh/' + s.id, 'aria-label': s.name + ' bearbeiten' }, 'Ändern')),
      el('p', { class: 'gross' }, einheit(km(distanz), 'km')),
      s.grenzeKm && !s.weg && [
        el('div', { class: 'balken-rahmen' + (anteil >= 1 ? ' voll' : '') }, el('div', { stil: { width: Math.min(100, anteil * 100) + '%' } })),
        el('p', { class: 'hinweis' }, anteil >= 1 ? `⚠ ${km(distanz - s.grenzeKm * 1000, 0)} km über ${s.grenzeKm} km`
          : `noch ${km(s.grenzeKm * 1000 - distanz, 0)} km bis ${s.grenzeKm} km`)],
      el('p', { class: 'hinweis' }, el('a', { href: '#/laeufe/' + s.id }, laeufeText(anzahl)), zuletzt && `, zuletzt ${datumKurz(zuletzt)}`,
        s.startKm > 0 && `, davor schon ${s.startKm.toLocaleString('de-DE')} km`, stand.einst.schuh === s.id && ' · Standardschuh', s.weg && ' · ausgemustert'));
  };
  return [el('div', { class: 'kopf' }, el('h1', null, 'Schuhe'), el('a', { class: 'knopf klein', href: '#/schuh/neu' }, 'Neuer Schuh')),
    schuhe.length ? el('ul', { class: 'liste' }, schuhe.map(karte))
      : el('p', { class: 'leer' }, 'Leg deine Laufschuhe an, dann zählt die App mit, wie weit du mit jedem Paar gelaufen bist.'),
    ohne.anzahl > 0 && el('p', { class: 'hinweis' }, el('a', { href: '#/laeufe/ohne' }, laeufeText(ohne.anzahl)), ` (${km(ohne.distanz)} km) ohne Schuh.`)];
}

function ansichtSchuhFormular(id) {
  const alt = stand.schuhe.find((s) => s.id === id);
  if (id !== 'neu' && !alt) return ansichtSchuhe();
  const f = {
    name: el('input', { type: 'text', required: true, maxlength: 60, value: alt?.name || '' }),
    start: el('input', { type: 'number', min: 0, max: 20000, step: 'any', inputmode: 'decimal', value: alt?.startKm ?? 0 }),
    grenze: el('input', { type: 'number', min: 0, max: 20000, inputmode: 'numeric', value: alt ? alt.grenzeKm || '' : 800 }),
    standard: el('input', { type: 'checkbox', checked: alt ? stand.einst.schuh === alt.id : !stand.schuhe.length }),
    weg: el('input', { type: 'checkbox', checked: alt?.weg })
  };
  const absenden = sicher(async () => {
    const name = f.name.value.trim().replace(/\s+/g, ' ');
    if (!name) throw new Error('Der Schuh braucht einen Namen.');
    if (stand.schuhe.some((s) => s.id !== alt?.id && s.name.toLowerCase() === name.toLowerCase())) throw new Error(`„${name}“ gibt es schon.`);
    const s = { id: alt?.id || db.neueId(), name, startKm: Number(f.start.value) || 0, grenzeKm: Number(f.grenze.value) || null, weg: f.weg.checked };
    await speichern((a) => {
      a.setze('schuhe', s);
      if (f.standard.checked && !s.weg) a.setze('einstellungen', { id: 'schuh', wert: s.id });
      else if (stand.einst.schuh === s.id) a.loesche('einstellungen', 'schuh');
    });
    meldung('Schuh gespeichert.');
    gehe('#/schuhe');
  });
  return [zurueck('#/schuhe', 'Schuhe'), el('h1', null, alt ? 'Schuh ändern' : 'Neuer Schuh'),
    el('form', { onsubmit: absenden }, feld('Name', f.name),
      feld('Kilometer vor dem ersten Lauf in der App', f.start, 'Nur Kilometer, die nicht als Lauf in der App stehen. Sonst zählen sie doppelt.'),
      feld('Grenze in km', f.grenze, 'Ab hier erinnert dich die App ans Wechseln. Leer lassen für keine Grenze.'),
      el('label', { class: 'haken' }, f.standard, 'Für neue Läufe vorschlagen'),
      el('label', { class: 'haken' }, f.weg, 'Ausgemustert'),
      el('button', { class: 'knopf breit' }, 'Speichern'),
      alt && el('button', { type: 'button', class: 'knopf leise breit', onclick: sicher(async () => {
        const seine = stand.laeufe.filter((l) => l.schuhId === alt.id);
        if (!await frage(`„${alt.name}“ löschen? ${seine.length ? `${laeufeText(seine.length)} bleiben erhalten, stehen dann aber ohne Schuh da.` : ''}`, 'Löschen')) return;
        await speichern((a) => {
          a.loesche('schuhe', alt.id);
          if (stand.einst.schuh === alt.id) a.loesche('einstellungen', 'schuh');
          for (const l of seine) a.setze('laeufe', { ...l, schuhId: null });
        });
        meldung('Schuh gelöscht.');
        gehe('#/schuhe');
      }) }, 'Schuh löschen'))];
}

/* ---------- Daten ---------- */

function pruefen(erg) {
  const nach = new Map(erg.laeufe.map((x) => [x.lauf, x]));
  entwurf = { ...erg, nach, ...st.abgleich(stand.laeufe, erg.laeufe.map((x) => x.lauf)) };
  gehe('#/pruefen');
}

function ansichtDaten() {
  const status = el('p', { class: 'hinweis', 'aria-live': 'polite' });
  // Kein "accept": Android kennt .fit nicht und würde die Dateien ausgrauen.
  const dateien = el('input', { type: 'file', multiple: true, id: 'dateien', class: 'versteckt', onchange: sicher(async (e) => {
    const auswahl = [...e.target.files];
    e.target.value = '';
    if (!auswahl.length) return;
    status.textContent = 'Dateien werden gelesen …';
    try { pruefen(await leseDateien(auswahl, (n) => { status.textContent = `${n} Dateien gelesen …`; })); } finally { status.textContent = ''; }
  }) });
  const text = el('textarea', { rows: 4, 'aria-label': 'Tabelle', placeholder: 'Datum;Distanz;Zeit;Schuh\n23.05.2024;10,5;52:30;Pegasus' });
  const wieder = el('input', { type: 'file', id: 'wieder', class: 'versteckt', onchange: sicher(async (e) => {
    const datei = e.target.files[0];
    e.target.value = '';
    if (!datei) return;
    const d = await db.leseSicherung(datei);
    if (stand.laeufe.length + stand.schuhe.length && !await frage(`Die Sicherung enthält ${laeufeText(d.laeufe.length)}. Sie ersetzt alles, was jetzt in der App steht (${laeufeText(stand.laeufe.length)}).`, 'Ersetzen')) return;
    await db.einspielen(d);
    await laden();
    meldung('Sicherung eingespielt.');
    gehe('#/laeufe');
  }) });
  return [el('h1', null, 'Daten'),
    el('section', null, el('h2', null, 'Läufe importieren'),
      el('p', null, 'Aus Garmin Connect (ZIP oder FIT) oder als Tabelle (CSV). Vor dem Speichern siehst du, was gefunden wurde.'),
      dateien, el('label', { class: 'knopf breit', for: 'dateien' }, 'Dateien auswählen'), status,
      el('details', null, el('summary', null, 'So kommst du an die Garmin-Datei'),
        el('ol', null, el('li', null, 'Öffne connect.garmin.com im Browser und melde dich an. In der Garmin-App selbst fehlt der Export.'),
          el('li', null, 'Öffne den Lauf, tippe auf das Zahnrad und dann auf „Datei exportieren“ (früher „Original exportieren“).'),
          el('li', null, 'Wähle die heruntergeladene ZIP-Datei hier aus. Auspacken musst du sie nicht.'))),
      el('details', null, el('summary', null, 'Tabelle einfügen'), text,
        el('button', { class: 'knopf leise breit', onclick: sicher(() => pruefen({ andere: 0, ...ausTabelle(text.value) })) }, 'Tabelle prüfen'))),
    el('section', null, el('h2', null, 'Sicherung'),
      el('p', null, 'Deine Läufe liegen nur auf diesem Handy. Löschst du die App oder die Browserdaten, sind sie weg. Speichere deshalb ab und zu eine Sicherung.'),
      el('p', { class: 'hinweis' }, stand.einst.gesichert ? `Letzte Sicherung: ${datum(stand.einst.gesichert)}` : 'Noch keine Sicherung gespeichert.'),
      el('button', { class: 'knopf breit', onclick: sicher(async () => {
        const url = URL.createObjectURL(await db.sicherung());
        el('a', { href: url, download: `laufbuch-sicherung-${heute()}.json.gz` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        await speichern((a) => a.setze('einstellungen', { id: 'gesichert', wert: heute() }));
        zeichne(false);
      }) }, 'Sicherung herunterladen'),
      wieder, el('label', { class: 'knopf leise breit', for: 'wieder' }, 'Sicherung einspielen')),
    el('p', { class: 'hinweis' }, 'In der Sicherung stehen auch deine Strecken. Gib sie nicht weiter.')];
}

function ansichtPruefen() {
  const v = entwurf;
  if (!v) return ansichtDaten();
  const neu = v.neu;
  const verdacht = neu.filter(st.unplausibel);
  const ohneSchuh = neu.filter((l) => !v.nach.get(l).schuhName);
  // Bei vielen Läufen auf einmal wäre der aktuelle Schuh als Vorgabe meist falsch.
  const wahl = schuhWahl(ohneSchuh.length <= 5 ? stand.einst.schuh : null);
  const namen = [...new Set(neu.map((l) => v.nach.get(l).schuhName).filter(Boolean))];
  const uebernehmen = sicher(async () => {
    const nachName = new Map(stand.schuhe.map((s) => [s.name.toLowerCase(), s.id]));
    const schluessel = (n) => n.trim().replace(/\s+/g, ' ');
    await speichern((a) => {
      const ablegen = (l, spur) => { a.setze('laeufe', l); if (spur) a.setze('spuren', spur); };
      for (const l of neu) {
        const { spur, schuhName: roh } = v.nach.get(l);
        let schuhId = wahl.value || null;
        if (roh) {
          const n = schluessel(roh);
          if (!nachName.has(n.toLowerCase())) {
            const s = { id: db.neueId(), name: n, startKm: 0, grenzeKm: 800, weg: false };
            a.setze('schuhe', s);
            nachName.set(n.toLowerCase(), s.id);
          }
          schuhId = nachName.get(n.toLowerCase());
        }
        ablegen({ ...l, schuhId }, spur);
      }
      for (const e of v.ergaenzt) {
        a.loesche('laeufe', e.alt.id);
        ablegen(e.neu, [...v.nach.values()].find((x) => x.lauf.id === e.neu.id).spur);
      }
    });
    navigator.storage?.persist?.();
    entwurf = null;
    meldung(`${laeufeText(neu.length + v.ergaenzt.length)} gespeichert.`);
    gehe('#/laeufe');
  });
  const punkte = [
    v.ergaenzt.length && `${laeufeText(v.ergaenzt.length)} gab es schon von Hand notiert. Garmin-Aufzeichnung und genaue Werte kommen dazu, Schuh und Notiz bleiben.`,
    v.doppelt && `${laeufeText(v.doppelt)} schon vorhanden, übersprungen.`,
    v.andere && `${v.andere.toLocaleString('de-DE')} andere ${v.andere === 1 ? 'Aktivität' : 'Aktivitäten'} übersprungen, das Laufbuch nimmt nur Läufe.`
  ].filter(Boolean);
  return [zurueck('#/daten', 'Daten'), el('h1', null, 'Import prüfen'),
    el('p', { class: 'gross' }, einheit(neu.length.toLocaleString('de-DE'), `neue ${neu.length === 1 ? 'Lauf' : 'Läufe'}, ${km(st.summe(neu).distanz)} km`.replace('neue Lauf', 'neuer Lauf'))),
    punkte.map((p) => el('p', { class: 'hinweis' }, p)),
    namen.length > 0 && el('p', { class: 'hinweis' }, 'Schuhe: ' + namen.join(', ')),
    v.fehler.length > 0 && el('div', { class: 'achtung' }, el('b', null, 'Nicht eingelesen'), el('ul', null, v.fehler.slice(0, 50).map((f) => el('li', null, f))),
      v.fehler.length > 50 && el('p', null, `und ${v.fehler.length - 50} weitere`)),
    verdacht.length > 0 && el('div', { class: 'achtung' }, el('b', null, 'Bitte noch einmal ansehen'),
      el('ul', null, verdacht.slice(0, 50).map((l) => el('li', null, `${datum(l.datum)}, ${km(l.distanz, 2)} km in ${dauer(l.dauer)}: ${st.unplausibel(l)}`)))),
    ohneSchuh.length > 0 && feld(ohneSchuh.length === neu.length ? 'Schuh für diese Läufe' : `Schuh für die ${ohneSchuh.length} Läufe ohne Angabe`, wahl),
    neu.length + v.ergaenzt.length > 0 && el('button', { class: 'knopf breit', onclick: uebernehmen }, 'Übernehmen'),
    el('a', { class: 'knopf leise breit', href: '#/daten', onclick: () => { entwurf = null; } }, 'Verwerfen'),
    neu.length > 0 && el('table', { class: 'tabelle' },
      el('thead', null, el('tr', null, ['Datum', 'km', 'Zeit', 'Pace', 'Schuh'].map((t) => el('th', { scope: 'col' }, t)))),
      el('tbody', null, [...neu].sort(st.nachZeit).slice(0, 300).map((l) => el('tr', null, el('td', null, datum(l.datum)), el('td', null, km(l.distanz, 2)),
        el('td', null, dauer(l.dauer)), el('td', null, pace(tempo(l))), el('td', null, v.nach.get(l).schuhName || '–'))))),
    neu.length > 300 && el('p', { class: 'hinweis' }, `und ${neu.length - 300} weitere`)];
}

/* ---------- Übersicht im Querformat ---------- */

const gescrollt = [0, 0, 0]; // damit man nach einem Lauf an derselben Stelle weiterliest

function ansichtUebersicht() {
  // Diagramme in echter Spaltenbreite zeichnen, sonst schrumpft ihre Schrift mit.
  const breite = Math.max(200, Math.round((innerWidth - 72) / 3 - 26));
  const masse = { breite, hoehe: innerHeight < 500 ? 118 : 170 };
  return [ansichtLaeufe(), ansichtStatistik(null, masse), ansichtSchuhe()].map((teile, i) =>
    el('div', { class: 'spalte', onscroll: (e) => { gescrollt[i] = e.target.scrollTop; } }, teile));
}

/* ---------- Navigation ---------- */

const ANSICHTEN = {
  laeufe: [ansichtLaeufe, 'laeufe'], lauf: [ansichtLauf, 'laeufe'], neu: [() => ansichtFormular(), 'laeufe'], bearbeiten: [ansichtFormular, 'laeufe'],
  statistik: [ansichtStatistik, 'statistik'], strecke: [ansichtStrecke, 'statistik'], schuhe: [ansichtSchuhe, 'schuhe'], schuh: [ansichtSchuhFormular, 'schuhe'],
  daten: [ansichtDaten, 'daten'], pruefen: [ansichtPruefen, 'daten']
};

let lauf = 0;
async function zeichne(nachOben = true) {
  const dieser = ++lauf;
  const [, name = '', wert] = location.hash.split('/');
  const [ansicht, reiter] = ANSICHTEN[name] || ANSICHTEN.laeufe;
  const alles = quer.matches && !wert && [ansichtLaeufe, ansichtStatistik, ansichtSchuhe].includes(ansicht);
  const teile = alles ? ansichtUebersicht() : await ansicht(wert && decodeURIComponent(wert));
  if (dieser !== lauf) return; // inzwischen wurde weitergeblättert
  const vorher = [...gescrollt];
  inhalt.classList.toggle('uebersicht', alles);
  inhalt.replaceChildren(...[teile].flat(Infinity).filter(Boolean));
  if (alles) teile.forEach((s, i) => { s.scrollTop = vorher[i]; });
  for (const a of document.querySelectorAll('#menue a')) {
    if (a.dataset.fuer.split(' ').includes(reiter)) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (nachOben) window.scrollTo(0, 0);
}

// Beim Drehen nur die Übersichten neu zeichnen, damit angefangene Eingaben erhalten bleiben.
quer.addEventListener('change', sicher(async () => {
  const name = location.hash.split('/')[1] || 'laeufe';
  if (['laeufe', 'statistik', 'schuhe'].includes(name)) await zeichne();
}));
window.addEventListener('hashchange', sicher(() => zeichne()));
try {
  await laden();
  await zeichne();
} catch (e) {
  console.error(e);
  inhalt.replaceChildren(el('p', { class: 'leer' }, 'Der Speicher des Browsers ist nicht erreichbar. Im privaten Modus funktioniert die App nicht.'));
}
navigator.serviceWorker?.register('sw.js').catch((e) => console.warn('Offline-Modus nicht verfügbar:', e));
