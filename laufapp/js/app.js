import { el, svg, meldung, frage } from './ui.js';
import * as db from './db.js';
import { km, dauer, pace, tempo, datum, datumKurz, datumLang, monatJahr, alsIso, ausIso, leseKm, leseDauer, tageStundenMinuten } from './format.js';
import * as st from './stats.js';
import { saeulen, huegel, punktejahr, linie, wolke } from './charts.js';
import { strecke } from './karte.js';
import { leseDateien, ausTabelle, heute } from './import.js';
import { lesePlan, einordnen, alleTage, planKm, zeitraum, aktueller, wocheMit, istFrei, teileVon, quelle, gueltigerTausch, mitTausch, tausche, legeZusammen, trenne, mitEigener, ohneEigene, zurueckgelegt, neueHarteFolgen, laeufeMitnehmen, laeufeZusammenlegen, laeufeTrennen } from './plan.js';
import { oeffne } from './planpost.js';

const inhalt = document.getElementById('inhalt');
const stand = { laeufe: [], gesamt: [], schuhe: [], einst: {}, reihe: [] };
let entwurf = null;   // eingelesene, noch nicht übernommene Läufe
const quer = matchMedia('(orientation: landscape) and (min-width: 640px)'); // wie in app.css

async function laden() {
  const [laeufe, schuhe, einst] = await Promise.all(['laeufe', 'schuhe', 'einstellungen'].map(db.alle));
  stand.laeufe = laeufe.sort(st.nachZeit);
  stand.gesamt = st.gesamtlaeufe(stand.laeufe);
  stand.schuhe = schuhe.sort((a, b) => a.weg - b.weg || a.name.localeCompare(b.name, 'de'));
  stand.reihe = st.schuhReihe(schuhe, laeufe);
  stand.einst = Object.fromEntries(einst.map((e) => [e.id, e.wert]));
  formWahl.lauf = formWahl.art = null;
  zeigeDesign(stand.einst.design || 'morgen'); // aus design.js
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
    meldung(f?.name === 'QuotaExceededError' ? 'Der Speicher auf dem Gerät ist voll. Es wurde nichts gespeichert.' : f.message || 'Das hat nicht geklappt.');
  }
};

function schuhWahl(gewaehlt, attr = {}) {
  return el('select', attr, el('option', { value: '' }, 'Kein Schuh'),
    stand.schuhe.filter((s) => !s.weg || s.id === gewaehlt).map((s) => el('option', { value: s.id, selected: s.id === gewaehlt }, s.name)));
}

const feld = (name, eingabe, hinweis) => el('label', { class: 'feld' }, el('span', null, name), eingabe, hinweis && el('small', null, hinweis));
const zeitText = (sek) => tageStundenMinuten(sek).map((x) => x.join(' ')).join(' ');
const laufzeit = (sek) => el('div', { class: 'kachel laufzeit' }, el('span', null, 'Laufzeit'),
  el('b', null, tageStundenMinuten(sek).map(([zahl, was], i) => [i ? ' ' : '', einheit(String(zahl), was)])));
const kachel = (titel, wert) => el('div', { class: 'kachel' }, el('span', null, titel), el('b', null, wert));
const zurueck = (ziel, text) => el('a', { class: 'zurueck', href: ziel }, '‹ ' + (quer.matches && ['#/laeufe', '#/statistik', '#/schuhe', '#/plan', '#/form'].includes(ziel) ? 'Übersicht' : text));

const FARBEN = ['#0b7a5b', '#6a4be0', '#f0702a', '#1c7ed6', '#c2307a', '#a67c00', '#37474f', '#d6336c'];
const WAHLFARBEN = { '#0b7a5b': 'Grün', '#6aa31a': 'Hellgrün', '#0fa3b1': 'Türkis', '#1c7ed6': 'Blau', '#6a4be0': 'Violett', '#c2307a': 'Pink',
  '#d92d20': 'Rot', '#f0702a': 'Orange', '#e0a800': 'Gelb', '#a67c00': 'Ocker', '#8d5524': 'Braun', '#37474f': 'Dunkelgrau' };
// Ohne eigene Wahl bekommt jeder Schuh eine Farbe nach der Reihenfolge des ersten Laufs.
const schuhTon = (id) => { const i = stand.reihe.indexOf(id), eigene = stand.schuhe.find((s) => s.id === id)?.farbe; return eigene || (i < 0 ? '#8a9a9a' : FARBEN[i % FARBEN.length]); };
const imDesign = (ton) => `var(--schuh-${ton.slice(1)}, ${ton})`; // dunkle Designs zeigen hellere Töne, siehe designs.css
const schuhFarbe = (id) => imDesign(schuhTon(id));
const punkt = (id) => el('i', { class: 'farbe', stil: { background: schuhFarbe(id) } });
const schuheVon = (l) => [...new Set((l.teile || [l]).map((t) => (schuhName(t.schuhId) ? t.schuhId : null)))];
/* Farbpunkt eines Laufs, nach Schuhen geteilt */
const punkte = (l) => {
  const f = schuheVon(l).map(schuhFarbe), teil = 100 / f.length;
  return el('i', { class: 'farbe', stil: { background: f.length > 1 ? `linear-gradient(90deg, ${f.map((x, i) => `${x} ${i * teil}% ${(i + 1) * teil}%`)})` : f[0] } });
};
const zeitEinheit = (sek) => (sek ? (sek >= 3599.5 ? 'h' : 'min') : ''); // passend zu 1:05:30 oder 52:30
const notizVon = (l) => [...new Set((l.teile || [l]).map((t) => t.notiz).filter(Boolean))].join(' · ');
const pulsVon = (l) => (l.puls ? String(Math.round(l.puls)) : '');
const werte = (l) => el('span', { class: 'werte' }, l.dauer ? `${dauer(l.dauer)} ${zeitEinheit(l.dauer)}  ·  ${pace(tempo(l))} /km` : 'Zeit nicht notiert', el('span', null, l.puls && `${pulsVon(l)} bpm  ·  `, punkte(l), schuhText(l)));
const laufZiel = (l) => (l.teile?.length > 1 ? '#/gesamt/' + l.datum : '#/lauf/' + l.id);
const schuhText = (l) => schuheVon(l).map((id) => schuhName(id) || 'Kein Schuh').join(' + ');
// Ausgemustert, aber nie etwas eingetragen: ein Schuh aus der Zeit vor der App, dessen Kilometer niemand kennt
const unbekannt = (e) => e.schuh.weg && !e.anzahl && !e.distanz;
const tagMonat = (iso) => iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.';
const wochentag = (iso) => ausIso(iso).toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '');
const monatKurz = (iso) => ausIso(iso).toLocaleDateString('de-DE', { month: 'short' }).replace('.', '').slice(0, 3) + (iso.slice(5, 7) === '01' ? ' ' + iso.slice(2, 4) : '');

/* ---------- Sicherung ---------- */

const sichern = sicher(async () => {
  const url = URL.createObjectURL(await db.sicherung());
  el('a', { href: url, download: `laufbuch-sicherung-${heute()}.json.gz` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  await speichern((a) => a.setze('einstellungen', { id: 'gesichert', wert: heute() }));
  meldung('Sicherung heruntergeladen.');
  zeichne(false);
});

/* Erinnert, wenn die letzte Sicherung über vier Wochen her ist. */
function sicherungsHinweis() {
  const tage = stand.einst.gesichert ? Math.round((ausIso(heute()) - ausIso(stand.einst.gesichert)) / 864e5) : null;
  if (!stand.laeufe.length || (tage !== null && tage <= 28)) return null;
  return el('p', { class: 'erinnerung' }, el('span', null, tage === null ? 'Noch keine Sicherung' : `Letzte Sicherung vor ${tage} Tagen`), el('button', { onclick: sichern }, 'Jetzt sichern'));
}

/* ---------- Läufe ---------- */

function laufZeile(l) {
  return el('li', null, el('a', { class: 'lauf', href: laufZiel(l) },
    el('span', { class: 'tag' }, el('b', null, String(ausIso(l.datum).getDate())), ausIso(l.datum).toLocaleDateString('de-DE', { weekday: 'short' })),
    el('span', { class: 'weite' }, einheit(km(l.distanz, 2), 'km')),
    werte(l),
    notizVon(l) && el('span', { class: 'kurznotiz' }, notizVon(l))));
}

/* Zeile mit vollem Datum, für Listen ohne Monatsüberschriften */
const datumZeile = (l, notiz) => el('li', null, el('a', { class: 'lauf strecke', href: laufZiel(l) },
  el('span', { class: 'tag' }, el('b', null, tagMonat(l.datum)), l.datum.slice(0, 4)),
  el('span', { class: 'weite' }, einheit(km(l.distanz, 2), 'km')),
  werte(l), notiz && el('span', { class: 'kurznotiz' }, notiz)));

const lupe = () => el('a', { class: 'lupe', href: '#/suche', 'aria-label': 'In den Notizen suchen' }, svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M4 10.5a6.500 6.500 0 1 0 13 0a6.500 6.500 0 1 0-13 0M15.500 15.500L21 21' })));

/* Suche in den Notizen, das Ergebnis ändert sich beim Tippen. */
function ansichtSuche(begriff = '') {
  const ergebnis = el('div', { 'aria-live': 'polite' });
  const markiert = (notiz, stellen) => { // Fundstellen im Text hervorheben
    let ab = 0;
    return [...stellen.map(([von, bis]) => { const teile = [notiz.slice(ab, von), el('mark', null, notiz.slice(von, bis))]; ab = bis; return teile; }), notiz.slice(ab)];
  };
  const suchen = () => {
    const suche = eingabe.value.trim(), mit = stand.gesamt.filter(notizVon);
    const treffer = suche ? mit.map((l) => [l, st.fundstellen(notizVon(l), suche)]).filter(([, stellen]) => stellen) : [];
    herkunft = ['#/suche' + (suche && '/' + encodeURIComponent(suche)), 'Suche'];
    history.replaceState(null, '', herkunft[0]); // damit „Zurück“ aus einem Lauf wieder hier landet
    ergebnis.replaceChildren(...(treffer.length ? [el('p', { class: 'hinweis' }, `${laeufeText(treffer.length)}, zusammen ${km(st.summe(treffer.map(([l]) => l)).distanz)} km`),
      el('ul', { class: 'liste' }, treffer.map(([l, stellen]) => datumZeile(l, markiert(notizVon(l), stellen))))]
      : [el('p', { class: 'hinweis' }, suche ? `In keiner Notiz steht „${suche}“.` : `Durchsucht werden die Notizen von ${mit.length} ${mit.length === 1 ? 'Lauf' : 'Läufen'}.`)]));
  };
  const eingabe = el('input', { type: 'search', enterkeyhint: 'search', placeholder: 'z. B. Nacht oder 3 × 8 min', 'aria-label': 'In den Notizen suchen', value: begriff, oninput: suchen });
  suchen();
  if (!begriff) requestAnimationFrame(() => eingabe.focus());
  return [zurueck('#/laeufe', 'Läufe'), el('h1', null, 'Notizen durchsuchen'),
    el('form', { class: 'suche', role: 'search', onsubmit: (e) => { e.preventDefault(); eingabe.blur(); } }, eingabe), ergebnis]; // Enter schließt nur die Tastatur
}

function ansichtLaeufe(filter) {
  let liste = filter ? stand.laeufe : stand.gesamt, kopf;
  if (filter) {
    const id = filter === 'ohne' ? null : filter;
    liste = liste.filter((l) => (schuhName(l.schuhId) ? l.schuhId : null) === id);
    const e = st.schuhKm(stand.schuhe, stand.laeufe).schuhe.find((x) => x.schuh.id === id);
    const rest = e?.schuh.grenzeKm && !e.schuh.weg ? e.schuh.grenzeKm - e.distanz / 1000 : null;
    kopf = [zurueck(schuhListe, 'Schuhe'),
      el('div', { class: 'kopf' }, el('h1', null, id ? e?.schuh.name || 'Schuh' : 'Läufe ohne Schuh'), e && el('a', { class: 'knopf klein', href: '#/schuh/' + id }, 'Bearbeiten')),
      e && el('div', { class: 'kacheln' }, kachel('Gelaufen', unbekannt(e) ? 'Unbekannt' : einheit(km(e.distanz), 'km')), kachel('Läufe', unbekannt(e) ? 'Unbekannt' : String(e.anzahl)),
        rest !== null && kachel(rest > 0 ? `Noch bis ${e.schuh.grenzeKm} km` : `Über ${e.schuh.grenzeKm} km`, einheit(km(Math.abs(rest) * 1000, 0), 'km')),
        e.schuh.weg && kachel('Status', 'Ausgemustert'))];
  } else {
    const h = heute();
    const seit = (ab) => km(st.summe(liste.filter((l) => l.datum >= ab)).distanz);
    kopf = [
      el('div', { class: 'kopf' }, el('h1', null, 'Läufe'), lupe(), el('a', { class: 'knopf klein', href: '#/neu' }, 'Eintragen')),
      sicherungsHinweis(),
      liste.length > 0 && el('div', { class: 'kacheln' },
        kachel('Diese Woche', einheit(seit(st.montag(h)), 'km')),
        kachel('Dieser Monat', einheit(seit(h.slice(0, 7) + '-01'), 'km')),
        kachel('Dieses Jahr', einheit(seit(h.slice(0, 4) + '-01-01'), 'km')))
    ];
  }
  if (!liste.length) {
    return [kopf, filter ? el('p', { class: 'leer' }, 'Hier ist noch kein Lauf zugeordnet.')
      : el('div', { class: 'leer' }, el('p', null, 'Noch keine Läufe. Hol sie aus einer Garmin-Datei oder deiner Tabelle, oder trag einen Lauf von Hand ein.'),
        el('a', { class: 'knopf', href: '#/daten' }, 'Läufe importieren'))];
  }
  const teile = [];
  let monat = '', ul = null;
  for (const l of liste) {
    if (l.datum.slice(0, 7) !== monat) {
      monat = l.datum.slice(0, 7);
      const summe = st.summe(liste.filter((x) => x.datum.startsWith(monat)));
      ul = el('ul', { class: 'liste' });
      teile.push(el('h2', { class: 'monat' }, monatJahr(l.datum), el('span', null, km(summe.distanz) + ' km')), ul);
    }
    ul.append(laufZeile(l));
  }
  return [kopf, teile];
}

let schuhListe = '#/schuhe'; // von dort wurde ein Schuh geöffnet: Übersicht oder alle Schuhe
let herkunft = ['#/laeufe', 'Läufe']; // Liste, aus der ein Lauf geöffnet wurde

/* Weitere Läufe des Tages, auf Wunsch als ein Gesamtlauf gezählt */
function amSelbenTag(l) {
  const tag = stand.laeufe.filter((x) => x.datum === l.datum);
  if (tag.length < 2) return null;
  const an = !!l.zusammen && tag.filter((x) => x.zusammen).length > 1;
  const g = st.gesamtlaeufe(tag.map((x) => ({ ...x, zusammen: true })))[0];
  const zeit = g.dauer ? ` in ${dauer(g.dauer)}` : '';
  return el('div', { class: 'tagesblock' },
    el('p', null, el('b', null, an ? ['Teil eines Gesamtlaufs: ', el('a', { href: '#/gesamt/' + l.datum }, `${km(g.distanz, 2)} km${zeit}`)] : 'Am selben Tag gelaufen')),
    tag.filter((x) => x !== l).map((x) => el('p', null, el('a', { href: '#/lauf/' + x.id }, punkt(x.schuhId), ` ${km(x.distanz, 2)} km mit ${schuhName(x.schuhId) || 'keinem Schuh'}`))),
    zaehlKnopf(tag, !an, an ? 'Wieder einzeln zählen' : `Als einen Lauf zählen (${km(g.distanz, 2)} km)`),
    el('p', { class: 'hinweis' }, 'Bei den Schuhen zählt jeder Teil für sich.'));
}

const zaehlKnopf = (laeufe, zusammen, text) => el('button', { class: 'knopf leise breit', onclick: sicher(async () => {
  await speichern((a) => { for (const x of laeufe) a.setze('laeufe', { ...x, zusammen }); });
  meldung(zusammen ? 'Zählt jetzt als ein Lauf.' : 'Die Läufe zählen wieder einzeln.');
  if (location.hash.startsWith('#/gesamt/')) gehe(herkunft[0]); else zeichne(false);
}) }, text);

function ansichtGesamt(tag) {
  const g = stand.gesamt.find((x) => x.datum === tag && x.teile?.length > 1);
  if (!g) return [zurueck('#/laeufe', 'Läufe'), el('p', { class: 'leer' }, 'Diesen Gesamtlauf gibt es nicht mehr.')];
  return [zurueck(...herkunft), el('h1', { class: 'datum' }, datumLang(tag)),
    el('p', { class: 'gross' }, einheit(km(g.distanz, 2), 'km')),
    el('div', { class: 'kacheln' }, kachel('Zeit', dauer(g.dauer)), kachel('Pace', einheit(pace(tempo(g)), '/km')), g.puls && kachel('Puls', einheit(pulsVon(g), 'Schnitt')), kachel('Teile', String(g.teile.length))),
    el('h2', null, 'Teile dieses Laufs'), el('ul', { class: 'liste' }, g.teile.map(laufZeile)),
    zaehlKnopf(g.teile, false, 'Wieder einzeln zählen'),
    el('p', { class: 'hinweis' }, 'Bei den Schuhen zählt jeder Teil für sich.')];
}

async function ansichtLauf(id) {
  const l = stand.laeufe.find((x) => x.id === id);
  if (!l) return [zurueck('#/laeufe', 'Läufe'), el('p', { class: 'leer' }, 'Diesen Lauf gibt es nicht mehr.')];
  const daten = l.hatSpur ? await db.hole('spuren', id) : null;
  const teile = [zurueck(...herkunft),
    el('h1', { class: 'datum' }, datumLang(l.datum), l.zeit && el('span', null, l.zeit + ' Uhr')),
    el('p', { class: 'gross' }, einheit(km(l.distanz, 2), 'km')),
    el('div', { class: 'kacheln' }, kachel('Zeit', dauer(l.dauer)), kachel('Pace', einheit(pace(tempo(l)), '/km')),
      l.puls && kachel('Puls', einheit(pulsVon(l), l.pulsMax ? `max. ${l.pulsMax}` : 'Schnitt')),
      !l.puls && l.pulsMax && kachel('Puls', einheit(String(l.pulsMax), 'max.')),
      l.best?.[5000] && !l.hatSpur && kachel('Davon 5 km', dauer(l.best[5000])),
      (l.anstieg ?? null) !== null && kachel('Höhenmeter', einheit(String(l.anstieg), 'm')),
      l.anstrengung && kachel('Anstrengung', einheit(String(l.anstrengung), 'von 10')))];

  teile.push(feld('Schuh', schuhWahl(l.schuhId, {
    onchange: sicher(async (e) => {
      await speichern((a) => a.setze('laeufe', { ...l, schuhId: e.target.value || null }));
      meldung('Schuh gespeichert.');
      zeichne(false);
    })
  }), !stand.schuhe.length && 'Schuhe legst du unter „Schuhe“ an.'));
  teile.push(amSelbenTag(l));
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
    // Nur bei Läufen, zu denen eine 5-km-Zeit notiert wurde; Garmin-Läufe messen sie selbst.
    fuenf: alt?.best?.[5000] && !alt.hatSpur ? el('input', { type: 'text', placeholder: '25:00', value: dauer(alt.best[5000]) }) : null,
    puls: el('input', { type: 'number', min: 30, max: 250, value: pulsVon(alt || {}) }),
    schuh: schuhWahl(alt ? alt.schuhId : stand.einst.schuh),
    notiz: el('textarea', { rows: 2, wert: alt?.notiz || '' }),
    anstieg: el('input', { type: 'text', inputmode: 'numeric', value: String(alt?.anstieg ?? '') }),
    pulsMax: el('input', { type: 'text', inputmode: 'numeric', value: String(alt?.pulsMax || '') })
  };
  let anstrengung = alt?.anstrengung || null;
  const stufen = Array.from({ length: 10 }, (_, i) => el('button', { type: 'button', 'aria-pressed': String(anstrengung === i + 1), onclick: () => {
    anstrengung = anstrengung === i + 1 ? null : i + 1; // noch einmal tippen nimmt die Angabe zurück
    stufen.forEach((b, j) => b.setAttribute('aria-pressed', String(anstrengung === j + 1)));
  } }, String(i + 1)));
  const mehr = el('details', { class: 'mehr', open: !!alt && ((alt.anstieg ?? null) !== null || !!alt.pulsMax || !!alt.anstrengung) }, el('summary', null, 'Weitere Angaben (freiwillig)'),
    el('div', { class: 'paar' }, feld('Höhenmeter', f.anstieg), feld('Maximaler Puls', f.pulsMax)),
    el('fieldset', { class: 'feld' }, el('legend', null, 'Anstrengung'), el('div', { class: 'auswahl stufen' }, stufen), el('small', null, '1 = sehr leicht, 10 = alles gegeben')));
  const zusatz = (eingabe, von, bis, was) => {
    const text = eingabe.value.trim().replace(/\.(?=\d{3}$)/, '').replace(',', '.'), wert = text ? Math.round(Number(text)) : null;
    if (wert === null || (wert >= von && wert <= bis)) return wert;
    mehr.open = true;
    eingabe.focus();
    throw new Error(`${was} bitte als Zahl zwischen ${von} und ${bis.toLocaleString('de-DE')} angeben.`);
  };
  const absenden = sicher(async () => {
    const distanz = leseKm(f.distanz.value);
    const zeit = f.dauer.value.trim() ? leseDauer(f.dauer.value) : null;
    if (!distanz) { f.distanz.focus(); throw new Error('Die Distanz bitte in Kilometern angeben, z. B. 10,5.'); }
    if (f.dauer.value.trim() && !zeit) { f.dauer.focus(); throw new Error('Die Zeit bitte als 52:30, 52,30 oder 1:05:30 angeben.'); }
    const fuenf = f.fuenf?.value.trim() ? leseDauer(f.fuenf.value) : null;
    if (f.fuenf?.value.trim() && !fuenf) { f.fuenf.focus(); throw new Error('Die 5-km-Zeit bitte als 25:00 oder 25,00 angeben.'); }
    const l = {
      ...(alt || { id: db.neueId(), quelle: 'hand', zeit: null, hatSpur: false, best: null }),
      datum: f.datum.value, distanz, dauer: zeit, puls: Number(f.puls.value) || null,
      schuhId: f.schuh.value || null, notiz: f.notiz.value.trim(),
      anstieg: zusatz(f.anstieg, 0, 15000, 'Die Höhenmeter'), pulsMax: zusatz(f.pulsMax, 30, 250, 'Den maximalen Puls'), anstrengung
    };
    const verdacht = (!alt || alt.distanz !== distanz || alt.dauer !== zeit) && st.unplausibel(l);
    if (verdacht && !await frage(`${km(distanz, 2)} km${zeit ? ` in ${dauer(zeit)} ${zeitEinheit(zeit)}` : ''}: ${verdacht}. Stimmt das?`, 'Trotzdem speichern', 'Ändern')) {
      (/^Distanz/.test(verdacht) ? f.distanz : f.dauer).select();
      return;
    }
    if (alt && alt.datum !== l.datum) l.zusammen = false; // gehört nicht mehr zu den Läufen des alten Tages
    if (f.fuenf) l.best = fuenf ? { ...alt.best, 5000: fuenf } : null;
    await speichern((a) => a.setze('laeufe', l));
    meldung('Lauf gespeichert.');
    gehe('#/lauf/' + l.id);
  });
  return [zurueck(alt ? '#/lauf/' + alt.id : '#/laeufe', 'Zurück'), el('h1', null, alt ? 'Lauf bearbeiten' : 'Lauf eintragen'),
    el('form', { class: 'lauf-formular', onsubmit: absenden },
      feld('Datum', f.datum), feld('Distanz in km', f.distanz), feld(['Zeit', el('small', { class: 'neben' }, '52:30 oder 52,30, ab einer Stunde 1:05:30')], f.dauer),
      f.fuenf && feld('Davon 5 km', f.fuenf),
      feld('Durchschnittspuls', f.puls), feld('Schuh', f.schuh), feld('Notiz', f.notiz), mehr,
      el('button', { class: 'knopf breit' }, 'Speichern'))];
}

/* ---------- Statistik ---------- */

let sortierung = 'neu';

function ansichtStrecke(wert) {
  const s = st.STRECKEN.find((x) => String(x.meter) === wert) || st.STRECKEN[0];
  const laeufe = stand.gesamt.filter((l) => st.streckeVon(l) === s.meter);
  // Läufe ohne notierte Zeit stehen beim Sortieren nach Tempo am Ende.
  const liste = sortierung === 'neu' ? laeufe : [...laeufe].sort((a, b) => (tempo(a) || Infinity) - (tempo(b) || Infinity) || 0);
  const naechste = st.STRECKEN[st.STRECKEN.indexOf(s) + 1];
  const grenze = (x) => km(x.meter, x.meter % 1000 ? 1 : 0);
  const knopf = (name, text) => el('button', { 'aria-pressed': String(sortierung === name), onclick: () => { sortierung = name; zeichne(false); } }, text);
  return [zurueck('#/statistik', 'Statistik'), el('h1', null, 'Läufe nach Strecke'),
    el('nav', { class: 'auswahl', 'aria-label': 'Strecke' }, st.STRECKEN.map((x) => el('a', { href: '#/strecke/' + x.meter, 'aria-current': x === s && 'true' }, x.name))),
    el('p', { class: 'hinweis' }, !s.meter ? 'Alle Läufe unter 5 km' : `Alle Läufe ab ${grenze(s)}${naechste ? ' und unter ' + grenze(naechste) : ''} km`),
    !laeufe.length ? el('p', { class: 'leer' }, 'Hier gibt es noch keinen Lauf.') : [
      el('div', { class: 'kacheln' }, kachel('Läufe', String(laeufe.length)),
        kachel('Zusammen', einheit(km(st.summe(laeufe).distanz), 'km')), laufzeit(st.summe(laeufe).dauer)),
      el('div', { class: 'auswahl', role: 'group', 'aria-label': 'Sortierung' }, knopf('neu', 'Neueste zuerst'), knopf('schnell', 'Schnellstes Tempo')),
      el('ul', { class: 'liste' }, liste.map((l) => datumZeile(l)))]];
}

/* Überschrift mit Diagramm; beim Antippen steht der genaue Wert daneben. baue bekommt die waehle-Funktion. */
function diagramm(titel, liste, wann, baue) {
  const genau = el('span', { class: 'genau', 'aria-live': 'polite' });
  const waehle = (i) => { genau.textContent = `${wann(liste[i].ab)}: ${km(liste[i].distanz)} km`; };
  return [el('div', { class: 'dkopf' }, el('h2', null, titel), genau), baue({ titel, waehle })];
}

const wochenDiagramm = (hoehe) => {
  const w = st.wochen(stand.laeufe, heute());
  // Jede zweite Woche beschriften, von der aktuellen aus gezählt
  return diagramm('Kilometer pro Woche', w, (ab) => tagMonat(ab) + ab.slice(2, 4), (o) => saeulen({ ...o, hoehe,
    werte: w.map((x, i) => ({ wert: x.distanz / 1000, name: (w.length - 1 - i) % 2 ? '' : tagMonat(x.ab) })) }));
};

let jahrZurueck = 0; // so viele Monate ist „Dein Jahr“ hochgescrollt

function jahrDiagramm(breite, hoehe) {
  const h = heute(), m = st.monate(stand.laeufe, h);
  const gescrollt = (n) => {
    jahrZurueck = Math.max(0, n);
    const ort = document.getElementById('zeitraum');
    if (ort) ort.textContent = jahrZeitraum();
  };
  return punktejahr({ breite, hoehe, heute: h, zurueck: jahrZurueck, gescrollt, monate: m.map((x) => ({ ...x, name: monatKurz(x.ab) })),
    punkte: stand.gesamt.filter((l) => l.datum >= m[0].ab).map((l) => ({ datum: l.datum, distanz: l.distanz, farben: schuheVon(l).map(schuhFarbe), ziel: laufZiel(l),
      name: `${datum(l.datum)}, ${km(l.distanz, 2)} km, ${schuhText(l)}` })) });
}

function jahrZeitraum() {
  const n = Math.round(jahrZurueck), m = st.monate([], heute(), 12 + n), [a, b] = [monatJahr(m[0].ab), monatJahr(m[11].ab)];
  return `${a.slice(-4) === b.slice(-4) ? a.slice(0, -5) : a} bis ${b}`;
}

const streckenKacheln = () => el('div', { class: 'kacheln strecken' }, st.STRECKEN.map((s) => {
  const n = stand.gesamt.filter((x) => st.streckeVon(x) === s.meter).length;
  return el('a', { class: 'kachel', href: '#/strecke/' + s.meter, 'aria-label': `${s.name}: ${laeufeText(n)}` }, el('span', null, s.name), el('b', null, String(n), el('span', { class: 'pfeil' }, ' ›')));
}));

const jahresTabelle = (kopf) => el('table', { class: 'tabelle jahre' },
  kopf && el('thead', null, el('tr', null, ['Jahr', 'km', 'Läufe', 'Zeit'].map((t) => el('th', { scope: 'col' }, t)))),
  el('tbody', null, st.jahre(stand.gesamt).map((j) => el('tr', null, el('th', { scope: 'row' }, j.jahr), el('td', null, km(j.distanz) + (kopf ? '' : ' km')),
    el('td', null, kopf ? String(j.anzahl) : laeufeText(j.anzahl)), el('td', null, zeitText(j.dauer))))));

function ansichtStatistik() {
  const l = stand.gesamt;
  if (!l.length) return [el('h1', null, 'Statistik'), el('p', { class: 'leer' }, 'Sobald Läufe da sind, stehen hier Kilometer und Strecken.')];
  const gesamt = st.summe(l), m = st.monate(l, heute());
  const breite = Math.min(innerWidth - 20, 620) - 32;
  return [el('h1', null, 'Statistik'),
    el('p', { class: 'gross' }, einheit(km(gesamt.distanz, 0), 'km insgesamt')),
    el('div', { class: 'kacheln' }, kachel('Läufe', gesamt.anzahl.toLocaleString('de-DE')),
      kachel('Schnitt', einheit(km(gesamt.distanz / gesamt.anzahl), 'km')),
      laufzeit(gesamt.dauer)),
    el('p', null, el('a', { href: '#/form' }, 'Form und Tempotraining')),
    el('h2', null, 'Dein Jahr'), el('p', { class: 'hinweis', id: 'zeitraum' }, jahrZeitraum()), jahrDiagramm(breite, 340),
    wochenDiagramm(170),
    diagramm('Kilometer pro Monat', m, monatJahr, (o) => saeulen({ ...o, hoehe: 170, schritt: 34, werte: m.map((x) => ({ wert: x.distanz / 1000, name: monatKurz(x.ab) })) })),
    el('h2', null, 'Läufe nach Strecke'), streckenKacheln(),
    el('h2', null, 'Jahre'), jahresTabelle(true)];
}

/* ---------- Schuhe ---------- */

function ansichtSchuhe() {
  const { schuhe, ohne } = st.schuhKm(stand.schuhe, stand.laeufe);
  const karte = (e) => {
    const { schuh: s, distanz, anzahl, zuletzt } = e;
    const anteil = s.grenzeKm ? distanz / 1000 / s.grenzeKm : 0;
    return el('li', { class: 'schuh' + (s.weg ? ' weg' : '') },
      el('div', { class: 'kopf' }, el('h2', null, el('a', { class: 'ganz', href: '#/laeufe/' + s.id }, s.name, el('span', { class: 'pfeil' }, ' ›')))),
      el('p', { class: 'gross' }, unbekannt(e) ? el('small', null, 'Kilometer unbekannt') : einheit(km(distanz), 'km')),
      s.grenzeKm && !s.weg && [
        el('div', { class: 'balken-rahmen' + (anteil >= 1 ? ' voll' : '') }, el('div', { stil: { width: Math.min(100, anteil * 100) + '%', background: anteil < 1 && schuhFarbe(s.id) } })),
        el('p', { class: 'hinweis' }, anteil >= 1 ? `⚠ ${km(distanz - s.grenzeKm * 1000, 0)} km über ${s.grenzeKm} km`
          : `noch ${km(s.grenzeKm * 1000 - distanz, 0)} km bis ${s.grenzeKm} km`)],
      el('p', { class: 'hinweis' }, unbekannt(e) ? 'Läufe unbekannt' : laeufeText(anzahl), zuletzt && `, zuletzt ${datumKurz(zuletzt)}`,
        s.startKm > 0 && `, davor schon ${s.startKm.toLocaleString('de-DE')} km`, stand.einst.schuh === s.id && ' · Standardschuh'));
  };
  const aktiv = schuhe.filter((e) => !e.schuh.weg), weg = schuhe.filter((e) => e.schuh.weg);
  const gruppe = (titel, liste, leer) => [el('h2', null, titel, ` (${liste.length})`),
    liste.length ? el('ul', { class: 'liste schuhkarten' }, liste.map(karte)) : el('p', { class: 'hinweis' }, leer)];
  return [quer.matches && zurueck('#/laeufe', 'Läufe'),
    el('div', { class: 'kopf' }, el('h1', null, 'Schuhe'), el('a', { class: 'knopf klein', href: '#/schuh/neu' }, 'Neuer Schuh')),
    !schuhe.length ? el('p', { class: 'leer' }, 'Leg deine Laufschuhe an, dann zählt die App mit, wie weit du mit jedem Paar gelaufen bist.')
      : [gruppe('Aktiv', aktiv, 'Gerade ist kein Schuh aktiv.'), gruppe('Ausgemustert', weg, 'Noch keiner. Zum Ausmustern tippst du auf einen Schuh und dann auf „Bearbeiten“.')],
    ohne.anzahl > 0 && el('p', { class: 'hinweis' }, el('a', { href: '#/laeufe/ohne' }, laeufeText(ohne.anzahl)), ` (${km(ohne.distanz)} km) ohne Schuh.`)];
}

function ansichtSchuhFormular(id) {
  const alt = stand.schuhe.find((s) => s.id === id);
  if (id !== 'neu' && !alt) return ansichtSchuhe();
  const f = {
    name: el('input', { type: 'text', required: true, maxlength: 60, value: alt?.name || '' }),
    start: el('input', { type: 'number', min: 0, max: 20000, step: 'any', inputmode: 'decimal', value: alt?.startKm ?? 0 }),
    grenze: el('input', { type: 'number', min: 0, max: 20000, inputmode: 'numeric', value: alt ? alt.grenzeKm || '' : 800 }),
    standard: el('input', { type: 'checkbox', checked: alt ? stand.einst.schuh === alt.id : !stand.schuhe.length })
  };
  let farbe = alt ? schuhTon(alt.id) : FARBEN[stand.schuhe.length % FARBEN.length];
  const doppelt = el('small', { 'aria-live': 'polite' });
  const farbeWaehlen = (x) => {
    farbe = x;
    const andere = stand.schuhe.filter((s) => s.id !== alt?.id && schuhTon(s.id) === x).map((s) => s.name);
    doppelt.textContent = andere.length ? `Diese Farbe hat auch ${andere.join(' und ')}.` : '';
  };
  farbeWaehlen(farbe);
  const farben = el('fieldset', { class: 'feld farbwahl' }, el('legend', null, 'Farbe'), el('div', null, [...new Set([...Object.keys(WAHLFARBEN), farbe])].map((x) =>
    el('label', { title: WAHLFARBEN[x] || 'Bisherige Farbe' }, el('input', { type: 'radio', name: 'farbe', value: x, checked: x === farbe, 'aria-label': WAHLFARBEN[x] || 'Bisherige Farbe', onchange: () => farbeWaehlen(x) }), el('i', { stil: { background: imDesign(x) } })))), doppelt);
  const ablegen = (weg) => sicher(async () => {
    const name = f.name.value.trim().replace(/\s+/g, ' ');
    if (!name) throw new Error('Der Schuh braucht einen Namen.');
    if (stand.schuhe.some((s) => s.id !== alt?.id && s.name.toLowerCase() === name.toLowerCase())) throw new Error(`„${name}“ gibt es schon.`);
    const s = { id: alt?.id || db.neueId(), name, startKm: Number(f.start.value) || 0, grenzeKm: Number(f.grenze.value) || null, weg, farbe };
    await speichern((a) => {
      a.setze('schuhe', s);
      if (f.standard.checked && !s.weg) a.setze('einstellungen', { id: 'schuh', wert: s.id });
      else if (stand.einst.schuh === s.id) a.loesche('einstellungen', 'schuh');
    });
    meldung(weg === !!alt?.weg ? 'Schuh gespeichert.' : weg ? 'Schuh ausgemustert.' : 'Schuh ist wieder aktiv.');
    gehe(alt ? '#/laeufe/' + alt.id : '#/schuhe');
  });
  return [alt ? zurueck('#/laeufe/' + alt.id, alt.name) : zurueck('#/schuhe', 'Schuhe'), el('h1', null, alt ? 'Schuh bearbeiten' : 'Neuer Schuh'),
    el('form', { onsubmit: ablegen(!!alt?.weg) }, feld('Name', f.name), farben,
      feld('Kilometer vor dem ersten Lauf in der App', f.start, 'Nur Kilometer, die nicht als Lauf in der App stehen. Sonst zählen sie doppelt.'),
      feld('Grenze in km', f.grenze, 'Ab hier erinnert dich die App ans Wechseln. Leer lassen für keine Grenze.'),
      !alt?.weg && el('label', { class: 'haken' }, f.standard, 'Für neue Läufe vorschlagen'),
      el('button', { class: 'knopf breit' }, 'Speichern'),
      alt && el('div', { class: 'knoepfe' }, el('button', { type: 'button', class: 'knopf leise', onclick: ablegen(!alt.weg) }, alt.weg ? 'Wieder aktiv machen' : 'Schuh ausmustern'), el('button', { type: 'button', class: 'knopf leise', onclick: sicher(async () => {
        const seine = stand.laeufe.filter((l) => l.schuhId === alt.id);
        if (!await frage(`„${alt.name}“ löschen? ${seine.length ? `${laeufeText(seine.length)} bleiben erhalten, stehen dann aber ohne Schuh da.` : ''}`, 'Löschen')) return;
        await speichern((a) => {
          a.loesche('schuhe', alt.id);
          if (stand.einst.schuh === alt.id) a.loesche('einstellungen', 'schuh');
          for (const l of seine) a.setze('laeufe', { ...l, schuhId: null });
        });
        meldung('Schuh gelöscht.');
        gehe('#/schuhe');
      }) }, 'Schuh löschen')),
      alt && !alt.weg && el('p', { class: 'hinweis' }, 'Ein ausgemusterter Schuh behält seine Läufe und Kilometer, steht beim Eintragen aber nicht mehr zur Auswahl.'))];
}

/* ---------- Daten ---------- */

function pruefen(erg) {
  const nach = new Map(erg.laeufe.map((x) => [x.lauf, x]));
  entwurf = { ...erg, nach, ...st.abgleich(stand.laeufe, erg.laeufe.map((x) => x.lauf)) };
  gehe('#/pruefen');
}

async function sicherungEinspielen(datei) {
  const d = await db.leseSicherung(datei), am = new Date(d.erstellt);
  if (stand.laeufe.length + stand.schuhe.length && !await frage(`Die Sicherung enthält ${laeufeText(d.laeufe.length)}. Sie ersetzt alles, was jetzt in der App steht (${laeufeText(stand.laeufe.length)}).`, 'Ersetzen')) return;
  // In der Datei selbst steht noch das Datum der Sicherung davor.
  if (Number(am)) d.einstellungen = [...d.einstellungen.filter((e) => e.id !== 'gesichert'), { id: 'gesichert', wert: alsIso(am) }];
  await db.einspielen(d);
  await laden();
  await nachziehen();
  meldung('Sicherung eingespielt.');
  gehe('#/laeufe');
}

function ansichtDaten() {
  const status = el('p', { class: 'hinweis', 'aria-live': 'polite' });
  // Kein "accept": Android kennt .fit nicht und würde die Dateien ausgrauen.
  const dateien = el('input', { type: 'file', multiple: true, id: 'dateien', class: 'versteckt', onchange: sicher(async (e) => {
    const auswahl = [...e.target.files];
    e.target.value = '';
    if (!auswahl.length) return;
    if (auswahl.length === 1 && await db.istSicherung(auswahl[0])) return sicherungEinspielen(auswahl[0]);
    if (auswahl.length === 1 && /\.json$/i.test(auswahl[0].name)) return planLaden(auswahl[0]);
    status.textContent = 'Dateien werden gelesen …';
    try { pruefen(await leseDateien(auswahl, (n) => { status.textContent = `${n} Dateien gelesen …`; })); } finally { status.textContent = ''; }
  }) });
  const text = el('textarea', { rows: 4, 'aria-label': 'Tabelle', placeholder: 'Datum;Distanz;Zeit;Schuh\n23.05.2024;10,5;52:30;Pegasus' });
  const wieder = el('input', { type: 'file', id: 'wieder', class: 'versteckt', onchange: sicher(async (e) => {
    const datei = e.target.files[0];
    e.target.value = '';
    if (datei) await sicherungEinspielen(datei);
  }) });
  const fassung = el('p', { class: 'hinweis' });
  self.caches?.keys().then((k) => { const n = k.find((x) => x.startsWith('laufbuch-')); if (n) fassung.textContent = 'App-Version ' + n.slice(9); }).catch(() => {});
  return [quer.matches && zurueck('#/laeufe', 'Läufe'), el('h1', null, 'Daten'),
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
      el('p', null, 'Deine Läufe liegen nur auf diesem Gerät. Löschst du die App oder die Browserdaten, sind sie weg. Speichere deshalb ab und zu eine Sicherung.'),
      el('p', { class: 'hinweis' }, stand.einst.gesichert ? `Letzte Sicherung: ${datum(stand.einst.gesichert)}` : 'Noch keine Sicherung gespeichert.'),
      el('button', { class: 'knopf breit', onclick: sichern }, 'Sicherung herunterladen'),
      wieder, el('label', { class: 'knopf leise breit', for: 'wieder' }, 'Sicherung einspielen')),
    el('p', { class: 'hinweis' }, 'In der Sicherung stehen auch deine Strecken. Gib sie nicht weiter.'),
    el('section', null, el('h2', null, 'Design'),
      el('p', null, 'Im Querformat öffnet auch ein Tipp auf die Sonne oder den Mond das Menü.'),
      el('button', { class: 'knopf leise breit', onclick: designMenue }, 'Design wählen')), fassung];
}

function ansichtPruefen() {
  const v = entwurf;
  if (!v) return ansichtDaten();
  const neu = v.neu;
  const verdacht = neu.filter(st.unplausibel);
  const notizenText = `${v.notizen.length} ${v.notizen.length === 1 ? 'Notiz' : 'Notizen'}`;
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
        ablegen(st.mitNotizwerten({ ...l, schuhId }), spur);
      }
      for (const e of v.ergaenzt) {
        a.loesche('laeufe', e.alt.id);
        ablegen(e.neu, [...v.nach.values()].find((x) => x.lauf.id === e.neu.id).spur);
      }
      for (const l of v.notizen) a.setze('laeufe', l);
    });
    navigator.storage?.persist?.();
    entwurf = null;
    const laeufe = neu.length + v.ergaenzt.length;
    meldung([laeufe && laeufeText(laeufe), v.notizen.length && notizenText].filter(Boolean).join(' und ') + ' gespeichert.');
    gehe('#/laeufe');
  });
  const punkte = [
    v.ergaenzt.length && `${laeufeText(v.ergaenzt.length)} gab es schon von Hand notiert. Garmin-Aufzeichnung und genaue Werte kommen dazu, Schuh, Notiz und Anstrengung bleiben.`,
    v.notizen.length && `${notizenText} für schon vorhandene Läufe. Sonst ändert sich an diesen Läufen nichts.`,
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
    neu.length + v.ergaenzt.length + v.notizen.length > 0 && el('button', { class: 'knopf breit', onclick: uebernehmen }, 'Übernehmen'),
    el('a', { class: 'knopf leise breit', href: '#/daten', onclick: () => { entwurf = null; } }, 'Verwerfen'),
    neu.length > 0 && el('table', { class: 'tabelle' },
      el('thead', null, el('tr', null, ['Datum', 'km', 'Zeit', 'Pace', 'Schuh'].map((t) => el('th', { scope: 'col' }, t)))),
      el('tbody', null, [...neu].sort(st.nachZeit).slice(0, 300).map((l) => el('tr', null, el('td', null, datum(l.datum)), el('td', null, km(l.distanz, 2)),
        el('td', null, dauer(l.dauer)), el('td', null, pace(tempo(l))), el('td', null, v.nach.get(l).schuhName || '–'))))),
    neu.length > 300 && el('p', { class: 'hinweis' }, `und ${neu.length - 300} weitere`),
    v.notizen.length > 0 && el('ul', { class: 'notizliste' }, [...v.notizen].sort(st.nachZeit).slice(0, 300).map((l) => el('li', null,
      el('b', null, `${datum(l.datum)}, ${km(l.distanz, 2)} km`), el('span', { class: 'kurznotiz' }, l.notiz))))];
}

/* ---------- Übersicht im Querformat ---------- */

const gescrollt = [0, 0, 0, 0]; // Laufliste, Schuhe, Plantag und Form: nach einem Lauf an derselben Stelle weiterlesen
const rolle = (i, attr, ...inhaltTeile) => el('div', { ...attr, class: 'rolle ' + (attr.class || ''), onscroll: (e) => { gescrollt[i] = e.target.scrollTop; } }, inhaltTeile);
const zahl = (name, wert) => el('span', null, name, el('b', null, wert));

function kurzeLaufliste() {
  const teile = [];
  let monat = heute().slice(0, 7), ul = el('ul', { class: 'liste' });
  teile.push(ul);
  for (const l of stand.gesamt) {
    if (l.datum.slice(0, 7) !== monat) { // Die Summe des laufenden Monats steht schon über der Liste.
      monat = l.datum.slice(0, 7);
      ul = el('ul', { class: 'liste' });
      teile.push(el('h2', { class: 'monat' }, monatJahr(l.datum), el('span', null, km(st.summe(stand.gesamt.filter((x) => x.datum.startsWith(monat))).distanz) + ' km')), ul);
    }
    ul.append(el('li', null, el('a', { class: 'kurzlauf', href: laufZiel(l), title: schuhText(l) },
      punkte(l), el('span', { class: 'wann' }, el('span', { class: 'wtag' }, wochentag(l.datum) + ' '), tagMonat(l.datum)), el('b', null, einheit(km(l.distanz, 2), 'km')),
      el('span', { class: 'zeit' }, einheit(dauer(l.dauer), zeitEinheit(l.dauer))), el('span', { class: 'pace' }, tempo(l) ? einheit(pace(tempo(l)), '/km') : '–'), el('span', { class: 'puls' }, l.puls && einheit(pulsVon(l), 'bpm')),
      notizVon(l) && el('span', { class: 'kurznotiz' }, notizVon(l)))));
  }
  return teile;
}

/* Nur aktive Schuhe; die ausgemusterten stehen unter „Alle“. */
function kurzerSchuh({ schuh: s, distanz, anzahl, zuletzt }) {
  const anteil = s.grenzeKm ? distanz / 1000 / s.grenzeKm : 0;
  return el('li', { class: 'kurzschuh' },
    el('a', { class: 'zeile ganz', href: '#/laeufe/' + s.id }, el('b', null, s.name, el('span', { class: 'pfeil' }, ' ›')), el('b', { class: 'km' }, km(distanz) + ' km')),
    el('div', { class: 'balken-rahmen' }, el('div', { stil: { width: (s.grenzeKm ? Math.max(3, Math.min(100, anteil * 100)) : 100) + '%', background: anteil >= 1 ? 'var(--voll)' : schuhFarbe(s.id) } })),
    el('div', { class: 'zeile unten' }, el('span', null, laeufeText(anzahl), zuletzt && `, zuletzt ${tagMonat(zuletzt)}`),
      el('span', null, !s.grenzeKm ? '' : anteil >= 1 ? `⚠ ${km(distanz - s.grenzeKm * 1000, 0)} km drüber` : `noch ${km(s.grenzeKm * 1000 - distanz, 0)} km`)));
}

function ansichtUebersicht() {
  const l = stand.gesamt, h = heute(), da = l.length > 0;
  const seit = (ab) => einheit(km(st.summe(l.filter((x) => x.datum >= ab)).distanz), 'km');
  const { schuhe, ohne } = st.schuhKm(stand.schuhe, stand.laeufe);
  const gesamt = st.summe(l);
  return [
    el('div', { class: 'blatt b-laeufe' },
      el('div', { class: 'kopf' }, el('h1', null, 'Läufe'), lupe(), el('a', { class: 'textknopf still', href: '#/daten' }, 'Daten'), el('a', { class: 'knopf klein', href: '#/neu' }, 'Eintragen')),
      sicherungsHinweis(),
      da ? [el('div', { class: 'zahlen' }, zahl('Woche', seit(st.montag(h))), zahl('Monat', seit(h.slice(0, 7) + '-01')), zahl('Jahr', seit(h.slice(0, 4) + '-01-01'))),
        rolle(0, {}, kurzeLaufliste()), jahresTabelle(false), wochenDiagramm(142)]
        : el('div', { class: 'leer' }, el('p', null, 'Noch keine Läufe. Hol sie aus einer Garmin-Datei oder deiner Tabelle, oder trag einen Lauf von Hand ein.'),
          el('a', { class: 'knopf', href: '#/daten' }, 'Läufe importieren'))),
    el('div', { class: 'blatt b-jahr' }, el('div', { class: 'kopf' }, el('h1', null, 'Dein Jahr'), el('span', { id: 'zeitraum' }, jahrZeitraum())), el('div', { class: 'platz', id: 'platz-jahr' })),
    rolle(1, { class: 'blatt b-schuhe' }, el('div', { class: 'kopf' }, el('h1', null, 'Schuhe'), schuhe.length > 0 && el('a', { class: 'textknopf still', href: '#/schuhe/alle', 'aria-label': 'Alle Schuhe, auch ausgemusterte' }, 'Alle'), el('a', { class: 'textknopf', href: '#/schuh/neu' }, 'Neuer Schuh')),
      schuhe.length ? el('ul', { class: 'liste' }, schuhe.filter((e) => !e.schuh.weg).map(kurzerSchuh)) : el('p', { class: 'leer' }, 'Leg deine Laufschuhe an, dann zählt die App mit, wie weit du mit jedem Paar gelaufen bist.'),
      ohne.anzahl > 0 && el('p', { class: 'hinweis' }, el('a', { href: '#/laeufe/ohne' }, laeufeText(ohne.anzahl)), ` (${km(ohne.distanz)} km) ohne Schuh.`),
      el('h2', null, 'Läufe nach Strecke'), streckenKacheln()),
    da && el('div', { class: 'band' }, el('div', { class: 'platz huegelplatz', id: 'platz-monate' }),
      el('div', { class: 'zahlen' }, zahl('Insgesamt', einheit(km(gesamt.distanz, 0), 'km')), zahl('Läufe', gesamt.anzahl.toLocaleString('de-DE')),
        zahl('Schnitt', einheit(km(gesamt.distanz / gesamt.anzahl), 'km')), zahl('Laufzeit', zeitText(gesamt.dauer))))
  ];
}

/* Zeichnet, was die fertige Größe der Übersicht braucht. */
function fuelleUebersicht() {
  const jahr = document.getElementById('platz-jahr'), monate = document.getElementById('platz-monate');
  jahr.replaceChildren(...jahrDiagramm(jahr.clientWidth, jahr.clientHeight));
  if (!monate) return;
  const m = st.monate(stand.laeufe, heute());
  // Die Hügel laufen hinter der Laufliste weiter; der älteste Monat lässt sich bis neben sie wischen.
  const liste = document.querySelector('.b-laeufe'), links = liste.offsetLeft + liste.offsetWidth + 4, rechts = 14;
  monate.replaceChildren(...diagramm('Kilometer pro Monat', m, monatJahr, (o) => huegel({ ...o, hoehe: monate.clientHeight, links, rechts,
    schritt: Math.max(46, (monate.clientWidth - links - rechts) / 12), werte: m.map((x) => ({ wert: x.distanz / 1000, name: monatKurz(x.ab) })) })));
}

/* ---------- Trainingsplan ---------- */

const planWahl = { name: null, woche: null, tag: null, reiter: 'woche' }; // null = der aktuelle Stand
const kurzTag = (iso) => `${wochentag(iso)} ${Number(iso.slice(8))}.${Number(iso.slice(5, 7))}.`;
const spanne = (von, bis) => `${Number(von.slice(8))}.${von.slice(5, 7) === bis.slice(5, 7) ? '' : Number(von.slice(5, 7)) + '.'}–${Number(bis.slice(8))}.${Number(bis.slice(5, 7))}.`;
const ganzeKm = (n) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });
const gelaufenIn = (von, bis) => stand.gesamt.filter((l) => l.datum >= von && l.datum <= bis);
/* Der Tag, bei dem ein Lauf im Plan steht; nach einem Tausch kann das ein anderer als der Lauftag sein */
const planTag = (l) => stand.einst.planlaeufe?.[l.datum] || l.datum;
const laeufeBei = (tag) => stand.gesamt.filter((l) => planTag(l) === tag);
const summeKm = (laeufe) => km(st.summe(laeufe).distanz);
const zweispaltig = (zeilen, klasse) => el('table', { class: klasse }, el('tbody', null, zeilen.map((z) => el('tr', null, Array.isArray(z) ? z.map((t) => el('td', null, t)) : el('td', { colspan: 2 }, z)))));

/* Geänderte Tage bleiben, außer der neue Plan enthält sie schon selbst. Dann hängen ihre Häkchen wieder am Tag. */
function planAblegen(a, alt, p) {
  const { von } = zeitraum(p), tausch = stand.einst.plantausch || {}, vorher = alt.find((x) => zeitraum(x).von === von);
  a.setze('einstellungen', { id: 'plaene', wert: einordnen(alt, p) });
  if (!tausch[von]) return;
  const neu = gueltigerTausch(p, tausch[von], vorher), haken = { ...stand.einst.planhaken };
  const weg = vorher ? alleTage(mitTausch(vorher, tausch[von])).filter((t) => tausch[von][t.datum] && !neu[t.datum]) : [];
  for (const t of weg) for (const x of teileVon(t)) delete haken[quelle(x)];
  for (const t of weg) { const alle = teileVon(t).filter(abhakbar); if (alle.length && alle.every(erledigt)) haken[t.datum] = true; }
  a.setze('einstellungen', { id: 'plantausch', wert: { ...tausch, [von]: neu } });
  a.setze('einstellungen', { id: 'planhaken', wert: haken });
}

async function planLaden(datei) {
  const { schluessel, ...p } = lesePlan(await datei.text()), alt = stand.einst.plaene || [];
  await speichern((a) => {
    planAblegen(a, alt, p);
    if (schluessel) a.setze('einstellungen', { id: 'planschluessel', wert: schluessel });
  });
  Object.assign(planWahl, { name: null, woche: null, tag: null, reiter: 'woche' });
  meldung('Trainingsplan geladen.');
  gehe('#/plan');
}

/* Holt eine neue Fassung des Plans, sobald eine neben der App liegt. */
async function planHolen() {
  const schluessel = stand.einst.planschluessel;
  if (!schluessel) return;
  const antwort = await fetch('plan/plan.json', { cache: 'no-cache' });
  if (!antwort.ok) return;
  const post = await antwort.json();
  if (post.iv === stand.einst.planfassung) return;
  const p = lesePlan(await oeffne(post, schluessel)), alt = stand.einst.plaene || [];
  const neu = !alt.some((x) => JSON.stringify(x) === JSON.stringify(p));
  await speichern((a) => {
    a.setze('einstellungen', { id: 'planfassung', wert: post.iv });
    if (neu) planAblegen(a, alt, p);
  });
  if (!neu) return;
  meldung('Dein Trainingsplan wurde aktualisiert.');
  if (HAUPTSEITEN.includes(location.hash.split('/')[1] || 'laeufe')) await zeichne(false);
}
const planAbgleich = () => planHolen().catch((e) => console.warn('Plan nicht abgeglichen:', e)); // ohne Netz bleibt der Plan, wie er ist

const planLader = (klasse, text) => [
  el('input', { type: 'file', id: 'plandatei', class: 'versteckt', onchange: sicher(async (e) => {
    const datei = e.target.files[0];
    e.target.value = '';
    if (datei) await planLaden(datei);
  }) }), el('label', { class: 'knopf ' + klasse, for: 'plandatei' }, text)];

/* Übernimmt eine Auswahl und zeichnet nur den Plan neu. */
function planZeigen(neu) {
  Object.assign(planWahl, neu);
  const ort = document.querySelector('.planseite') || inhalt, gleich = !Object.keys(neu).length; // gleich: nur Haken oder Einheiten haben sich geändert
  const rollt = () => [ort.querySelector('.b-tag'), ort.querySelector('.planwoche')], infos = () => [...ort.querySelectorAll('.b-tag details')];
  const oben = rollt().map((r) => r?.scrollTop || 0), offen = new Set(infos().filter((d) => d.open).map((d) => d.firstChild.textContent)), seite = window.scrollY;
  ort.replaceChildren(...planTeile().flat(Infinity).filter(Boolean));
  if (ort !== inhalt) fuellePlan();
  if (gleich) for (const d of infos()) d.open = offen.has(d.firstChild.textContent);
  // Die Ansicht bleibt, wo sie war. Nur ein anderer Tag beginnt oben.
  rollt().forEach((r, i) => { if (r && (gleich || (i === 1 && !('woche' in neu)))) r.scrollTop = oben[i]; });
  if (gleich) window.scrollTo(0, seite);
  if ('tag' in neu) (document.querySelector('.b-tag') || inhalt).scrollIntoView({ block: 'nearest' });
}

const plaeneMitTausch = () => (stand.einst.plaene || []).map((p) => mitTausch(p, stand.einst.plantausch?.[zeitraum(p).von]));

/* Einheiten ohne Lauf lassen sich abhaken, Läufe hakt die App selbst ab. */
const abhakbar = (teil) => !teil.km && !istFrei(teil) && teil.datum <= heute();
const erledigt = (teil) => abhakbar(teil) && !!stand.einst.planhaken?.[quelle(teil)];
const ohneTage = (haken = {}, von, bis) => Object.fromEntries(Object.entries(haken).filter(([d]) => d < von || d > bis));
/* Läufe des Tages je Einheit: der Reihe nach auf die Laufeinheiten verteilt, ohne Laufeinheit bei der ersten */
function laeufeJeTeil(t) {
  const alle = teileVon(t), orte = alle.filter((x) => x.km > 0), je = new Map(alle.map((x) => [x, []]));
  laeufeBei(t.datum).forEach((l, i) => je.get(orte[Math.min(i, orte.length - 1)] || alle[0]).push(l));
  return je;
}

async function abhaken(teil) {
  const { [quelle(teil)]: war, ...rest } = stand.einst.planhaken || {};
  await speichern((a) => a.setze('einstellungen', { id: 'planhaken', wert: war ? rest : { ...rest, [quelle(teil)]: true } }));
  planZeigen({});
}

const planRoh = (p) => stand.einst.plaene.find((x) => x.name === p.name);
const tauschVon = (p) => stand.einst.plantausch?.[zeitraum(p).von] || {};
const laufTage = () => stand.gesamt.map((l) => l.datum);

/* Speichert die geänderten Tage. Ein Lauf bleibt nur bei einem anderen Tag stehen, solange dort eine Laufeinheit ist. */
async function tauschSpeichern(p, neu, planlaeufe = stand.einst.planlaeufe || {}) {
  const ohneLauf = new Set(alleTage(mitTausch(planRoh(p), neu)).filter((t) => !t.km).map((t) => t.datum));
  await speichern((a) => {
    a.setze('einstellungen', { id: 'plantausch', wert: { ...stand.einst.plantausch, [zeitraum(p).von]: neu } });
    a.setze('einstellungen', { id: 'planlaeufe', wert: Object.fromEntries(Object.entries(planlaeufe).filter(([, ort]) => !ohneLauf.has(ort))) });
  });
}

async function tageTauschen(p, a, b) {
  await tauschSpeichern(p, tausche(planRoh(p), tauschVon(p), a, b), laeufeMitnehmen(p, stand.einst.planlaeufe || {}, laufTage(), a, b));
  planZeigen({});
  meldung(`${kurzTag(a)} und ${kurzTag(b)} getauscht.`);
}

/* Fragt, an welchem der beiden Tage das Doppeltraining stehen soll. */
function tageZusammenlegen(p, a, b) {
  const frei = [a, b].find(istFrei);
  if (frei) return meldung(`${kurzTag(frei.datum)} ist frei. Zum Verschieben einen Tag gedrückt halten und auf den anderen ziehen.`);
  const legen = (ziel, weg) => sicher(async () => {
    d.close();
    await tauschSpeichern(p, legeZusammen(planRoh(p), tauschVon(p), ziel.datum, weg.datum), laeufeZusammenlegen(p, stand.einst.planlaeufe || {}, laufTage(), ziel.datum, weg.datum));
    planZeigen({ tag: ziel.datum });
    meldung(`Doppeltraining am ${kurzTag(ziel.datum)}, ${kurzTag(weg.datum)} ist jetzt frei.`);
  });
  const wahl = (ziel, weg) => el('button', { type: 'button', class: 'knopf leise tagwahl', onclick: legen(ziel, weg) }, el('b', null, `Am ${kurzTag(ziel.datum)}`), el('small', null, `${kurzTag(weg.datum)} wird frei`));
  const d = el('dialog', { onclose: () => d.remove(), 'aria-label': 'Doppeltraining' }, el('h2', null, 'An welchem Tag ist das Doppeltraining?'), el('p', null, `${a.titel} und ${b.titel}`),
    el('div', { class: 'knoepfe' }, wahl(a, b), wahl(b, a)), el('div', { class: 'knoepfe' }, el('button', { type: 'button', class: 'knopf leise', onclick: () => d.close() }, 'Abbrechen')));
  document.body.append(d);
  d.showModal();
}

/* Felder der Menüs im Plan */
const chipFeld = (name, liste, an, waehle) => el('fieldset', { class: 'feld' }, el('legend', null, name), el('div', { class: 'auswahl' }, liste.map(([id, was]) =>
  el('button', { type: 'button', 'aria-pressed': String(an(id)), onclick: () => waehle(id) }, was))));
const tagFeld = (name, tage, an, waehle, hinweis) => el('fieldset', { class: 'feld' }, el('legend', null, name), el('div', { class: 'tage' }, tage.map((t) =>
  el('button', { type: 'button', 'aria-pressed': String(t.datum === an), onclick: () => waehle(t.datum) },
    el('b', null, wochentag(t.datum)), el('span', null, `${Number(t.datum.slice(8))}.${Number(t.datum.slice(5, 7))}.`), el('small', null, istFrei(t) ? 'frei' : t.titel)))),
el('p', { class: 'hinweis', 'aria-live': 'polite' }, hinweis));

/* Fragt, welche Einheit eines Doppeltrainings auf welchen anderen Tag soll. */
function trennMenue(p, tage, t) {
  let teil = null, ziel = null;
  const malen = () => {
    const nach = tage.find((x) => x.datum === ziel);
    d.replaceChildren(el('h2', null, `${kurzTag(t.datum)} trennen`),
      chipFeld('Was soll auf einen anderen Tag?', teileVon(t).map((x) => [x, x.titel]), (x) => x === teil, (x) => { teil = x; malen(); }),
      tagFeld('Auf welchen Tag?', tage.filter((x) => x !== t), ziel, (x) => { ziel = x; malen(); }, nach && (istFrei(nach) ? 'Ersetzt den freien Tag.' : `Wird ein Doppeltraining mit: ${nach.titel}`)),
      el('div', { class: 'knoepfe' }, el('button', { type: 'button', class: 'knopf leise', onclick: () => d.close() }, 'Abbrechen'),
        el('button', { type: 'button', class: 'knopf', disabled: !teil || !ziel, onclick: sicher(async () => {
          const kennung = quelle(teil);
          await tauschSpeichern(p, trenne(planRoh(p), tauschVon(p), t.datum, kennung, ziel), laeufeTrennen(p, stand.einst.planlaeufe || {}, laufTage(), t.datum, kennung, ziel));
          d.close();
          planZeigen({});
          meldung(`${teil.titel} auf ${kurzTag(ziel)} verschoben.`);
        }) }, 'Verschieben')));
  };
  const d = el('dialog', { class: 'menue', onclose: () => d.remove(), 'aria-label': 'Tag trennen' });
  malen();
  document.body.append(d);
  d.showModal();
}

async function tauschZuruecknehmen(p, tage) {
  await tauschSpeichern(p, zurueckgelegt(planRoh(p), tauschVon(p), tage.map((t) => t.datum)), ohneTage(stand.einst.planlaeufe, tage[0].datum, tage.at(-1).datum));
  planZeigen({});
  meldung('In dieser Woche steht wieder alles an seinem Tag.');
}

/* ---------- Eigene Trainingstage ---------- */

const ARTEN = {
  lauf: { name: 'Lauf', sorten: ['Locker', 'Langer Lauf', 'Tempolauf', 'Intervalle', 'Fahrtspiel', 'Sprints'], hart: /Lang|Tempo|Inter|Fahrt|Sprint/, beispiel: 'z. B. 6 × 800 m, Pause 2 min',
    titel: (s, f) => (!s[0] || s[0] === 'Locker' ? `${ganzeKm(f.km)} km ${s[0] ? 'locker' : 'Lauf'}` : `${s[0]} ${ganzeKm(f.km)} km`) },
  kraft: { name: 'Kraft', sorten: ['Oberkörper', 'Beine', 'Ganzkörper', 'Core', 'Sprungkraft'], mehrere: true, hart: /Beine|Ganz|Sprung/, beispiel: 'z. B. Kniebeugen 3 × 8', titel: (s) => (s.length ? `Kraft ${s.join(' + ')}` : 'Krafttraining') },
  fussball: { name: 'Fußball', sorten: ['Training', 'Spiel', 'Halle'], hart: /Spiel/, beispiel: 'z. B. Gegner oder Uhrzeit', titel: (s) => ({ Spiel: 'Fußballspiel', Halle: 'Hallenfußball' }[s[0]] || 'Fußballtraining') },
  ski: { name: 'Skifahren', sorten: ['Alpin', 'Langlauf', 'Skitour'], beispiel: 'z. B. Skigebiet', titel: (s) => ({ Langlauf: 'Skilanglauf', Skitour: 'Skitour' }[s[0]] || 'Skifahren (alpin)') },
  rad: { name: 'Radfahren', sorten: ['Locker', 'Intervalle', 'Lange Tour'], hart: /Inter/, beispiel: 'z. B. 40 km am See', titel: (s) => (s[0] ? `Radfahren (${s[0] === 'Lange Tour' ? 'lange Tour' : s[0]})`.replace('(Locker', '(locker') : 'Radfahren') },
  schwimmen: { name: 'Schwimmen', sorten: ['Locker', 'Technik', 'Intervalle'], hart: /Inter/, beispiel: 'z. B. 10 × 100 m', titel: (s) => (s[0] ? `Schwimmen (${s[0].replace('Locker', 'locker')})` : 'Schwimmen') },
  anderes: { name: 'Anderes', sorten: [], beispiel: 'z. B. was du genau machst', titel: (s, f) => f.name.trim() }
};

/* Menü zum Erstellen und Bearbeiten; alt: eine eigene Einheit */
function trainingMenue(p, tage, alt) {
  const start = tage.find((t) => t.datum === (planWahl.tag || heute())) || tage.find((t) => t.datum > heute()) || tage[0];
  const f = alt ? { ...alt.angaben, tag: alt.datum } : { art: 'lauf', sorten: ['Locker'], km: '', dauer: '', genau: '', name: '', hart: false, tag: start.datum };
  const chips = (name, liste, an, waehle) => chipFeld(name, liste, an, (id) => { waehle(id); malen(); });
  const eingabe = (name, attr) => el(name === 'genau' ? 'textarea' : 'input', { name, ...attr, ...(name === 'genau' ? { wert: f[name] } : { value: f[name] }), oninput: (e) => { f[name] = e.target.value; } });
  const fehler = el('p', { class: 'warnung', role: 'alert' }); // im Menü selbst, die Meldung unten läge dahinter
  const fehlt = (text, wo) => { fehler.textContent = text; form.querySelector(`[name=${wo}]`).focus(); };
  const hartNachArt = () => { f.hart = !!ARTEN[f.art].hart && f.sorten.some((s) => ARTEN[f.art].hart.test(s)); };
  const form = el('form', { onsubmit: sicher(async () => {
    const art = ARTEN[f.art], km = f.art === 'lauf' ? Number(String(f.km).replace(',', '.')) : 0;
    if (f.art === 'lauf' && !(km > 0 && km <= 300)) return fehlt('Trag ein, wie viele Kilometer der Lauf haben soll.', 'km');
    if (f.art === 'anderes' && !f.name.trim()) return fehlt('Gib dem Training einen Namen.', 'name');
    const { tag, ...angaben } = f, schritte = [f.art !== 'lauf' && f.dauer && `${f.dauer} min`, ...f.genau.split('\n').map((z) => z.trim())].filter(Boolean);
    const neu = { eigen: alt?.eigen || 'eigen-' + db.neueId(), tag, titel: art.titel(f.sorten, { ...f, km }), ...(km && { km }), ...(f.hart && { hart: true }), ...(schritte.length && { schritte }), angaben };
    await tauschSpeichern(p, mitEigener(planRoh(p), tauschVon(p), neu));
    d.close();
    planZeigen({ tag });
    meldung(alt ? 'Training gespeichert.' : `Training am ${kurzTag(tag)} erstellt.`);
  }) });
  const malen = () => {
    const art = ARTEN[f.art], ziel = tage.find((t) => t.datum === f.tag), andere = teileVon(ziel).filter((x) => !istFrei(x) && (!alt || x.eigen !== alt.eigen));
    const oben = d.scrollTop;
    fehler.textContent = '';
    form.replaceChildren(...[
      el('h2', null, alt ? 'Training bearbeiten' : 'Trainingstag erstellen'),
      chips('Was machst du?', Object.entries(ARTEN).map(([id, x]) => [id, x.name]), (id) => id === f.art, (id) => { if (id !== f.art) { f.art = id; f.sorten = ARTEN[id].mehrere ? [] : ARTEN[id].sorten.slice(0, 1); hartNachArt(); } }),
      art.sorten.length > 0 && chips(art.mehrere ? 'Welche Art? Du kannst mehrere wählen.' : 'Welche Art?', art.sorten.map((s) => [s, s]), (s) => f.sorten.includes(s), (s) => {
        f.sorten = !art.mehrere ? [s] : f.sorten.includes(s) ? f.sorten.filter((x) => x !== s) : art.sorten.filter((x) => x === s || f.sorten.includes(x));
        hartNachArt();
      }),
      f.art === 'anderes' && feld('Name', eingabe('name', { type: 'text', maxlength: 60, placeholder: 'z. B. Wandern' })),
      el('div', { class: 'paar' }, f.art === 'lauf' ? feld('Länge in km', eingabe('km', { type: 'text', inputmode: 'decimal', maxlength: 6 })) : feld('Dauer in Minuten (freiwillig)', eingabe('dauer', { type: 'number', min: 1, max: 1440, inputmode: 'numeric' })),
        feld('Genaueres (freiwillig)', eingabe('genau', { rows: 2, maxlength: 600, placeholder: art.beispiel }))),
      el('label', { class: 'haken' }, el('input', { type: 'checkbox', checked: f.hart, onchange: (e) => { f.hart = e.target.checked; } }), 'Als harte Einheit markieren'),
      tagFeld('An welchem Tag?', tage, f.tag, (x) => { f.tag = x; malen(); }, andere.length ? `Wird ein Doppeltraining mit: ${andere.map((x) => x.titel).join(' und ')}` : alt && ziel.datum === alt.datum ? 'Bleibt an diesem Tag.' : 'Ersetzt den freien Tag.'),
      fehler, el('div', { class: 'knoepfe' }, el('button', { type: 'button', class: 'knopf leise', onclick: () => d.close() }, 'Abbrechen'),
        alt && el('button', { type: 'button', class: 'knopf leise', onclick: sicher(async () => {
          await tauschSpeichern(p, ohneEigene(planRoh(p), tauschVon(p), alt.eigen));
          d.close();
          planZeigen({});
          meldung('Training gelöscht.');
        }) }, 'Löschen'),
        el('button', { class: 'knopf' }, alt ? 'Speichern' : 'Erstellen'))].filter(Boolean));
    d.scrollTop = oben;
  };
  const d = el('dialog', { class: 'menue', onclose: () => d.remove(), 'aria-label': 'Trainingstag' }, form);
  malen();
  document.body.append(d);
  d.showModal();
}

/* Einmalig: Früher hing ein Häkchen am angezeigten Tag, jetzt an der Einheit. */
async function hakenUmstellen() {
  const alt = stand.einst.planerledigt;
  if (!alt) return;
  const woher = Object.assign({}, ...Object.values(stand.einst.plantausch || {}));
  await speichern((a) => {
    a.setze('einstellungen', { id: 'planhaken', wert: { ...stand.einst.planhaken, ...Object.fromEntries(Object.keys(alt).map((d) => [woher[d]?.von || d, true])) } });
    a.loesche('einstellungen', 'planerledigt');
  });
}

/* Einmalig: Vor dieser Fassung blieb ein Lauf beim Tausch an seinem Datum hängen. */
async function alteTauscheNachziehen() {
  if (stand.einst.planlaeufe || !stand.einst.plantausch) return;
  const orte = {}, gelaufen = new Set(stand.gesamt.map((l) => l.datum));
  for (const roh of stand.einst.plaene || []) {
    const tausch = tauschVon(roh), im = new Map(alleTage(mitTausch(roh, tausch)).map((t) => [t.datum, t]));
    for (const [ort, teile] of Object.entries(tausch)) for (const { von } of [].concat(teile)) if (gelaufen.has(von) && im.get(ort)?.km > 0 && !im.get(von)?.km) orte[von] = ort;
  }
  await speichern((a) => a.setze('einstellungen', { id: 'planlaeufe', wert: orte }));
}

/* Einmalig: Höhenmeter und maximaler Puls standen früher nur in den Notizen. */
async function notizwerteUebernehmen() {
  if (stand.einst.notizwerte) return;
  await speichern((a) => {
    for (const l of stand.laeufe) { const neu = st.mitNotizwerten(l); if (neu !== l) a.setze('laeufe', neu); }
    a.setze('einstellungen', { id: 'notizwerte', wert: true });
  });
}

/* Bringt Daten aus älteren Fassungen der App auf den heutigen Stand. */
async function nachziehen() {
  await alteTauscheNachziehen();
  await hakenUmstellen();
  await notizwerteUebernehmen();
}

/* Lange drücken hebt einen Tag an, dann lässt er sich auf einen anderen ziehen.
   Zwei Tage gleichzeitig gedrückt halten legt sie zusammen. */
function verschiebbar(liste, tauschen, zusammenlegen) {
  const zeilen = () => [...liste.children];
  const tagfeld = (i) => zeilen()[i].querySelector('.wann');
  let zug = null, paar = null, sperre = false;
  const loesen = () => {
    if (!paar) return;
    clearTimeout(paar.uhr);
    for (const z of zeilen()) z.classList.remove('gepaart');
    paar = null;
  };
  const ende = () => {
    if (!zug) return;
    clearTimeout(zug.uhr);
    liste.classList.remove('zieht');
    zug.tage?.forEach((t, i) => { tagfeld(i).textContent = t; });
    for (const z of zeilen()) { z.classList.remove('gezogen'); z.style.transform = ''; }
    zug = null;
  };
  const heben = () => {
    zug.an = true;
    zug.tage = zeilen().map((z, i) => tagfeld(i).textContent);
    zug.orte = zeilen().map((z) => ({ oben: z.offsetTop, hoehe: z.offsetHeight }));
    liste.classList.add('zieht');
    zeilen()[zug.von].classList.add('gezogen');
    navigator.vibrate?.(30);
  };
  liste.addEventListener('pointerdown', (e) => {
    const von = zeilen().findIndex((z) => z.contains(e.target));
    sperre = false;
    loesen();
    if (!e.isPrimary && zug && von >= 0 && von !== zug.von && zug.nach === zug.von) {
      const erster = zug.von;
      paar = { finger: { [zug.id]: [zug.x, zug.y], [e.pointerId]: [e.clientX, e.clientY] }, uhr: setTimeout(() => {
        loesen();
        navigator.vibrate?.(30);
        zusammenlegen(Math.min(erster, von), Math.max(erster, von));
      }, 450) };
      ende();
      sperre = true;
      for (const i of [erster, von]) zeilen()[i].classList.add('gepaart');
      return;
    }
    ende();
    if (von < 0 || !e.isPrimary || e.button) return;
    zug = { von, nach: von, x: e.clientX, y: e.clientY, id: e.pointerId, uhr: setTimeout(heben, 450) };
  });
  liste.addEventListener('pointermove', (e) => {
    const f = paar?.finger[e.pointerId];
    if (f && Math.hypot(e.clientX - f[0], e.clientY - f[1]) > 18) loesen();
    if (!zug || e.pointerId !== zug.id) return;
    const dy = e.clientY - zug.y;
    if (!zug.an) { if (Math.hypot(e.clientX - zug.x, dy) > 10) ende(); return; }
    if (!liste.hasPointerCapture(e.pointerId)) liste.setPointerCapture(e.pointerId);
    const o = zug.orte, ich = o[zug.von], letzter = o.at(-1);
    const oben = Math.max(o[0].oben, Math.min(letzter.oben + letzter.hoehe - ich.hoehe, ich.oben + dy)), mitte = oben + ich.hoehe / 2;
    zug.nach = o.findLastIndex((x) => x.oben <= mitte);
    // Die Einheit, mit der getauscht würde, rückt schon einmal an den freien Platz. Das Datum gehört zum Platz.
    zug.tage.forEach((t, i) => { tagfeld(i).textContent = zug.tage[i === zug.von ? zug.nach : i === zug.nach ? zug.von : i]; });
    zeilen().forEach((z, i) => { z.style.transform = i === zug.von ? `translateY(${oben - ich.oben}px)` : i === zug.nach ? `translateY(${ich.oben - o[i].oben}px)` : ''; });
  });
  liste.addEventListener('pointerup', sicher(async () => {
    loesen();
    if (!zug?.an) return ende();
    const { von, nach } = zug;
    sperre = true;
    ende();
    if (von !== nach) await tauschen(von, nach);
  }));
  liste.addEventListener('pointercancel', () => { loesen(); ende(); });
  liste.addEventListener('touchmove', (e) => { if (zug?.an || paar) e.preventDefault(); }, { passive: false }); // sonst blättert die Seite
  liste.addEventListener('contextmenu', (e) => e.preventDefault());
  liste.addEventListener('click', (e) => { if (sperre) { sperre = false; e.stopPropagation(); e.preventDefault(); } }, true);
  return liste;
}

function planLage() {
  const plaene = plaeneMitTausch(), h = heute(), jetzt = aktueller(plaene, h);
  const p = plaene.find((x) => x.name === planWahl.name) || jetzt;
  const w = p && Math.min(planWahl.woche ?? wocheMit(p, h), p.wochen.length - 1);
  return { plaene, h, jetzt, p, w };
}

function tagInhalt(p, t, aenderbar) {
  const alle = teileVon(t), je = laeufeJeTeil(t);
  const woche = () => p.wochen.find((w) => w.tage.includes(t)).tage;
  return [alle.map((x) => {
    const k = p.kraft?.[x.kraft], inhalt = [
      el('h2', { class: 'plantitel' }, x.titel, x.hart && [' ', el('span', { class: 'hart' }, 'hart')]),
      x.km > 0 && el('p', { class: 'gross' }, einheit(ganzeKm(x.km), 'km')),
      je.get(x).map((l) => el('a', { class: 'gelaufen', href: laufZiel(l) }, punkte(l), `${km(l.distanz, 2)} km gelaufen${l.datum === t.datum ? '' : ` am ${kurzTag(l.datum)}`}`, el('span', null, tempo(l) ? pace(tempo(l)) + ' /km' : ''))),
      abhakbar(x) && el('button', { class: 'knopf abhaken' + (erledigt(x) ? '' : ' leise'), 'aria-pressed': String(erledigt(x)), onclick: sicher(() => abhaken(x)) }, erledigt(x) ? '✓ Erledigt' : 'Erledigt'),
      x.statt && el('p', { class: 'hinweis' }, `Verschoben, im Plan steht das am ${kurzTag(x.statt)}`),
      x.schritte?.length > 0 && el('ul', null, x.schritte.map((s) => el('li', null, s))),
      k && [el('h2', null, k.name), zweispaltig(k.uebungen, 'uebungen')],
      x.hinweis && el('p', { class: 'hinweis' }, x.hinweis),
      x.eigen && el('p', { class: 'hinweis' }, 'Selbst erstellt. ', aenderbar && el('button', { class: 'textlink', onclick: () => trainingMenue(p, woche(), x) }, 'Bearbeiten'))];
    return alle.length > 1 ? el('section', { class: 'teil' }, inhalt) : inhalt;
  }), aenderbar && alle.length > 1 && el('p', { class: 'hinweis' }, 'Doppeltraining. ', el('button', { class: 'textlink', onclick: () => trennMenue(p, woche(), t) }, 'Tag trennen'))];
}

function planTagKarte({ p, h, jetzt }) {
  const tage = alleTage(p), { von, bis } = zeitraum(p);
  const tag = planWahl.tag || (p === jetzt ? h : null), t = tage.find((x) => x.datum === tag), morgen = tag === h && tage.find((x) => x.datum > h);
  const heutig = tag === h;
  return [
    el('div', { class: 'kopf' }, el('h1', null, !tag ? 'Plan' : heutig ? 'Heute' : ausIso(tag).toLocaleDateString('de-DE', { weekday: 'long' })),
      tag && el('span', null, heutig ? kurzTag(tag) : `${tag.slice(8)}.${tag.slice(5, 7)}.`),
      !heutig && p === jetzt && el('button', { class: 'knopf leise klein', onclick: () => planZeigen({ tag: null, woche: null }) }, 'Heute')),
    !tag && [el('h2', { class: 'plantitel' }, p.name), el('p', null, `${datum(von)} bis ${datum(bis)}`)],
    t ? tagInhalt(p, t, p === jetzt) : tag && el('p', { class: 'leer' }, h < von ? `Der Plan beginnt am ${datum(von)}.` : 'Heute steht nichts im Plan.'),
    morgen && el('p', { class: 'morgen' }, el('b', null, (ausIso(morgen.datum) - ausIso(h)) / 864e5 < 1.5 ? 'Morgen: ' : 'Danach: '), `${kurzTag(morgen.datum)} ${morgen.titel}`, morgen.km > 0 && `, ${ganzeKm(morgen.km)} km`),
    (p.infos || []).map((i) => el('details', null, el('summary', null, i.titel), zweispaltig(i.zeilen, 'uebungen infos'))),
    el('details', null, el('summary', null, 'Plan entfernen'), el('p', { class: 'hinweis' }, `„${p.name}“ verschwindet aus der App. Deine Läufe bleiben.`),
      el('button', { class: 'knopf leise', onclick: sicher(async () => {
        if (!await frage(`„${p.name}“ entfernen?`, 'Entfernen')) return;
        await speichern((a) => {
          const { [von]: weg, ...tausch } = stand.einst.plantausch || {};
          a.setze('einstellungen', { id: 'plaene', wert: stand.einst.plaene.filter((x) => x.name !== p.name) });
          a.setze('einstellungen', { id: 'plantausch', wert: tausch });
          a.setze('einstellungen', { id: 'planhaken', wert: ohneTage(stand.einst.planhaken, von, bis) });
          a.setze('einstellungen', { id: 'planlaeufe', wert: ohneTage(stand.einst.planlaeufe, von, bis) });
        });
        meldung('Plan entfernt.');
        planZeigen({ name: null, woche: null, tag: null });
      }) }, 'Plan entfernen'))];
}

function planWochenKarte({ p, w, h, jetzt }) {
  const woche = p.wochen[w], tage = woche.tage, von = tage[0].datum, bis = tage.at(-1).datum;
  const knopf = (zu, zeichen, name) => el('button', { 'aria-label': name, disabled: zu < 0 || zu >= p.wochen.length, onclick: () => planZeigen({ woche: zu }) }, zeichen);
  const ist = gelaufenIn(von, bis), verschoben = tage.some((t) => teileVon(t).some((x) => x.statt || (x.eigen && x.tag !== t.datum)));
  const hart = neueHarteFolgen(planRoh(p), p).filter((f) => f.some((d) => d >= von && d <= bis));
  const zeilen = (l) => (p === jetzt ? verschiebbar(l, (a, b) => tageTauschen(p, tage[a].datum, tage[b].datum), (a, b) => tageZusammenlegen(p, tage[a], tage[b])) : l);
  return [
    el('div', { class: 'kopf' }, el('div', { class: 'blaettern' }, knopf(w - 1, '‹', 'Vorige Woche'), el('h1', null, `Woche ${w + 1}`), knopf(w + 1, '›', 'Nächste Woche')),
      el('span', null, [spanne(von, bis), woche.name].filter(Boolean).join(' · ')), planReiter()),
    el('div', { class: 'planzeile' }, el('p', { class: 'hinweis' }, (von <= h ? `${summeKm(ist)} von ${ganzeKm(planKm(tage))} km gelaufen` : `${ganzeKm(planKm(tage))} km geplant`) + (woche.hinweis && !hart.length ? `. ${woche.hinweis}` : ''),
      hart.length > 0 && el('b', { class: 'warnung' }, `. Zwei harte Tage hintereinander: ${hart.map((f) => f.map(wochentag).join(' und ')).join(', ')}`),
      verschoben && [' ', el('button', { class: 'textlink', onclick: sicher(() => tauschZuruecknehmen(p, tage)) }, 'Verschieben zurücknehmen')]),
      p === jetzt && el('button', { class: 'knopf leise klein', onclick: () => trainingMenue(p, tage) }, 'Trainingstag erstellen')),
    zeilen(el('ul', { class: 'planwoche' }, tage.map((t) => {
      const je = laeufeJeTeil(t), kern = (x) => (x.schritte || []).filter((s) => !/^(Ein|Aus)laufen/.test(s)).join(' · ');
      return el('li', null, el('button', { class: 'plantagzeile' + (t.teile ? ' doppelt' : '') + (t.datum === h ? ' heutig' : '') + (t.datum === planWahl.tag ? ' offen' : ''), onclick: () => planZeigen({ tag: t.datum === h && p === jetzt ? null : t.datum }) },
        el('span', { class: 'wann', stil: quer.matches && { 'grid-row': `span ${je.size}` } }, kurzTag(t.datum)),
        // Jede Einheit hat ihre eigene Zeile, damit Kilometer und Haken rechts auf ihrer Höhe stehen.
        [...je].map(([x, l]) => [el('b', null, x.titel, x.hart && [' ', el('span', { class: 'hart' }, 'hart')]),
          quer.matches && el('span', { class: 'kurz' }, kern(x)),
          el('span', { class: 'pkm' }, x.km > 0 && ganzeKm(x.km) + ' km', l.length > 0 && el('span', { class: 'ist' }, `✓ ${summeKm(l)} km`), erledigt(x) && el('span', { class: 'ist' }, '✓ erledigt')),
          !quer.matches && kern(x) && el('span', { class: 'kurz' }, kern(x))])));
    })))];
}

const planReiter = () => el('div', { class: 'reiter' }, [['woche', 'Woche'], ['alte', 'Vergangene Pläne']].map(([id, name]) =>
  el('button', { 'aria-pressed': String(planWahl.reiter === id), onclick: () => planZeigen(id === 'woche' ? { reiter: id, name: null, woche: null, tag: null } : { reiter: id }) }, name)));

function planArchiv({ plaene, jetzt, h }) {
  const andere = plaene.filter((p) => p !== jetzt).map((p) => ({ p, ...zeitraum(p) })).sort((a, b) => b.von.localeCompare(a.von));
  return [
    el('div', { class: 'kopf' }, el('h1', null, 'Vergangene Pläne'), planReiter()),
    andere.length ? el('ul', { class: 'planliste' }, andere.map(({ p, von, bis }) => el('li', null, el('button', { class: 'plantagzeile archiv', onclick: () => planZeigen({ name: p.name, woche: 0, tag: null, reiter: 'woche' }) },
      el('b', null, p.name), el('span', { class: 'kurz' }, `${datum(von)} bis ${datum(bis)}, ${p.wochen.length} Wochen${von > h ? ', kommt noch' : ''}`),
      el('span', { class: 'pkm' }, `${ganzeKm(planKm(alleTage(p)))} km`, el('span', { class: 'ist' }, `✓ ${summeKm(gelaufenIn(von, bis))} km`))))))
      : el('p', { class: 'leer' }, 'Noch keine vergangenen Pläne.', jetzt && ` Der aktuelle Plan wandert nach dem ${datum(zeitraum(jetzt).bis)} von selbst hierher.`),
    el('div', null, planLader('leise', 'Plan laden'))];
}

function planTeile() {
  const lage = planLage(), { p } = lage, archiv = planWahl.reiter === 'alte';
  const { von, bis } = p ? zeitraum(p) : {};
  return [
    rolle(2, { class: 'blatt b-tag plantag' }, p ? planTagKarte(lage) : [el('div', { class: 'kopf' }, el('h1', null, 'Heute'), el('span', null, kurzTag(lage.h))),
      el('p', { class: 'leer' }, lage.plaene.length ? 'Gerade läuft kein Plan.' : 'Noch kein Trainingsplan. Lade eine Plan-Datei, dann siehst du hier, was heute ansteht.')]),
    el('div', { class: 'blatt b-woche' }, archiv ? planArchiv(lage) : p ? planWochenKarte(lage)
      : [el('div', { class: 'kopf' }, el('h1', null, 'Trainingsplan'), planReiter()), el('div', null, planLader('', 'Plan laden'))]),
    p && quer.matches && el('div', { class: 'band' }, el('div', { class: 'platz huegelplatz', id: 'platz-plan' }),
      el('div', { class: 'zahlen' }, zahl('Geplant', einheit(ganzeKm(planKm(alleTage(p))), 'km')), zahl('Gelaufen', einheit(summeKm(gelaufenIn(von, bis)), 'km')), zahl('Wochen', String(p.wochen.length))))];
}

function ansichtPlan() { return planTeile(); }

function fuellePlan() {
  const platz = document.getElementById('platz-plan');
  if (!platz) return;
  const { p, w, h, jetzt } = planLage(), karte = document.querySelector('.b-tag');
  const links = karte.offsetLeft + karte.offsetWidth + 4, rechts = 14;
  const schritt = Math.max(46, (platz.clientWidth - links - rechts) / p.wochen.length);
  platz.replaceChildren(el('div', { class: 'dkopf' }, el('h2', null, 'Plan-Kilometer pro Woche')),
    huegel({ titel: 'Plan-Kilometer pro Woche', hoehe: platz.clientHeight, links, rechts, schritt,
      werte: p.wochen.map((x, i) => ({ wert: planKm(x.tage), name: (schritt < 80 ? 'W ' : 'Woche ') + (i + 1) })), jetzt: p === jetzt ? wocheMit(p, h) : -1, gewaehlt: w,
      waehle: (i) => planZeigen({ woche: i, reiter: 'woche' }) }));
}

/* ---------- Form ---------- */

/* Tempotraining laut Plan zählt nicht als lockerer Lauf, auch wenn keine Notiz dabeisteht. */
const formLaeufe = () => {
  const hart = new Set(plaeneMitTausch().flatMap(alleTage).filter((t) => teileVon(t).some((x) => x.hart && !/lang/i.test(x.titel) && (!t.teile || x.km > 0))).map((t) => t.datum));
  return st.lockereLaeufe(stand.gesamt, (l) => hart.has(planTag(l)));
};
const formText = (x) => `${datum(x.datum)}: ${km(x.lauf.distanz)} km in ${pace(tempo(x.lauf))} /km bei Puls ${pulsVon(x.lauf)}`;

const TEMPOARTEN = { schwelle: 'Schwelle', intervalle: 'Intervalle', test: '5-km-Test' };
const ergebnis = (e) => e.zeit || e.pace;
const ergebnisText = (e) => (e.zeit ? einheit(dauer(e.zeit), 'min') : einheit(pace(e.pace), '/km'));
function abstand(e, davor) {
  const s = Math.round(ergebnis(davor)) - Math.round(ergebnis(e)), n = Math.abs(s);
  return { n, text: n < 60 ? `${n} s` : `${dauer(n)} min`, wort: s > 0 ? 'schneller' : 'langsamer' };
}
function vergleich(e, davor) {
  const { n, text, wort } = abstand(e, davor);
  return `${n ? `${text} ${wort} als` : 'gleich schnell wie'} am ${datumKurz(davor.datum)}`;
}

/* Was auf der Seite gewählt ist. Ein Lauf steht in der Mitte, egal in welchem Diagramm er angetippt wurde; null = der neueste. */
const formWahl = { lauf: null, art: null, offen: new Set() };

/* Alles für die Seite: lockere Läufe, Tempoeinheiten und der Lauf in der Mitte */
function formDaten() {
  const locker = formLaeufe(), tempo = st.tempoEinheiten(stand.laeufe);
  // Im Hochformat gibt es nur das Diagramm der lockeren Läufe.
  const alle = [...locker, ...(quer.matches ? tempo : [])].sort((a, b) => a.datum.localeCompare(b.datum)), wahl = alle.find((x) => x.lauf === formWahl.lauf) || alle.at(-1);
  return { locker, tempo, wahl, art: tempo.some((e) => e.art === formWahl.art) ? formWahl.art : wahl?.art || tempo.at(-1)?.art };
}

const formLauf = (x) => [
  el('div', { class: 'kopf' }, el('h2', null, datumLang(x.datum)), el('a', { class: 'textknopf', href: laufZiel(x.lauf) }, 'Lauf öffnen')),
  el('div', { class: 'zahlen' }, x.art
    ? [zahl('Einheit', x.zeit ? TEMPOARTEN.test : x.name), zahl(x.zeit ? 'Zeit' : 'Tempo', ergebnisText(x)),
      x.davor && [zahl(`Davor am ${datumKurz(x.davor.datum)}`, ergebnisText(x.davor)), zahl('Unterschied', abstand(x, x.davor).n ? einheit(abstand(x, x.davor).text, abstand(x, x.davor).wort) : 'keiner')],
      x.lauf.pulsMax && zahl('Puls max.', einheit(Math.round(x.lauf.pulsMax), 'bpm'))]
    : [zahl('Strecke', einheit(km(x.lauf.distanz), 'km')), zahl('Pace', einheit(pace(tempo(x.lauf)), '/km')), zahl('Puls', einheit(pulsVon(x.lauf), 'bpm')), zahl(`Bei Puls ${st.FORMPULS}`, einheit(pace(x.form), '/km'))]),
  el('p', { class: 'hinweis' }, punkte(x.lauf), ' ', schuhText(x.lauf), notizVon(x.lauf) && `, ${notizVon(x.lauf)}`)];

/* Der Lauf kommt in die Mitte, im anderen Diagramm verschwindet die Auswahl. */
function zeigeFormLauf(x, anderes) {
  formWahl.lauf = x.lauf;
  document.getElementById('formlauf').replaceChildren(...formLauf(x).flat());
  document.querySelectorAll(`#${anderes} :is(.gewaehlt, .gleich)`).forEach((g) => g.classList.remove('gewaehlt', 'gleich'));
}

/* Die neueste Einheit, die es schon einmal gab, gegen das erste Mal. Ohne Wiederholung steht nur die neueste da. */
function tempoZeile(art, tempo) {
  const e = tempo.findLast((x) => x.art === art && x.erste) || tempo.findLast((x) => x.art === art);
  return e && el('li', null, el('div', { class: 'zeile' }, el('b', null, TEMPOARTEN[art]), el('b', { class: 'km' }, ergebnisText(e))),
    el('div', { class: 'zeile unten' }, el('span', null, `${e.art === 'test' ? '' : e.name + ', '}${datumKurz(e.datum)}`),
      el('span', { class: e.erste && ergebnis(e) < ergebnis(e.erste) ? 'schneller' : null }, e.erste ? vergleich(e, e.erste) : 'noch kein Vergleich')));
}

/* Aufklappen, das beim Neuzeichnen offen bleibt */
const klappe = (name, ...teile) => el('details', { open: formWahl.offen.has(name), ontoggle: (e) => formWahl.offen[e.target.open ? 'add' : 'delete'](name) }, el('summary', null, name), teile);
const formListe = (liste, spalten) => el('ul', { class: 'liste formliste' }, [...liste].reverse().map((x) => el('li', null, el('a', { class: 'zeile', href: laufZiel(x.lauf) }, el('span', null, punkte(x.lauf), ' ', datumKurz(x.datum)), spalten(x)))));

function formTeile() {
  const { locker: l, tempo: t, wahl } = formDaten(), genug = l.length >= 10;
  const neu = genug && st.mitte(l.slice(-5).map((x) => x.form)), alt = genug && st.mitte(l.slice(-10, -5).map((x) => x.form)), diff = Math.round(alt) - Math.round(neu);
  // Einzelne Läufe streuen um etwa 20 Sekunden, darunter ist ein Unterschied nicht zu deuten.
  const urteil = Math.abs(diff) < 20 ? 'Etwa gleich geblieben' : diff > 0 ? 'Schneller geworden' : 'Langsamer geworden';
  return [
    rolle(3, { class: 'blatt b-tag plantag' }, el('div', { class: 'kopf' }, el('h1', null, 'Form')),
      el('h2', null, 'Lockere Läufe'),
      genug ? [el('p', { class: 'gross' }, einheit(pace(neu), '/km'), el('small', null, ` bei Puls ${st.FORMPULS}`)), el('p', { class: 'urteil' }, urteil),
        el('p', { class: 'hinweis' }, `Letzte 5 Läufe, die 5 davor ${pace(alt)} /km.`, Math.abs(diff) < 20 && diff !== 0 && ` ${Math.abs(diff)} Sekunden Unterschied können Zufall sein.`)]
        : el('p', { class: 'hinweis' }, `Dafür braucht es mindestens 10 lockere Läufe mit Puls. Bisher sind es ${l.length}.`),
      el('h2', null, 'Tempotraining'),
      t.length ? el('ul', { class: 'liste arten' }, Object.keys(TEMPOARTEN).map((art) => tempoZeile(art, t)))
        : el('p', { class: 'hinweis' }, 'Schreib die Einheit in die Notiz eines Laufs, zum Beispiel „3× 8 min @ 4:10“. Beim nächsten Mal siehst du hier, ob du schneller geworden bist.'),
      l.length > 0 && klappe(`Lockere Läufe (${l.length})`, formListe(l, (x) => [el('span', null, `${pace(tempo(x.lauf))} bei ${pulsVon(x.lauf)}`), el('b', null, pace(x.form))])),
      t.length > 0 && klappe(`Tempoeinheiten (${t.length})`, formListe(t, (x) => [el('span', null, x.name), el('b', null, x.zeit ? dauer(x.zeit) : pace(x.pace))])),
      klappe('So wird gerechnet',
        el('p', { class: 'hinweis' }, `Jeder lockere Lauf wird auf Puls ${st.FORMPULS} umgerechnet. Läufst du bei gleichem Puls schneller, wirst du fitter. Hitze, Kälte, Hügel, Schnee und müde Beine verschieben einzelne Läufe, deshalb zählt nur die Richtung über Wochen.`),
        el('p', { class: 'hinweis' }, 'Nicht dabei sind Läufe unter 5 km, mit Puls über 160, langsamer als 7:15 /km und alles, was nach Notiz oder Plan Tempotraining war.'),
        el('p', { class: 'hinweis' }, 'Das Tempotraining liest die App aus deinen Notizen, zum Beispiel „3× 8 min @ 4:10 (4:07)“, „5× 1000 m @ 3:55“, „20 min 4:12“ oder „5 km 19:23“. In Klammern steht, was du wirklich gelaufen bist, das zählt. Ab 6 Minuten am Stück ist es Schwelle, darunter sind es Intervalle. Langsamer als 4:40 /km zählt nicht.'),
        el('p', { class: 'hinweis' }, `Verglichen wird immer dieselbe Einheit, oben mit dem ersten Mal${quer.matches ? ', beim Antippen im Diagramm mit dem Mal davor' : ''}.`))),
    el('div', { class: 'blatt b-woche b-form' }, el('div', { class: 'kopf' }, el('h1', null, 'Lockere Läufe'), el('span', null, 'Weiter oben ist besser')), el('div', { class: 'platz', id: 'platz-wolke' })),
    // Steht im Querformat in der Bildschirmmitte: Hier darf nichts seitlich scrollen, damit man die Seite wechseln kann.
    wahl && el('div', { class: 'blatt b-formlauf', id: 'formlauf', 'aria-live': 'polite' }, formLauf(wahl)),
    t.length > 0 && quer.matches && el('div', { class: 'band' }, el('div', { class: 'platz huegelplatz', id: 'platz-tempo' }))];
}

function ansichtForm() { requestAnimationFrame(fuelleForm); return formTeile(); }

function fuelleForm() {
  const platz = document.getElementById('platz-wolke'), { locker: l, wahl } = formDaten();
  if (!platz) return;
  fuelleTempo();
  if (l.length < 2) { platz.replaceChildren(el('p', { class: 'leer' }, 'Noch zu wenige lockere Läufe mit Puls.')); return; }
  const tag = (iso) => Math.round(ausIso(iso).getTime() / 864e5), p = l.map((x) => ({ x: tag(x.datum), y: x.form, farbe: schuhFarbe(schuheVon(x.lauf)[0]), name: formText(x) }));
  // Wo wochenlang kein Lauf liegt, gibt es auch keine Linie.
  const kurve = [], stelle = (x) => kurve.push({ x, y: p.find((q) => q.x >= x).x - p.findLast((q) => q.x <= x).x <= 45 ? st.glaette(p, x) : null });
  for (let x = p[0].x; x < p.at(-1).x; x += 3) stelle(x);
  stelle(p.at(-1).x);
  const monate = st.monate(stand.laeufe, heute()).filter((m) => m.ab > l[0].datum).map((m) => [tag(m.ab), monatKurz(m.ab)]);
  platz.replaceChildren(wolke({ titel: `Tempo bei Puls ${st.FORMPULS} über die Zeit`, punkte: p, linie: kurve, achseX: monate, achseY: pace, breite: platz.clientWidth, hoehe: quer.matches ? platz.clientHeight : 300,
    proTag: (platz.clientWidth - 46) / 30.4 / (quer.matches ? 6 : 4), gewaehlt: l.findIndex((x) => x.lauf === wahl.lauf), waehle: (i) => zeigeFormLauf(l[i], 'platz-tempo') }));
}

/* Tempotraining als Hügel, ein Gipfel je Einheit: je schneller, desto höher */
function fuelleTempo() {
  const platz = document.getElementById('platz-tempo');
  if (!platz) return;
  const { tempo: alle, wahl, art } = formDaten(), t = alle.filter((e) => e.art === art), e = t.map(ergebnis), langsam = Math.max(...e) + Math.max(6, (Math.max(...e) - Math.min(...e)) * 0.4);
  const karte = document.querySelector('.formseite .b-tag'), links = karte.offsetLeft + karte.offsetWidth + 4, rechts = 14, frei = platz.clientWidth - links - rechts;
  const genau = el('span', { class: 'genau', 'aria-live': 'polite' }, 'Höher ist schneller');
  const arten = Object.keys(TEMPOARTEN).filter((a) => alle.some((x) => x.art === a));
  platz.replaceChildren(el('div', { class: 'dkopf' }, el('h2', null, 'Tempotraining'), genau),
    ...(arten.length < 2 ? [] : [el('div', { class: 'reiter' }, arten.map((a) => el('button', { 'aria-pressed': String(a === art), onclick: () => { formWahl.art = a; fuelleTempo(); } }, TEMPOARTEN[a])))]),
    huegel({ titel: 'Tempotraining: ' + TEMPOARTEN[art], hoehe: platz.clientHeight, links, rechts, gewaehlt: t.findIndex((x) => x.lauf === wahl.lauf),
      schritt: Math.max(Math.max(...t.map((x) => x.name.length)) * 7.5 + 14, 84, frei / Math.min(10, t.length)),
      werte: t.map((x) => ({ wert: langsam - ergebnis(x), name: x.name, zeile: datumKurz(x.datum), gruppe: x.name })), zeige: (i) => (t[i].zeit ? dauer : pace)(ergebnis(t[i])),
      waehle: (i) => {
        const n = t.filter((x) => x.name === t[i].name).length;
        genau.textContent = n > 1 ? `${t[i].name}: ${n} Mal, alle markiert` : 'Höher ist schneller';
        zeigeFormLauf(t[i], 'platz-wolke');
      } }));
}

/* ---------- Designs ---------- */

const DESIGNS = { morgen: 'Morgen', nacht: 'Nacht', abend: 'Abend', winter: 'Winter', kueste: 'Küste', wald: 'Wald' };

/* Kleines Abbild der App, liegt im Menü über dem Hintergrundbild des Designs */
const vorschau = (id) => svg('svg', { viewBox: '0 0 392 212', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' },
  svg('linearGradient', { id: 'hang-' + id, x1: 0, y1: 0, x2: 0, y2: 1 }, svg('stop', { offset: 0, 'stop-color': 'var(--hang-oben)' }), svg('stop', { offset: 1, 'stop-color': 'var(--hang-unten)' })),
  svg('path', { fill: `url(#hang-${id})`, d: 'M-40 186C-3 186 -3 178 34 178C76 178 76 158 118 158C160 158 160 190 202 190C249 190 249 144 296 144C359 144 359 176 422 176V212H-40Z' }),
  [[34, 178], [118, 158], [202, 190], [296, 144]].map(([cx, cy]) => svg('circle', { cx, cy, r: 5, fill: 'var(--gipfel)' })),
  svg('rect', { x: 18, y: 16, width: 110, height: 112, rx: 13, fill: 'var(--blatt-dicht)' }),
  svg('rect', { x: 31, y: 29, width: 44, height: 9, rx: 4.5, fill: 'var(--text)' }), svg('rect', { x: 88, y: 26, width: 28, height: 15, rx: 6, fill: 'var(--akzent)' }),
  FARBEN.slice(0, 3).map((ton, i) => [svg('circle', { cx: 37, cy: 60 + i * 22, r: 6, fill: imDesign(ton) }), svg('rect', { x: 51, y: 56 + i * 22, width: [62, 48, 56][i], height: 8, rx: 4, fill: 'var(--text)', 'fill-opacity': 0.32 })]));

function designMenue() {
  const knoepfe = Object.entries(DESIGNS).map(([id, name]) => el('button', { onclick: sicher(async () => {
    zeigeDesign(id);
    markiere();
    await db.aendern((a) => a.setze('einstellungen', { id: 'design', wert: id }));
    stand.einst.design = id;
  }) }, el('span', { class: 'bild', 'data-design': id }, vorschau(id)), name));
  const markiere = () => knoepfe.forEach((k, i) => k.setAttribute('aria-pressed', String(Object.keys(DESIGNS)[i] === document.documentElement.dataset.design)));
  markiere();
  const d = el('dialog', { class: 'designwahl', 'aria-label': 'Design', onclose: () => d.remove(), onclick: (e) => { if (e.target === d) d.close(); } }, // auch ein Tipp daneben schließt
    el('div', null, el('div', { class: 'kopf' }, el('h2', null, 'Design'), el('button', { class: 'knopf klein', onclick: () => d.close() }, 'Fertig')), el('div', { class: 'designs' }, knoepfe)));
  document.body.append(d);
  d.showModal();
}

/* Ein Tipp auf die Sonne oder den Mond im Hintergrund öffnet das Menü. Als eigenes Element darüber würde sie das Wischen stören. */
document.addEventListener('click', (e) => {
  if (!inhalt.classList.contains('seiten') || e.target.closest('.blatt, .reiter, dialog')) return;
  const [x, y, r] = getComputedStyle(document.documentElement).getPropertyValue('--sonne').trim().split(/\s+/).map(Number);
  const f = Math.max(innerWidth / 1333, innerHeight / 728); // so groß steht das Bild auf dem Schirm, unten in der Mitte
  if (Math.hypot(e.clientX - innerWidth / 2 - (x - 666.5) * f, e.clientY - innerHeight - (y - 728) * f) > Math.max(40, r * f)) return;
  if (document.elementsFromPoint(e.clientX, e.clientY).some((t) => t.matches('.huegelplatz path, .gipfel text, .gipfel circle'))) return; // Hügel oder Zahl davor: Der Monat ist gemeint.
  e.stopPropagation();
  designMenue();
}, true);

/* ---------- Seiten zum Wischen ---------- */

const SEITEN = [['#/laeufe', 'Läufe'], ['#/plan', 'Plan'], ['#/form', 'Form']];

let seite = 0;
const blaettern = (zu) => (e) => {
  e.preventDefault();
  inhalt.scrollTo({ left: zu * inhalt.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
};

function ansichtSeiten() {
  return [el('section', { class: 'uebersicht', 'aria-label': 'Läufe' }, ansichtUebersicht()), el('section', { class: 'uebersicht planseite', 'aria-label': 'Trainingsplan' }, planTeile()),
    el('section', { class: 'uebersicht planseite formseite', 'aria-label': 'Form' }, formTeile()),
    el('div', { class: 'punkte' }, SEITEN.map(([, name], i) => el('button', { 'aria-label': name, onclick: blaettern(i) })))];
}

function zeigeSeite() {
  document.querySelectorAll('.punkte button').forEach((b, i) => { if (i === seite) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}

inhalt.addEventListener('scroll', () => {
  if (!inhalt.classList.contains('seiten')) return;
  const neu = Math.round(inhalt.scrollLeft / inhalt.clientWidth);
  if (neu === seite) return;
  seite = neu;
  history.replaceState(null, '', SEITEN[seite][0]); // damit „Zurück“ wieder auf dieser Seite landet
  herkunft = SEITEN[seite];
  zeigeSeite();
}, { passive: true });

/* ---------- Wischen im Hochformat ---------- */

/* Hier ist jede Seite unterschiedlich lang und scrollt für sich, deshalb schiebt der Finger die Seite selbst zur Nachbarin. */
const HOCHSEITEN = ['laeufe', 'statistik', 'form', 'schuhe', 'plan', 'daten']; // wie im Menü unten, Form gehört zur Statistik
const ruhig = matchMedia('(prefers-reduced-motion: reduce)');
let wisch = null, einflug = 0; // einflug: 1 kommt von rechts, -1 von links
const nachbar = (richtung) => HOCHSEITEN[HOCHSEITEN.indexOf(location.hash.split('/')[1] || 'laeufe') + richtung];

function wischEnde(e) {
  if (!wisch) return;
  const { an, dx, zeit } = wisch, richtung = dx < 0 ? 1 : -1, ziel = nachbar(richtung), von = inhalt.style.transform;
  wisch = null;
  if (!an) return;
  const flott = Math.abs(dx) / (e.timeStamp - zeit) > 0.3;
  if (e.type !== 'touchend' || !ziel || Math.abs(dx) < (flott ? 40 : innerWidth * 0.3)) {
    inhalt.style.transform = '';
    if (!ruhig.matches) inhalt.animate([{ transform: von }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
    return;
  }
  einflug = richtung;
  const weiter = () => location.replace('#/' + ziel); // wie im Querformat: „Zurück“ geht nicht jeden Wisch einzeln durch
  if (ruhig.matches) { weiter(); return; }
  inhalt.style.transform = `translateX(${-richtung * 100}vw)`;
  inhalt.animate([{ transform: von }, { transform: inhalt.style.transform }], { duration: 130, easing: 'ease-in' }).onfinish = weiter;
}

inhalt.addEventListener('touchstart', (e) => {
  if (e.touches.length > 1) { wischEnde(e); return; }
  if (quer.matches || einflug || !inhalt.classList.contains('wischbar') || e.target.closest('input, textarea, select')) return;
  const { clientX: x, clientY: y } = e.touches[0];
  wisch = { x, y, dx: 0, zeit: e.timeStamp, an: false, diagramm: e.target.closest('.wisch') };
}, { passive: true });
inhalt.addEventListener('touchmove', (e) => {
  if (!wisch) return;
  const { clientX, clientY } = e.touches[0], dx = clientX - wisch.x, dy = clientY - wisch.y, d = wisch.diagramm;
  if (!wisch.an) {
    if (Math.hypot(dx, dy) < 8) return;
    // Ein Diagramm scrollt erst selbst bis zum Ende, und ein angehobener Tag im Plan geht vor.
    const besetzt = d && (dx > 0 ? d.scrollLeft > 1 : d.scrollLeft < d.scrollWidth - d.clientWidth - 1);
    if (Math.abs(dx) <= Math.abs(dy) || besetzt || document.querySelector('.gezogen, .gepaart')) { wisch = null; return; }
    wisch.an = true;
  }
  if (e.cancelable) e.preventDefault(); // geht nicht, solange die Seite vom Scrollen noch nachläuft
  wisch.dx = dx;
  inhalt.style.transform = `translateX(${nachbar(dx < 0 ? 1 : -1) ? dx : dx / 5}px)`;
}, { passive: false });
inhalt.addEventListener('touchend', wischEnde);
inhalt.addEventListener('touchcancel', wischEnde);

/* ---------- Navigation ---------- */

const ANSICHTEN = {
  laeufe: [ansichtLaeufe, 'laeufe'], suche: [ansichtSuche, 'laeufe'], lauf: [ansichtLauf, 'laeufe'], gesamt: [ansichtGesamt, 'laeufe'], neu: [() => ansichtFormular(), 'laeufe'], bearbeiten: [ansichtFormular, 'laeufe'],
  statistik: [ansichtStatistik, 'statistik'], strecke: [ansichtStrecke, 'statistik'], schuhe: [ansichtSchuhe, 'schuhe'], schuh: [ansichtSchuhFormular, 'schuhe'],
  form: [ansichtForm, 'statistik'], plan: [ansichtPlan, 'plan'], daten: [ansichtDaten, 'daten'], pruefen: [ansichtPruefen, 'daten']
};

const HAUPTSEITEN = ['laeufe', 'statistik', 'schuhe', 'plan', 'form'];
let lauf = 0, gezeichnetAm = '';
async function zeichne(nachOben = true) {
  const dieser = ++lauf;
  const [, name = '', wert] = location.hash.split('/');
  const [ansicht, reiter] = ANSICHTEN[name] || ANSICHTEN.laeufe;
  const alles = quer.matches && !wert && [ansichtLaeufe, ansichtStatistik, ansichtSchuhe, ansichtPlan, ansichtForm].includes(ansicht);
  const teile = alles ? ansichtSeiten() : await ansicht(wert && decodeURIComponent(wert));
  if (dieser !== lauf) return; // inzwischen wurde weitergeblättert
  if (alles || ansicht === ansichtSchuhe) schuhListe = alles ? '#/schuhe' : '#/schuhe/alle';
  if (name === 'strecke') herkunft = [location.hash, 'Läufe nach Strecke'];
  else if (name === 'laeufe' && wert) herkunft = [location.hash, schuhName(wert) || 'Läufe ohne Schuh'];
  else if (ansicht === ansichtPlan) herkunft = SEITEN[1];
  else if (ansicht === ansichtForm) herkunft = SEITEN[2];
  else if (ansicht === ansichtLaeufe || alles) herkunft = ['#/laeufe', 'Läufe'];
  const vorher = [...gescrollt];
  gezeichnetAm = heute();
  inhalt.classList.toggle('seiten', alles);
  inhalt.classList.toggle('wischbar', !alles && !wert && HOCHSEITEN.includes(name || 'laeufe'));
  inhalt.replaceChildren(...[teile].flat(Infinity).filter(Boolean));
  inhalt.style.transform = '';
  if (einflug && !ruhig.matches) inhalt.animate([{ transform: `translateX(${einflug * 100}vw)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2, .7, .3, 1)' });
  einflug = 0;
  if (alles) {
    seite = ansicht === ansichtForm ? 2 : ansicht === ansichtPlan ? 1 : 0;
    inhalt.scrollLeft = seite * inhalt.clientWidth;
    zeigeSeite();
    fuelleUebersicht();
    fuellePlan();
    fuelleForm();
    document.querySelectorAll('.rolle').forEach((r, i) => { r.scrollTop = vorher[i] || 0; });
  }
  for (const a of document.querySelectorAll('#menue a')) {
    if (a.dataset.fuer.split(' ').includes(reiter)) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (nachOben) window.scrollTo(0, 0);
}

// Beim Drehen nur die Übersichten neu zeichnen, damit angefangene Eingaben erhalten bleiben.
quer.addEventListener('change', sicher(async () => {
  const name = location.hash.split('/')[1] || 'laeufe';
  if (HAUPTSEITEN.includes(name)) await zeichne();
}));
// Am nächsten Tag stimmt „Heute“ sonst nicht mehr, wenn Android die App nur aus dem Hintergrund holt.
document.addEventListener('visibilitychange', sicher(async () => {
  const name = location.hash.split('/')[1] || 'laeufe';
  if (document.visibilityState !== 'visible') return;
  planAbgleich();
  if (gezeichnetAm !== heute() && HAUPTSEITEN.includes(name)) { planWahl.tag = planWahl.woche = null; await zeichne(false); }
}));
let groesse = 0;
window.addEventListener('resize', () => {
  clearTimeout(groesse);
  groesse = setTimeout(() => { if (inhalt.classList.contains('seiten') && quer.matches) { fuelleUebersicht(); fuellePlan(); fuelleForm(); } }, 150);
});
window.addEventListener('hashchange', sicher(() => zeichne()));
try {
  await laden();
  await nachziehen();
  await zeichne();
  planAbgleich();
} catch (e) {
  console.error(e);
  inhalt.replaceChildren(el('p', { class: 'leer' }, 'Der Speicher des Browsers ist nicht erreichbar. Im privaten Modus funktioniert die App nicht.'));
}

/* Neue Fassung von selbst laden: beim Start und immer, wenn die App wieder in den Vordergrund kommt.
   Bei offenen Eingaben wartet das bis zum nächsten Seitenwechsel. */
const sw = navigator.serviceWorker;
if (sw) {
  let veraltet = false;
  const hatteFassung = !!sw.controller;
  const beiEingabe = () => ['neu', 'bearbeiten', 'suche', 'schuh', 'daten', 'pruefen'].includes(location.hash.split('/')[1]) || document.querySelector('dialog[open]');
  const auffrischen = () => { if (veraltet && !beiEingabe()) location.reload(); };
  sw.addEventListener('controllerchange', () => { veraltet = hatteFassung; auffrischen(); });
  window.addEventListener('hashchange', auffrischen);
  sw.register('sw.js').then((r) => {
    const nachsehen = () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); }; // ohne Netz bleibt die Fassung, wie sie ist
    nachsehen();
    document.addEventListener('visibilitychange', nachsehen);
  }).catch((e) => console.warn('Offline-Modus nicht verfügbar:', e));
}
