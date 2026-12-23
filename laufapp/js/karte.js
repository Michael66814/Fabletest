/* Zeichnet die Strecke. Der Kartenhintergrund kommt von OpenStreetMap und wird nur auf
   Wunsch geladen, weil dabei die Gegend des Laufs an deren Server übertragen wird. */
import { el, svg } from './ui.js';

const B = 360, H = 260, RAND = 22, KACHEL = 256;

export function strecke(spur, mitKarte) {
  const orte = [];
  spur.lat.forEach((lat, i) => { if (lat !== null) orte.push([lat, spur.lon[i]]); });
  if (orte.length < 2) return null;
  // Web-Mercator, Weltbreite = 1
  const welt = orte.map(([lat, lon]) => {
    const s = Math.sin(lat * Math.PI / 180);
    return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
  });
  let [x0, y0] = welt[0], [x1, y1] = welt[0];
  for (const [x, y] of welt) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const genau = Math.min(18, Math.log2(Math.min((B - 2 * RAND) / (x1 - x0 || 1e-9), (H - 2 * RAND) / (y1 - y0 || 1e-9)) / KACHEL));
  // Eine Stufe feiner laden, damit die Karte auf Handydisplays scharf ist.
  const z = Math.min(18, Math.floor(genau) + 1);
  const groesse = KACHEL * 2 ** genau;
  const links = (x0 + x1) / 2 * groesse - B / 2, oben = (y0 + y1) / 2 * groesse - H / 2;
  const g = svg('svg', { viewBox: `0 0 ${B} ${H}`, role: 'img', 'aria-label': 'Gelaufene Strecke' });
  if (mitKarte) {
    const k = groesse / 2 ** z;
    for (let i = Math.floor(links / k); i * k < links + B; i++) {
      for (let j = Math.max(0, Math.floor(oben / k)); j * k < oben + H && j < 2 ** z; j++) {
        g.append(svg('image', { href: `https://tile.openstreetmap.org/${z}/${i}/${j}.png`,
          x: i * k - links, y: j * k - oben, width: k + 0.3, height: k + 0.3 }));
      }
    }
  }
  const p = welt.map(([x, y]) => [(x * groesse - links).toFixed(1), (y * groesse - oben).toFixed(1)]);
  const d = 'M' + p.map((q) => q.join(' ')).join('L');
  g.append(svg('path', { class: 'weg-rand', d }), svg('path', { class: 'weg', d }),
    svg('circle', { class: 'ziel', cx: p.at(-1)[0], cy: p.at(-1)[1], r: 5 }),
    svg('circle', { class: 'start', cx: p[0][0], cy: p[0][1], r: 5 }));
  return el('div', { class: 'karte' + (mitKarte ? ' mit-karte' : '') }, g,
    mitKarte && el('a', { class: 'osm', href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' }, '© OpenStreetMap-Mitwirkende'));
}
