// DuoTech Beauty — service worker (app instalável + funciona com internet fraca)
const VERSAO = 'beauty-v1.31.1';
const BASE = [
  '/css/beauty.css', '/js/config.js', '/js/base.js',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/badge-96.png', '/icons/favicon.png', '/manifest.webmanifest'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Só arquivos do próprio site: tenta a internet primeiro, cai no cache se estiver sem sinal.
// Chamadas ao Supabase nunca passam pelo cache.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    // arquivos: cache 'no-cache' = sempre confere com o servidor (não usa cópia velha do navegador)
    fetch(e.request.mode === 'navigate' ? e.request : new Request(e.request, { cache: 'no-cache' }))
      .then(r => {
        // só guarda respostas boas do próprio site (nunca erros nem redirecionamentos)
        if (r.ok && r.type === 'basic') { const copia = r.clone(); caches.open(VERSAO).then(c => c.put(e.request, copia)); }
        return r;
      })
      .catch(() => caches.match(e.request))
  );
});

// Notificações (usadas a partir do Lote 3)
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch (err) { d = { titulo: 'DuoTech Beauty', corpo: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'DuoTech Beauty', {
    body: d.corpo || '', icon: '/icons/icon-192.png',
    // ícone pequeno da barra de status: o Android pinta de uma cor só, então precisa ser o desenho do logo com fundo transparente
    badge: '/icons/badge-96.png',
    data: { url: d.url || '/app/' }, vibrate: [120, 60, 120]
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  let url = (e.notification.data && e.notification.data.url) || '/app/';
  // só abre páginas do próprio site
  try { const u = new URL(url, self.location.origin); url = u.origin === self.location.origin ? u.pathname + u.search + u.hash : '/app/'; } catch (err) { url = '/app/'; }
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) { if (w.url.includes(url) && 'focus' in w) return w.focus(); }
    return clients.openWindow(url);
  }));
});
