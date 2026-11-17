self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

// Navigation stays network-first. Sensitive ERP responses are never cached on the device.
self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CTV ERP ngoại tuyến</title><body style="font:16px system-ui;padding:32px;max-width:420px;margin:auto"><h1>Chưa có kết nối</h1><p>Kiểm tra mạng rồi mở lại CTV ERP. Dữ liệu nội bộ không được lưu ngoại tuyến trên thiết bị.</p><button style="padding:12px 18px" onclick="location.reload()">Thử lại</button></body></html>',
    {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )));
});

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  const route = typeof data.route === 'string' && data.route.startsWith('/') && !data.route.startsWith('//')
    ? data.route : '/home';
  event.waitUntil(self.registration.showNotification(data.title || 'CTV ERP', {
    body: data.body || 'Bạn có thông báo mới.',
    icon: '/favicon.ico',
    data: { route },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const route = event.notification.data?.route || '/home';
  const target = new URL(route, self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
    const client = clients.find(item => new URL(item.url).origin === target.origin);
    return client ? client.navigate(target.href).then(() => client.focus()) : self.clients.openWindow(target.href);
  }));
});
