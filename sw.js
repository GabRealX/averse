/* sw.js — fait fonctionner le site hors-ligne, et reçoit les partages (share_target).
   [!] À chaque modification d'un fichier, change le numéro de version ci-dessous
   (averse-v14 -> averse-v18…) pour que les visiteurs reçoivent la nouvelle version.
   Ce nom est la seule source de la version affichée (Signaler / infos techniques) : ne pas la recopier ailleurs.
   Tous les chemins sont RELATIFS à ce fichier : le site marche aussi dans un sous-dossier
   (ex. https://toi.github.io/averse/ sur GitHub Pages). */
const CACHE = 'averse-v37';
const SHARE = 'averse-share';          // contenu partagé en attente (lu puis vidé par app.js)
/* OCR (v4) : Tesseract.js pèse ~11 Mo (moteur wasm + langues). Il n'est PAS dans ASSETS : sinon chaque visiteur
   téléchargerait 11 Mo à l'installation, même sans jamais utiliser l'OCR, et à chaque nouvelle version du site.
   Il est mis en cache à la PREMIÈRE utilisation de l'outil, dans un cache à part qui survit aux mises à jour
   (ces fichiers ne changent jamais : il faut juste changer OCR_CACHE si on remplace Tesseract). */
const OCR_CACHE = 'averse-ocr-1';
const OCR_DIR = new URL('./js/vendor/tesseract/', self.location).href;
/* IA locale (v7) : Transformers.js (~0,9 Mo) n'est chargé qu'à l'activation de la « recherche par le sens ».
   Même principe que l'OCR : cache à part, rempli à la première utilisation. Le worker y range aussi le moteur
   WebAssembly (21 Mo, vérifié SHA-384) ; le modèle est dans « transformers-cache » (géré par Transformers.js). */
const AI_CACHE = 'averse-ai-1';
const AI_DIR = new URL('./js/vendor/transformers/', self.location).href;
/* v15 : KaTeX, pdf-lib et qrcode (~1,1 Mo) ne sont plus dans le précache initial.
   Ils sont mis en cache à la première utilisation, comme l'OCR, et survivent aux mises à jour du site. */
const VENDOR_CACHE = 'averse-vendor-1';
const KATEX_DIR = new URL('./js/vendor/katex/', self.location).href;
function isLazyVendor(url) {
  return url.startsWith(KATEX_DIR) || /\/js\/vendor\/(pdf-lib\.min\.js|qrcode\.js)$/.test(url);
}
const ASSETS = [
  './', './index.html', './notes.html', './share.html', './manifest.json', './icon.svg',
  './icons/icon.svg', './icons/maskable.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-192.png', './icons/maskable-512.png',
  './css/fonts.css', './css/base.css', './css/home.css', './css/tools.css', './css/app.css', './css/ui.css', './css/notes.css', './css/share.css', './css/doux.css', './js/settings.js',   /* v32 */
  './css/fit.css', './js/fit.js',   /* v33 : petits écrans */
  './css/drawer.css', './js/drawer.js',   /* v36 : tiroir Contenu */
  './js/core.js', './js/wco.js', './js/attach.js', './js/notes-att.js', './js/conflict.js', './js/photo.js', './js/data.js', './js/rain.js', './js/app.js', './js/detect.js', './js/panel.js', './js/notes.js',
  './js/keys.js', './js/pwa.js', './js/ctxmenu.js', './js/backup.js', './js/math.js',
  './js/notes-graph.js', './js/notes-page.js', './js/vault.js', './js/cloud.js', './js/sync.js', './js/split.js',   // v5 : graphe ; v14 : séparateurs
  './js/theme.js', './js/eggs.js', './js/ai-mark.js', './js/ai.js', './js/ai-bar.js', './js/ai-notes.js', './js/ai-worker.js', './css/ai.css',   // v7
  './js/accent.js', './js/search.js', './js/storage.js', './js/md-import.js', './js/templates.js', './js/notes-tpl.js', './js/md.js', './js/share.js', './js/share-view.js', './js/notes-share.js', './js/draw.js', './js/feedback.js',   // v6
  './js/tools/base.js', './js/tools/image.js', './js/tools/editeur.js', './js/tools/pdf.js', './js/tools/reseau.js',
  './js/tools/electronique.js', './js/circuit-core.js', './css/circuit.css', './js/tools/circuit.js', './js/tools/esp32.js', './js/tools/dev.js', './js/tools/encodage.js', './js/tools/carnet.js', './js/tools/texte.js', './js/tools/memo.js',
  './js/tools/sauvegarde.js', './js/tools/ocr.js', './js/tools/transcrire.js', './js/asr-worker.js',
  './fonts/jbm-latin.woff2', './fonts/jbm-latin-ext.woff2', './fonts/bsd-latin.woff2', './fonts/bsd-latin-ext.woff2'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => {
    /* 1re installation : on prend la main tout de suite. Une mise à jour attend le bandeau « Recharger ». */
    if (!self.registration.active) return self.skipWaiting();
  }));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      // seulement NOS anciens caches (averse-…) : sur GitHub Pages, l'origine (toi.github.io) est partagée
      // avec tes autres projets, on ne touche pas à leurs caches.
      .then(keys => Promise.all(keys.filter(k => k.startsWith('averse-') && k !== CACHE && k !== SHARE && k !== OCR_CACHE && k !== AI_CACHE && k !== VENDOR_CACHE)
        .map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* « Partager vers AVERSE » (manifest share_target) : le système envoie un POST multipart sur ./share-target.
   On range titre / texte / lien / fichiers dans le cache SHARE, puis on redirige vers notes.html?share=1 (v10 ; avant : index.html)
   (app.js lit, vide le cache et ouvre le bon outil). Rien ne quitte l'appareil. */
async function receiveShare(req) {
  const home = new URL('./notes.html', self.registration.scope);   // v10 : un partage devient une NOTE (notes-share.js)
  try {
    const form = await req.formData();
    const c = await caches.open(SHARE);
    for (const k of await c.keys()) await c.delete(k);
    const str = k => { const v = form.get(k); return typeof v === 'string' ? v.slice(0, 100000) : ''; };
    const files = form.getAll('files').filter(f => f && typeof f !== 'string').slice(0, 20);
    for (let i = 0; i < files.length; i++) {
      await c.put('./__share/' + i, new Response(files[i], { headers: {
        'content-type': files[i].type || 'application/octet-stream', 'x-name': encodeURIComponent(files[i].name || 'fichier') } }));
    }
    await c.put('./__share/meta', new Response(JSON.stringify({ title: str('title'), text: str('text'), url: str('url'), files: files.length, t: Date.now() }),
      { headers: { 'content-type': 'application/json' } }));
    home.search = '?share=1';
  } catch (err) { home.search = '?share=0'; }
  return Response.redirect(home.href, 303);
}

/* Pages HTML : réseau d'abord (nouvelle version tout de suite), cache si hors-ligne.
   Le reste : cache d'abord, mis à jour en arrière-plan. Les polices Google sont gardées aussi. */
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  const inScope = req.url.startsWith(self.registration.scope);
  if (req.method === 'POST' && inScope && /\/share-target\/?$/.test(url.pathname)) {
    e.respondWith(receiveShare(req));
    return;
  }
  if (req.method !== 'GET') return;
  const isFont = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (url.origin !== self.location.origin && !isFont) return;
  // v5 : jamais de cache pour une requête authentifiée ou « no-store » (API de synchro : toujours le réseau)
  if (req.headers.has('authorization') || req.cache === 'no-store') return;

  if (req.url.startsWith(AI_DIR)) {                // IA locale : idem OCR
    e.respondWith(caches.open(AI_CACHE).then(c => c.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res && res.status === 200) c.put(req.url.split('?')[0], res.clone());
      return res;
    }))));
    return;
  }
  if (req.url.startsWith(OCR_DIR)) {               // OCR : cache d'abord, rempli à la première utilisation
    e.respondWith(caches.open(OCR_CACHE).then(c => c.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res && res.status === 200) c.put(req.url.split('?')[0], res.clone());
      return res;
    }))));
    return;
  }
  if (isLazyVendor(req.url)) {                     // v15 : KaTeX / pdf-lib / qrcode, seulement à l'usage
    e.respondWith(caches.open(VENDOR_CACHE).then(c => c.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res && res.status === 200) c.put(req.url.split('?')[0], res.clone());
      return res;
    }))));
    return;
  }

  const isHTML = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  if (isHTML) {
    const key = url.origin + url.pathname;          // index.html?share=1 et index.html : la même page en cache
    e.respondWith(
      fetch(req).then(res => {
        if (res && res.status === 200) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
        return res;
      }).catch(() => caches.match(key, { ignoreSearch: true }).then(c => c || caches.match('./index.html')))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(cached => {
      const network = fetch(req).then(res => {
        if (res && (res.status === 200 || (isFont && res.type === 'opaque'))) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});

/* La page (feedback.js) demande le nom du cache pour afficher la vraie version, sans copie figée. */
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'averse-cache' && e.source) {
    e.source.postMessage({ type: 'averse-cache', cache: CACHE });
  }
  if (e.data === 'SKIP_WAITING' || (e.data && e.data.type === 'SKIP_WAITING')) {
    self.skipWaiting();
  }
});
