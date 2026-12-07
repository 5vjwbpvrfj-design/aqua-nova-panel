/* Minimal service worker for installable iOS/iPadOS web app behavior.
   It intentionally does not cache pages, customer records, or Supabase data. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
