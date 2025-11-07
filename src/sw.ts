/// <reference lib="WebWorker" />
/* eslint-disable no-undef */
import { precacheAndRoute, createHandlerBoundToURL } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { StaleWhileRevalidate, CacheFirst, NetworkOnly } from 'workbox-strategies';
import { BackgroundSyncPlugin } from 'workbox-background-sync';

declare let self: ServiceWorkerGlobalScope & { __WB_MANIFEST: any };

precacheAndRoute(self.__WB_MANIFEST || []);

registerRoute(
  ({ request }) => ['document', 'script', 'style'].includes(request.destination),
  new StaleWhileRevalidate()
);

// SPA navigation fallback to index.html
const handler = createHandlerBoundToURL('/index.html');
const navRoute = new NavigationRoute(handler, { allowlist: [/^\/$/, /^\/absen/, /^\/nilai/, /^\/rpp/, /^\/rekap/] });
registerRoute(navRoute);

registerRoute(
  ({ url }) => url.pathname.startsWith('/api/master'),
  new CacheFirst({ cacheName: 'api-master' })
);

const bgSync = new BackgroundSyncPlugin('api-write-queue', { maxRetentionTime: 24 * 60 });
registerRoute(
  ({ url, request }) => url.pathname.startsWith('/api/write') && request.method !== 'GET',
  new NetworkOnly({ plugins: [bgSync] }),
  'POST'
);

self.addEventListener('sync', (e: any) => {
  // Custom outbox is handled in app via registerSyncAndOnline; Workbox handles its own queue
});
