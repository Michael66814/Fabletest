/* Diagramme als SVG. Antippen oder Überfahren zeigt den genauen Wert in der Zeile darüber. */
import { el, svg } from './ui.js';

const LINKS = 34, RECHTS = 6, OBEN = 10, UNTEN = 22;

function rahmen(titel, inhalt, ablesen, start) {
  const zeile = el('p', { class: 'ablesen', 'aria-live': 'polite' });
  const zeige = (i) => {
    const [wert, was] = ablesen(i);
    zeile.replaceChildren(el('strong', null, wert), ' ', was);
  };
  zeige(start);
  return { zeige, figur: el('figure', { class: 'diagramm' }, el('figcaption', null, titel), zeile, inhalt) };
}

/* Waagerecht wischbarer Bereich, der am rechten Ende (heute) beginnt. Liegt `stelle` dann nicht im Bild, kommt sie in die Mitte;
   links sind `verdeckt` Pixel nicht zu sehen. */
function wischen(titel, bild, stelle = Infinity, verdeckt = 0) {
  const w = el('div', { class: 'wisch', tabindex: 0, role: 'group', 'aria-label': titel + ', zur Seite wischen für ältere Werte' }, bild);
  requestAnimationFrame(() => { w.scrollLeft = stelle < w.scrollWidth - w.clientWidth + verdeckt + 20 ? stelle - (verdeckt + w.clientWidth) / 2 : w.scrollWidth; });
  return w;
}

const text = (klasse, x, y, inhalt) => svg('text', { class: klasse, x, y, 'text-anchor': 'middle' }, inhalt);

/* werte: [{wert, name}], neuester zuletzt. waehle(i) wird beim Antippen aufgerufen. */
export function saeulen({ titel, werte, hoehe: H, schritt = 27, waehle }) {
  const RAND = 16, B = RAND + werte.length * schritt + 5, UNTEN_S = 20, OBEN_S = 18;
  const max = Math.max(...werte.map((w) => w.wert), 1);
  const g = svg('svg', { width: B, height: H, viewBox: `0 0 ${B} ${H}`, role: 'img', 'aria-label': titel });
  const gruppen = werte.map(({ wert, name }, i) => {
    const h = wert ? Math.max(3, wert / max * (H - UNTEN_S - OBEN_S)) : 0;
    const x = RAND + i * schritt, mitte = x + schritt / 2, u = H - UNTEN_S;
    return svg('g', { class: 'saeule' + (i === werte.length - 1 ? ' jetzt' : ''), onclick: () => {
      gruppen.forEach((a, j) => a.classList.toggle('gewaehlt', i === j));
      waehle(i);
    } }, svg('rect', { class: 'treffer', x, y: 0, width: schritt, height: H }),
    h > 0 && svg('rect', { class: 'balken', x: x + 4, y: u - h, width: schritt - 8, height: h, rx: Math.min(6, h / 2) }),
    text('wert', mitte, u - h - 5, wert ? String(Math.round(wert)) : '–'), name && text('name', mitte, H - 4, name));
  });
  g.append(...gruppen);
  return wischen(titel, g);
}

/* Dieselben Werte als Hügelkette. `links` und `rechts` sind Ränder, in denen der Hang nur ausläuft.
   werte: [{wert, name, zeile, gruppe}], zeile = zweite Zeile unter dem Namen; Gipfel derselben Gruppe leuchten zusammen auf */
export function huegel({ titel, werte, hoehe: H, schritt, links, rechts, waehle, jetzt = werte.length - 1, gewaehlt = -1, zeige }) {
  const zwei = werte.some((w) => w.zeile), B = links + werte.length * schritt + rechts, fuss = H - (zwei ? 54 : 36);
  const max = Math.max(...werte.map((w) => w.wert), 1), hub = Math.max(40, H - (zwei ? 136 : 128));
  const p = werte.map((w, i) => [links + (i + 0.5) * schritt, fuss - w.wert / max * hub]);
  const linie = [[-schritt, fuss - 6], ...(links > schritt ? [[links - schritt / 2, fuss - 6]] : []), ...p, [B + schritt / 2, fuss - hub * 0.35]];
  let d = `M${linie[0]}`;
  for (let i = 1; i < linie.length; i++) {
    const [a, b] = [linie[i - 1], linie[i]], m = (a[0] + b[0]) / 2;
    d += `C${m} ${a[1]} ${m} ${b[1]} ${b}`;
  }
  const g = svg('svg', { width: B, height: H, viewBox: `0 0 ${B} ${H}`, role: 'img', 'aria-label': titel },
    svg('defs', null, svg('linearGradient', { id: 'hang', x1: 0, y1: 0, x2: 0, y2: 1 },
      svg('stop', { offset: 0, 'stop-color': 'var(--hang-oben)' }), svg('stop', { offset: 1, 'stop-color': 'var(--hang-unten)' }))),
    svg('path', { d: `${d}V${H}H${-schritt}Z`, fill: 'url(#hang)' }));
  const markiere = (i) => gruppen.forEach((a, j) => {
    a.classList.toggle('gewaehlt', i === j);
    a.classList.toggle('gleich', i !== j && !!werte[i]?.gruppe && werte[i].gruppe === werte[j].gruppe);
  });
  const gruppen = werte.map(({ wert, name, zeile }, i) => svg('g', { class: 'gipfel' + (i === jetzt ? ' jetzt' : ''), onclick: () => { markiere(i); waehle(i); } },
    svg('rect', { class: 'treffer', x: links + i * schritt, y: fuss - hub - 28, width: schritt, height: H - fuss + hub + 28 }),
    svg('circle', { cx: p[i][0], cy: p[i][1], r: i === jetzt ? 6 : 3.5 }),
    text('wert', p[i][0], p[i][1] - 11, zeige ? zeige(i) : String(Math.round(wert))),
    text('name', p[i][0], H - (zwei ? 28 : 11), name), zwei && text('name zweite', p[i][0], H - 11, zeile)));
  markiere(gewaehlt);
  g.append(...gruppen);
  const w = wischen(titel, g, p[gewaehlt]?.[0], links);
  // Links liegt die Laufliste über den Hügeln: Dort keine Zahlen durchscheinen lassen.
  const blende = () => gruppen.forEach((a, i) => a.classList.toggle('verdeckt', p[i][0] - w.scrollLeft < links + (zwei ? schritt * 0.45 : 12)));
  w.addEventListener('scroll', blende);
  requestAnimationFrame(blende);
  return w;
}

/* Jeder Lauf als Punkt: Zeile = Monat, Spalte = Tag, Fläche = Distanz. 12 Monate sind zu sehen, ältere
   erscheinen beim Hochscrollen. `zurueck` = so viele Monate ist schon hochgescrollt; `gescrollt` meldet
   diese Zahl. monate: [{ab, name, distanz}], heute als letzter; punkte: [{datum, distanz, farben, ziel, name}],
   mehrere Farben teilen den Punkt senkrecht. */
export function punktejahr({ monate, punkte, heute, breite: B, hoehe, zurueck = 0, gescrollt }) {
  const X0 = B < 360 ? 46 : 60, RE = B < 360 ? 40 : 58, FUSS = 24;
  const z = Math.max(20, Math.min(40, (hoehe - FUSS) / 12)), H = z * monate.length;
  const dx = (B - X0 - RE) / 30, x = (tag) => X0 + (tag - 1) * dx, y = (i) => z * (i + 0.5);
  const mass = Math.min(z * 0.09, dx * 0.2);
  const g = svg('svg', { width: B, height: H, viewBox: `0 0 ${B} ${H}`, class: 'punktejahr', role: 'img', 'aria-label': 'Alle Läufe nach Monat und Tag' });
  monate.forEach((m, i) => {
    const jahr = Number(m.ab.slice(0, 4)), monat = Number(m.ab.slice(5, 7));
    g.append(svg('text', { class: 'monatsname' + (i === monate.length - 1 ? ' jetzt' : ''), x: 0, y: y(i) + 5 }, m.name));
    for (let t = 1; t <= new Date(jahr, monat, 0).getDate(); t++) {
      const tag = m.ab.slice(0, 8) + String(t).padStart(2, '0');
      g.append(svg('circle', { class: tag === heute ? 'heute' : 'tagespunkt', cx: x(t), cy: y(i), r: tag === heute ? Math.min(5, dx * 0.36) : tag > heute ? 1 : 1.8 }));
    }
    g.append(svg('text', { class: 'summe', x: B, y: y(i) + 5, 'text-anchor': 'end' }, (m.distanz / 1000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })));
  });
  const fuellung = (farben) => {
    if (farben.length === 1) return farben[0];
    const id = 'mix' + farben.join('').replace(/\W/g, '');
    if (!g.querySelector('#' + id)) g.append(svg('linearGradient', { id }, farben.flatMap((f, i) =>
      [i, i + 1].map((k) => svg('stop', { offset: k / farben.length, 'stop-color': f })))));
    return `url(#${id})`;
  };
  // Große zuerst, damit ein kürzerer Lauf am selben Tag sichtbar bleibt.
  for (const p of [...punkte].sort((a, b) => b.distanz - a.distanz)) {
    const i = monate.findIndex((m) => m.ab.slice(0, 7) === p.datum.slice(0, 7));
    if (i < 0) continue;
    const ort = { cx: x(Number(p.datum.slice(8, 10))), cy: y(i) };
    g.append(svg('a', { href: p.ziel, tabindex: -1 }, svg('title', null, p.name),
      svg('circle', { class: 'treffer', ...ort, r: Math.max(dx / 2, 9) }),
      svg('circle', { class: 'laufpunkt', ...ort, r: Math.min(z / 2, Math.max(2.5, Math.sqrt(p.distanz / 1000) * mass)), fill: fuellung(p.farben) })));
  }
  const fuss = svg('svg', { width: B, height: FUSS, viewBox: `0 0 ${B} ${FUSS}`, class: 'punktejahr', 'aria-hidden': 'true' },
    (B < 360 ? [1, 10, 20, 31] : [1, 5, 10, 15, 20, 25, 31]).map((t) => text('tagname', x(t), FUSS - 5, t + '.')),
    svg('text', { class: 'tagname', x: B, y: FUSS - 5, 'text-anchor': 'end' }, 'km'));
  const weit = (monate.length - 12) * z;
  // Abgerundet: Steht der Ausschnitt einen Bruchteil hinter dem Ende, bleibt der nächste Wisch zur Seite hier hängen.
  const oben = (n) => Math.max(0, Math.floor(weit - n * z));
  const fenster = el('div', { class: 'jahrfenster', tabindex: 0, role: 'group', 'aria-label': 'Dein Jahr, nach oben scrollen für ältere Monate',
    stil: { height: z * 12 + 'px' }, onscroll: () => gescrollt((weit - fenster.scrollTop) / z) }, g);
  // Nach dem Wischen auf ganzen Monaten stehen bleiben
  fenster.addEventListener('scrollend', () => {
    const ziel = oben(Math.round((weit - fenster.scrollTop) / z));
    if (Math.abs(ziel - fenster.scrollTop) > 1) fenster.scrollTo({ top: ziel, behavior: 'smooth' });
  });
  requestAnimationFrame(() => { fenster.scrollTop = oben(zurueck); });
  return [fenster, fuss];
}

/* punkte: [{x, y}], y darf null sein (Lücke). umgekehrt: kleiner Wert oben, z. B. beim Tempo */
export function linie({ titel, punkte, umgekehrt = false, achseY, achseX, ablesen, minSpanne }) {
  const B = 360, H = 170;
  const gueltig = punkte.map((p, i) => ({ ...p, i })).filter((p) => p.y !== null);
  if (gueltig.length < 2) return null;
  let min = Math.min(...gueltig.map((p) => p.y)), max = Math.max(...gueltig.map((p) => p.y));
  if (max - min < minSpanne) { const m = (min + max) / 2; min = m - minSpanne / 2; max = m + minSpanne / 2; }
  const rand = (max - min) * 0.08;
  min -= rand; max += rand;
  const x0 = punkte[0].x, x1 = punkte.at(-1).x;
  const px = (x) => LINKS + 6 + (x - x0) / (x1 - x0) * (B - LINKS - RECHTS - 12);
  const py = (y) => {
    const a = (y - min) / (max - min);
    return OBEN + (umgekehrt ? a : 1 - a) * (H - UNTEN - OBEN);
  };
  const g = svg('svg', { viewBox: `0 0 ${B} ${H}`, role: 'img', 'aria-label': titel });
  for (const f of [0.08, 0.5, 0.92]) {
    const w = min + (max - min) * f;
    g.append(svg('line', { class: 'gitter', x1: LINKS, x2: B - RECHTS, y1: py(w), y2: py(w) }),
      svg('text', { class: 'achse', x: LINKS - 6, y: py(w) + 3.5, 'text-anchor': 'end' }, achseY(w)));
  }
  for (const [x, text] of achseX) {
    g.append(svg('text', { class: 'achse', x: px(x), y: H - 7, 'text-anchor': 'middle' }, text));
  }
  let pfad = '', offen = false;
  for (const p of punkte) {
    if (p.y === null) { offen = false; continue; }
    pfad += `${offen ? 'L' : 'M'}${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`;
    offen = true;
  }
  const lot = svg('line', { class: 'lot', y1: OBEN, y2: H - UNTEN });
  const punkt = svg('circle', { class: 'punkt', r: 4.5 });
  g.append(svg('path', { class: 'linie', d: pfad }));
  if (gueltig.length <= 14) for (const p of gueltig) g.append(svg('circle', { class: 'marke', cx: px(p.x), cy: py(p.y), r: 3 }));
  g.append(lot, punkt);
  let r = null;
  const waehle = (p) => {
    lot.setAttribute('x1', px(p.x)); lot.setAttribute('x2', px(p.x));
    punkt.setAttribute('cx', px(p.x)); punkt.setAttribute('cy', py(p.y));
    r?.zeige(p.i);
  };
  const folge = (e) => {
    const k = g.getBoundingClientRect();
    const x = (e.clientX - k.left) / k.width * B;
    waehle(gueltig.reduce((a, b) => (Math.abs(px(b.x) - x) < Math.abs(px(a.x) - x) ? b : a)));
  };
  g.append(svg('rect', { class: 'treffer', x: 0, y: 0, width: B, height: H, onpointermove: folge, onpointerdown: folge }));
  const letzter = gueltig.at(-1);
  r = rahmen(titel, g, ablesen, letzter.i);
  waehle(letzter);
  return r.figur;
}

/* Punktwolke über der Zeit mit geglätteter Linie; kleine Werte (schnelles Tempo) stehen oben. Ältere Punkte erscheinen
   beim Wischen, die Skala links bleibt stehen. punkte: [{x, y, farbe, name}] und linie: [{x, y}] mit x in Tagen,
   y = null unterbricht die Linie; achseX: [[x, Text]]; proTag: Breite eines Tages; gewaehlt: hervorgehobener Punkt */
export function wolke({ titel, punkte, linie: verlauf, achseX, achseY, breite, hoehe: H, proTag, waehle, gewaehlt = -1 }) {
  const L = 46, O = 14, U = 28, RAND = 18;
  const x0 = punkte[0].x, werte = punkte.map((p) => p.y), sicht = breite - L;
  const min = Math.floor((Math.min(...werte) - 5) / 15) * 15, max = Math.ceil((Math.max(...werte) + 5) / 15) * 15;
  const lang = (punkte.at(-1).x - x0) * proTag + 2 * RAND, B = Math.max(sicht, lang);
  const px = (x) => B - lang + RAND + (x - x0) * proTag, py = (y) => O + (y - min) / (max - min) * (H - O - U);
  const g = svg('svg', { width: B, height: H, viewBox: `0 0 ${B} ${H}`, role: 'img', 'aria-label': titel });
  const skala = svg('svg', { class: 'skala', width: L, height: H, viewBox: `0 0 ${L} ${H}`, 'aria-hidden': 'true' });
  for (let y = min; y <= max; y += max - min > 90 ? 30 : 15) {
    g.append(svg('line', { class: 'gitter', x1: 0, x2: B, y1: py(y), y2: py(y) }));
    skala.append(svg('text', { class: 'achse', x: L - 8, y: py(y) + 4.5, 'text-anchor': 'end' }, achseY(y)));
  }
  for (const [x, name] of achseX) g.append(text('achse', px(x), H - 6, name));
  let offen = false;
  g.append(svg('path', { class: 'verlauf', d: verlauf.map((p) => {
    const teil = p.y === null ? '' : `${offen ? 'L' : 'M'}${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`;
    offen = p.y !== null;
    return teil;
  }).join('') }));
  const gruppen = punkte.map((p, i) => svg('g', { class: 'laufwahl' + (i === gewaehlt ? ' gewaehlt' : ''), onclick: () => {
    gruppen.forEach((a, j) => a.classList.toggle('gewaehlt', i === j));
    waehle(i);
  } }, svg('title', null, p.name), svg('circle', { class: 'treffer', cx: px(p.x), cy: py(p.y), r: 15 }), svg('circle', { class: 'ort', cx: px(p.x), cy: py(p.y), r: 6.5, fill: p.farbe })));
  g.append(...gruppen);
  return el('div', { class: 'wolke' }, skala, wischen(titel, g, gewaehlt < 0 ? Infinity : px(punkte[gewaehlt].x)));
}
