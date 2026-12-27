/* global __LOCKEN_SHELL__ */
const { key, files } = __LOCKEN_SHELL__
self.addEventListener('install', event => {
  event.waitUntil(caches.open(key).then(cache => cache.addAll(files.map(file =>
    new Request(file, { cache:'reload', credentials:'omit', redirect:'error' })
  ))))
})
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(old => old.startsWith('locken-shell-') && old !== key)
    .map(old => caches.delete(old)))))
})
self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.search || request.headers.has('Authorization')) return
  const home = request.mode === 'navigate' && ['/', '/index.html'].includes(url.pathname)
  if (!home && !files.includes(url.pathname)) return
  // Serve the shell and its matching chunks together until the next worker activates.
  event.respondWith(caches.open(key).then(cache => cache.match(home ? '/index.html' : url.pathname))
    .then(hit => hit || fetch(request)))
})
