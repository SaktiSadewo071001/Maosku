// Versi mengikuti nama aset build. Jangan pernah mencegat permintaan API atau origin lain.
const cacheName = 'maosku-shell-' + new URL(self.location).searchParams.get('v')
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const assets = await (await fetch('/shell.json', {cache:'no-store'})).json()
    const cache = await caches.open(cacheName)
    await cache.addAll(['/', '/book.svg','/manifest.webmanifest','/icon-192.png','/icon-512.png',...assets])
    await self.skipWaiting()
  })())
})
self.addEventListener('activate', event => event.waitUntil((async()=>{
  for (const name of await caches.keys()) {
    if (name.startsWith('maosku-shell-') && name !== cacheName) await caches.delete(name)
  }
  await self.clients.claim()
})()))
self.addEventListener('fetch', event => {
  const {request} = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith(fetch(request).catch(() => caches.match('/')))
  } else if (url.pathname.startsWith('/assets/') || ['/book.svg','/manifest.webmanifest','/icon-192.png','/icon-512.png'].includes(url.pathname)) {
    event.respondWith(caches.match(request).then(response => response || fetch(request)))
  }
})
