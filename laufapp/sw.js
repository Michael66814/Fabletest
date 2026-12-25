/* Hält die App offline bereit. Sie startet immer aus dem eigenen Lager, eine neue Fassung wird im Hintergrund geholt. */
// Kennung aus dem Inhalt aller Dateien. Ändert sie sich, holt sich die App die neue Fassung; `npm test` prüft sie.
const LAGER = 'laufbuch-7bda58';
const DATEIEN = [
  './', 'css/app.css', 'css/designs.css', ...['morgen', 'nacht', 'abend', 'winter', 'kueste', 'wald'].map((n) => `css/szene-${n}.svg`), 'fonts/schibsted-grotesk.woff2', 'manifest.webmanifest', 'icons/icon.svg',
  'icons/morgen-192.png', 'icons/morgen-512.png', 'icons/morgen-voll-192.png', 'icons/morgen-voll-512.png',
  ...['app', 'charts', 'csv', 'db', 'design', 'fit', 'format', 'import', 'karte', 'plan', 'planpost', 'stats', 'ui', 'zip'].map((n) => `js/${n}.js`)
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(LAGER).then((lager) => Promise.all(DATEIEN.map(async (d) => {
    // Die Kennung in der Adresse umgeht Zwischenspeicher im Netz, in denen noch die alte Datei liegen kann.
    const a = await fetch(`${d}?${LAGER}`, { cache: 'no-cache' });
    if (!a.ok) throw new Error(`${d}: ${a.status}`);
    await lager.put(d, new Response(await a.blob(), { headers: { 'Content-Type': a.headers.get('Content-Type') } }));
  }))).then(() => self.skipWaiting(), async (f) => { await caches.delete(LAGER); throw f; })); // unvollständig: Die alte Fassung bleibt.
});

self.addEventListener('activate', (e) => {
  // Nur eigene alte Stände löschen: Unter derselben Adresse können weitere Apps liegen.
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('laufbuch-') && n !== LAGER).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

/* Was nicht im Lager liegt, zum Beispiel plan/plan.json, kommt immer frisch aus dem Netz. */
async function antworte(anfrage) {
  const lager = await caches.open(LAGER), start = anfrage.mode === 'navigate' && anfrage.url.split(/[?#]/)[0].endsWith('/index.html');
  return await lager.match(start ? './' : anfrage, { ignoreSearch: true }) || fetch(anfrage);
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(antworte(e.request));
});
