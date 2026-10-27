// DuoTech Beauty — service worker (app instalável + funciona com internet fraca)
/*
 * PARA QUE SERVE ESTE ARQUIVO
 * ---------------------------
 * Um "service worker" é um pequeno programa que o navegador instala e deixa
 * rodando "por trás" do site, mesmo com a aba fechada. Ele fica no meio do
 * caminho entre o app e a internet, como uma recepcionista que atende os
 * pedidos de arquivos. Ele NÃO mexe na tela (não tem acesso ao HTML).
 *
 * Ele serve para 3 coisas aqui:
 * 1. Deixar o DuoTech Beauty "instalável" no celular (como um app de verdade).
 * 2. Guardar cópias dos arquivos (o "cache") para o app abrir mesmo com a
 *    internet fraca ou caindo.
 * 3. Mostrar notificações (push) e abrir o app quando a pessoa toca nelas.
 *
 * Quem registra (instala) este arquivo: o js/base.js, com
 * navigator.serviceWorker.register('/sw.js'). Ele precisa ficar na RAIZ do
 * site para poder "cuidar" de todas as páginas (/app, /studio, /entrar...).
 *
 * Conceitos que você aprende aqui:
 * - self: dentro de um service worker, "self" é o próprio service worker
 *   (equivale ao "window" das páginas normais).
 * - addEventListener('evento', função): "quando acontecer X, rode isto".
 *   Os eventos aqui são: install, activate, fetch, push e notificationclick.
 * - Promise e .then(): uma Promise é uma "promessa de resultado futuro"
 *   (ex.: baixar um arquivo leva tempo). .then(...) diz o que fazer quando
 *   o resultado chegar, e .catch(...) o que fazer se der erro.
 * - e.waitUntil(promessa): pede ao navegador "não me desligue até isto
 *   terminar".
 * - Cache Storage (caches): um "armário" onde guardamos cópias de arquivos.
 */

// VERSAO: o nome da "gaveta" de cache. REGRA IMPORTANTE: toda vez que o sistema
// é publicado com mudanças, este número sobe (1.40 -> 1.41...). Como o arquivo
// sw.js mudou, o navegador percebe que existe um service worker novo, instala,
// e o evento 'activate' joga fora a gaveta antiga. É assim que as clientes
// recebem a versão nova sem precisar limpar nada no celular.
const VERSAO = 'beauty-v1.52';
// BASE: arquivos essenciais guardados logo na instalação (estilo, config,
// funções base, ícones e o manifesto, que é a "carteira de identidade" do app).
const BASE = [
  '/css/beauty.css', '/js/config.js', '/js/base.js',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/badge-96.png', '/icons/favicon.png', '/manifest.webmanifest'
];

// INSTALL: acontece uma vez, quando o navegador baixa um sw.js novo.
// Abre a gaveta com o nome da VERSAO, guarda os arquivos da BASE e chama
// skipWaiting(): "não espere as abas antigas fecharem, assuma já". Sem isso,
// a versão nova só valeria depois de a pessoa fechar o app por completo.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});

// ACTIVATE: acontece quando a versão nova assume o comando.
// caches.keys() lista todas as gavetas; filtramos as que NÃO são a VERSAO
// atual e apagamos (Promise.all = "faça todas essas exclusões e me avise
// quando TODAS terminarem"). clients.claim() faz o service worker novo passar
// a cuidar das abas já abertas. Isso dispara o 'controllerchange' que o
// js/base.js escuta para recarregar a página uma vez com a versão nova.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Só arquivos do próprio site: tenta a internet primeiro, cai no cache se estiver sem sinal.
// Chamadas ao Supabase nunca passam pelo cache.
// FETCH: acontece a CADA arquivo que o app pede (página, CSS, imagem, script).
// Estratégia "internet primeiro, cache como reserva" (network first):
// - com internet, a pessoa sempre recebe o arquivo mais novo;
// - sem internet, recebe a última cópia guardada, e o app ainda abre.
// Por que não "cache primeiro"? Porque aí a profissional poderia ficar dias
// vendo uma versão velha do sistema depois de uma atualização.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Ignora (deixa o navegador resolver sozinho) tudo que não for leitura (GET)
  // ou que for de outro endereço, como o Supabase. Dados de agenda e clientes
  // nunca podem vir de uma cópia velha guardada!
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // respondWith: "eu mesmo vou entregar a resposta deste pedido".
  e.respondWith(
    // arquivos: cache 'no-cache' = sempre confere com o servidor (não usa cópia velha do navegador)
    fetch(e.request.mode === 'navigate' ? e.request : new Request(e.request, { cache: 'no-cache' }))
      .then(r => {
        // só guarda respostas boas do próprio site (nunca erros nem redirecionamentos)
        if (r.ok && r.type === 'basic') { const copia = r.clone(); caches.open(VERSAO).then(c => c.put(e.request, copia)); }
        return r;
      })
      // .catch: a internet falhou, então procura a cópia guardada no cache.
      .catch(() => caches.match(e.request))
  );
});

// Notificações (usadas a partir do Lote 3)
// PUSH: chega uma notificação enviada pelo servidor (ex.: "Novo agendamento
// da Maria às 14h"). Funciona até com o app fechado.
self.addEventListener('push', (e) => {
  let d = {};
  // try/catch: "tente ler a mensagem como JSON (objeto com titulo, corpo, url);
  // se não der, use o texto puro". Assim um formato inesperado não quebra nada.
  try { d = e.data.json(); } catch (err) { d = { titulo: 'DuoTech Beauty', corpo: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'DuoTech Beauty', {
    body: d.corpo || '', icon: '/icons/icon-192.png',
    // ícone pequeno da barra de status: o Android pinta de uma cor só, então precisa ser o desenho do logo com fundo transparente
    badge: '/icons/badge-96.png',
    data: { url: d.url || '/app/' }, vibrate: [120, 60, 120]
  }));
});

// NOTIFICATIONCLICK: a pessoa tocou na notificação.
// Fecha o balãozinho e abre a página indicada em data.url (padrão: /app/).
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  let url = (e.notification.data && e.notification.data.url) || '/app/';
  // só abre páginas do próprio site
  try { const u = new URL(url, self.location.origin); url = u.origin === self.location.origin ? u.pathname + u.search + u.hash : '/app/'; } catch (err) { url = '/app/'; }
  // Se o app já estiver aberto em alguma aba/janela nessa página, só traz para
  // frente (focus). Senão, abre uma janela nova. Evita abrir o app duplicado.
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) { if (w.url.includes(url) && 'focus' in w) return w.focus(); }
    return clients.openWindow(url);
  }));
});
