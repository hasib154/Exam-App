const SHARE_CACHE_NAME = 'prostuti-share-inbox-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Intercept Web Share Target POSTs from Samsung Notes or other external note apps
  if (url.pathname === '/share-target' && event.request.method === 'POST') {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const title = String(formData.get('title') || '').slice(0, 180);
          const text = String(formData.get('text') || '').slice(0, 58000);
          const sharedUrl = String(formData.get('url') || '').slice(0, 1000);
          const rawFiles = formData.getAll('files');
          const files = rawFiles.filter((entry) => entry && typeof entry !== 'string');

          const cache = await caches.open(SHARE_CACHE_NAME);
          // Clear previous unprocessed share payloads
          const existingKeys = await cache.keys();
          await Promise.all(existingKeys.map((k) => cache.delete(k)));

          const fileMeta = [];
          for (let i = 0; i < Math.min(files.length, 5); i++) {
            const file = files[i];
            if (file.size > 15 * 1024 * 1024) continue;
            const cachePath = `/__shared_file_${i}`;
            const headers = new Headers({
              'Content-Type': file.type || 'application/octet-stream',
              'X-File-Name': encodeURIComponent(file.name || `shared_note_${i + 1}`),
              'X-File-Size': String(file.size || 0),
            });
            await cache.put(cachePath, new Response(file, { headers }));
            fileMeta.push({
              cachePath,
              name: file.name || `shared_note_${i + 1}`,
              type: file.type || 'application/octet-stream',
              size: file.size || 0,
            });
          }

          await cache.put(
            '/__shared_meta.json',
            new Response(
              JSON.stringify({
                title,
                text,
                url: sharedUrl,
                files: fileMeta,
                receivedAt: Date.now(),
              }),
              { headers: { 'Content-Type': 'application/json' } },
            ),
          );
        } catch (err) {
          console.error('[Prostuti SW] Share target error:', err);
        }
        return Response.redirect('/?shared_import=1', 303);
      })(),
    );
    return;
  }
});
