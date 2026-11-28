import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function fnv1aHex(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Generates `/sw.js` at build time with the exact list of hashed JS/CSS/Worker
 * chunks so a single visit precaches 100% of Eligram for offline play, while
 * keeping HTML navigation network-first so new deployments appear immediately.
 */
function offlinePrecacheSwPlugin(): Plugin {
  return {
    name: 'eligram-offline-precache-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assetUrls = Object.keys(bundle)
        .filter((f) => f.endsWith('.js') || f.endsWith('.css'))
        .sort()
        .map((f) => `/${f}`);

      const precacheUrls = [
        '/',
        '/index.html',
        '/manifest.json',
        '/icon.svg',
        ...assetUrls,
      ];
      const versionHash = fnv1aHex(precacheUrls.join('|'));
      const cacheName = `eligram-${versionHash}`;

      const swSource = `const CACHE_NAME = ${JSON.stringify(cacheName)};
const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)};

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' }))
        )
      )
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  // Never intercept cross-origin API calls (such as Supabase REST / RPC) or sw.js itself
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/sw.js') return;

  // Immutable hashed Vite chunks (/assets/*): Cache-first for 0ms online & offline loads
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(event.request).then(
        (cached) =>
          cached ||
          fetch(event.request).then((res) => {
            if (res && res.status === 200 && res.type === 'basic') {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
            }
            return res;
          })
      )
    );
    return;
  }

  // HTML navigations & root metadata: Network-first so deploys show up immediately,
  // falling back to cached app shell when offline!
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, clone);
            if (event.request.mode === 'navigate') {
              cache.put('/index.html', res.clone());
            }
          });
        }
        return res;
      })
      .catch(async () => {
        const direct = await caches.match(event.request);
        if (direct) return direct;
        if (event.request.mode === 'navigate') {
          return (
            (await caches.match('/index.html')) || (await caches.match('/'))
          );
        }
        return Response.error();
      })
  );
});
`;

      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: swSource,
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), offlinePrecacheSwPlugin()],
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('@supabase')) return 'vendor-supabase';
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (
              id.includes('/react/') ||
              id.includes('/react-dom/') ||
              id.includes('/scheduler/')
            ) {
              return 'vendor-react';
            }
          }
        },
      },
    },
  },
});
