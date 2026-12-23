/* Diagramme als SVG. Antippen oder Überfahren zeigt den genauen Wert in der Zeile darüber. */
import { el, svg } from './ui.js';

const LINKS = 34, RECHTS = 6, OBEN = 10, UNTEN = 22;

function schritte(max, ziel = 4) {
  const roh = max / ziel;
  const p = 10 ** Math.floor(Math.log10(roh));
  const s = [1, 2, 2.5, 5, 10].map((f) => f * p).find((f) => f >= roh);
  return s;
}

function rahmen(titel, inhalt, ablesen, start) {
  const zeile = el('p', { class: 'ablesen', 'aria-live': 'polite' });
  const zeige = (i) => {
    const [wert, was] = ablesen(i);
    zeile.replaceChildren(el('strong', null, wert), ' ', was);
  };
  zeige(start);
  return { zeige, figur: el('figure', { class: 'diagramm' }, el('figcaption', null, titel), zeile, inhalt) };
}

export function saeulen({ titel, werte, beschriftung, ablesen, tabelle, breite: B = 360, hoehe: H = 170 }) {
  const max = Math.max(...werte);
  const schritt = schritte(max || 1);
  const oben = Math.ceil((max || 1) / schritt) * schritt;
  const y = (w) => H - UNTEN - w / oben * (H - UNTEN - OBEN);
  const spalte = (B - LINKS - RECHTS) / werte.length;
  const dicke = Math.min(22, spalte - 4);
  const g = svg('svg', { viewBox: `0 0 ${B} ${H}`, role: 'img', 'aria-label': titel });
  for (let w = 0; w <= oben + schritt / 2; w += schritt) {
    g.append(svg('line', { class: 'gitter', x1: LINKS, x2: B - RECHTS, y1: y(w), y2: y(w) }),
      svg('text', { class: 'achse', x: LINKS - 6, y: y(w) + 3.5, 'text-anchor': 'end' }, w.toLocaleString('de-DE')));
  }
  const balken = [];
  let r = null;
  const waehle = (i) => {
    balken.forEach((b, j) => b.classList.toggle('gewaehlt', i === j));
    r?.zeige(i);
  };
  werte.forEach((w, i) => {
    const mitte = LINKS + spalte * (i + 0.5), h = H - UNTEN - y(w), k = Math.min(4, h, dicke / 2);
    const x = mitte - dicke / 2, u = H - UNTEN;
    const b = svg('path', { class: 'balken', d: h > 0
      ? `M${x} ${u}V${u - h + k}Q${x} ${u - h} ${x + k} ${u - h}H${x + dicke - k}Q${x + dicke} ${u - h} ${x + dicke} ${u - h + k}V${u}Z` : '' });
    balken.push(b);
    g.append(b, beschriftung(i) && svg('text', { class: 'achse', x: Math.min(mitte, B - 19), y: H - 7, 'text-anchor': 'middle' }, beschriftung(i)) || '',
      svg('rect', { class: 'treffer', x: LINKS + spalte * i, y: 0, width: spalte, height: H,
        onpointerenter: () => waehle(i), onclick: () => waehle(i) }));
  });
  r = rahmen(titel, g, ablesen, werte.length - 1);
  waehle(werte.length - 1);
  r.figur.append(el('details', null, el('summary', null, 'Als Tabelle'),
    el('table', null, werte.map((_, i) => el('tr', null, tabelle(i).map((z, j) => el(j ? 'td' : 'th', j ? null : { scope: 'row' }, z)))))));
  return r.figur;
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
