/**
 * Service worker do Controle de gastos.
 *
 * Estratégia:
 * - Navegação (HTML): rede primeiro; offline cai no index.html em cache.
 * - Demais arquivos do mesmo app: cache primeiro com atualização em segundo plano.
 * - Todo o cache usa caminhos relativos, então funciona em subpasta (ex.: GitHub Pages).
 *
 * Ao publicar uma versão nova, troque CACHE_VERSION para limpar o cache antigo.
 */

const CACHE_VERSION = 'v2';
const CACHE_NAME = `controle-de-gastos-${CACHE_VERSION}`;
const CACHE_PREFIX = 'controle-de-gastos-';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/app.js',
  './js/model.js',
  './js/store.js',
  './js/platform.js',
  './js/icons.js',
  './assets/fonts/dm-sans-latin-wght-normal.woff2',
  './assets/fonts/fraunces-latin-full-normal.woff2',
  './assets/fonts/fraunces-latin-full-italic.woff2',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/favicon.svg',
];

const INDEX_URL = new URL('./index.html', self.registration.scope).href;
const NAVIGATION_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // cache: 'reload' ignora o cache HTTP para que a instalação pegue a versão nova.
      await cache.addAll(PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

function isCacheable(response) {
  return Boolean(response) && response.ok && response.type === 'basic';
}

async function putInCache(request, response) {
  if (!isCacheable(response)) return;
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  } catch {
    /* armazenamento cheio ou resposta opaca: seguir sem guardar */
  }
}

async function handleNavigation(request) {
  const cache = await caches.open(CACHE_NAME);
  const network = fetch(request).then(async (response) => {
    if (isCacheable(response)) {
      // Guarda sempre o index como chave canônica; a navegação pode ter hash/query.
      await cache.put(INDEX_URL, response.clone()).catch(() => {});
    }
    return response;
  });

  const fallback = async () => {
    const cached = (await cache.match(request, { ignoreSearch: true }))
      ?? (await cache.match(INDEX_URL))
      ?? (await cache.match(new URL('./', self.registration.scope).href));
    if (cached) return cached;
    return new Response(
      '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Sem conexão</title><body style="font-family:system-ui;padding:24px"><h1>Sem conexão</h1><p>Abra o app uma vez com internet para guardá-lo neste aparelho.</p></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
  };

  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve('timeout'), NAVIGATION_TIMEOUT_MS);
  });

  try {
    const result = await Promise.race([network, timeout]);
    if (result === 'timeout') {
      // A rede pode responder depois; deixamos o cache ser atualizado em segundo plano.
      network.catch(() => {});
      return await fallback();
    }
    return result;
  } catch {
    return await fallback();
  } finally {
    clearTimeout(timer);
  }
}

async function handleAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreSearch: true });

  const refresh = fetch(request)
    .then(async (response) => {
      if (isCacheable(response)) await cache.put(request, response.clone()).catch(() => {});
      return response;
    })
    .catch(() => null);

  if (cached) {
    // Atualiza em segundo plano; a resposta em cache mantém o app abrindo rápido.
    return cached;
  }

  const response = await refresh;
  if (response) return response;
  return new Response('', { status: 504, statusText: 'Offline' });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }

  // Só intercepta arquivos do próprio app; o resto segue direto para a rede.
  if (!url.href.startsWith(self.registration.scope)) return;

  event.respondWith(handleAsset(request));
});
