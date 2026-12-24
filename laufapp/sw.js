/* Hält die App offline bereit. Mit Netz wird immer zuerst die aktuelle Fassung geladen. */
// Kennung aus dem Inhalt aller Dateien. Ändert sie sich, holt sich die App die neue Fassung; `npm test` prüft sie.
const LAGER = 'laufbuch-fed5d9';
const DATEIEN = [
  './', 'css/app.css', 'css/huegel.svg', 'fonts/schibsted-grotesk.woff2', 'manifest.webmanifest', 'icons/icon.svg',
  'icons/morgen-192.png', 'icons/morgen-512.png', 'icons/morgen-voll-192.png', 'icons/morgen-voll-512.png',
  ...['app', 'charts', 'csv', 'db', 'fit', 'format', 'import', 'karte', 'plan', 'planpost', 'stats', 'ui', 'zip'].map((n) => `js/${n}.js`)
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(LAGER).then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // Nur eigene alte Stände löschen: Unter derselben Adresse können weitere Apps liegen.
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('laufbuch-') && n !== LAGER).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

async function antworte(anfrage) {
  const lager = await caches.open(LAGER);
  const netz = fetch(anfrage, { cache: 'no-cache' }).then(async (a) => {
    if (a.ok) await lager.put(anfrage, a.clone());
    return a;
  });
  const gemerkt = await lager.match(anfrage, { ignoreSearch: true });
  if (!gemerkt) return netz;
  const geduld = new Promise((fertig) => setTimeout(() => fertig(gemerkt), 3000));
  return Promise.race([netz.then((a) => (a.ok ? a : gemerkt), () => gemerkt), geduld]);
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(antworte(e.request));
});
