// NENNO KIN Service Worker v20261229x
self.addEventListener('install', event => {
  self.skipWaiting();
  console.log('Service Worker instalado');
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.map(k => caches.delete(k))))
      .then(() => clients.claim())
  );
  console.log('Service Worker activado');
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' }).catch(() => caches.match(event.request))
    );
    return;
  }
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});


// Background Sync para verificación de alarmas
self.addEventListener('sync', event => {
  if (event.tag === 'alarm-check') {
    event.waitUntil(checkAlarmsInBackground());
  }
});

async function checkAlarmsInBackground() {
  console.log('🔄 Verificando alarmas en segundo plano');

  // Obtener medicamentos del almacenamiento
  const clientsList = await clients.matchAll();
  for (const client of clientsList) {
    client.postMessage({ type: 'CHECK_ALARMS' });
  }
}

// Notificaciones push reales (iOS 16.4+ y navegadores modernos)
self.addEventListener('push', event => {
  console.log('Push recibido:', event);

  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : 'Hora de medicación' };
  }

  const options = {
    body: data.body || 'Es hora de tu medicación',
    icon: './assets/neno-icon.png',
    badge: './assets/neno-icon.png',
    vibrate: [250, 120, 250, 120, 400],
    tag: 'mediclock-alarm-' + (data.time || 'now'),
    requireInteraction: true,
    renotify: true,
    silent: false,
    data: {
      time: data.time || '',
      meds: data.meds || []
    }
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'NENNO KIN', options)
  );
});

// Al tocar la notificación en pantalla bloqueada, abre MediClock mostrando la foto y sonando
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const payload = event.notification.data || {};
  const alarmParam = encodeURIComponent(JSON.stringify({
    time: payload.time || '',
    meds: payload.meds || []
  }));
  const targetUrl = './index.html?alarm=' + alarmParam;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'OPEN_ALARM_FROM_PUSH',
            time: payload.time || '',
            meds: payload.meds || []
          });
          return client.focus();
        }
      }
      return clients.openWindow(targetUrl);
    })
  );
});

// Manejo de mensajes desde la app
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'TRIGGER_ALARM') {
    const meds = event.data.meds || [];
    const count = meds.length;
    let body = event.data.body || 'Hora de medicación';
    if (count > 0) {
      body = `Tomar: ${meds.map(m => m.nombre).join(', ')}`;
    }

    const vibrationPattern = [500, 100, 500, 100, 500, 100, 1000, 200, 1000, 200, 500, 100, 500, 100, 500];

    event.waitUntil(
      self.registration.showNotification(event.data.title || 'ALARMA NENNO KIN', {
        body: body,
        icon: './assets/neno-icon.png',
        badge: './assets/neno-icon.png',
        vibrate: vibrationPattern,
        tag: 'mediclock-alarm-urgent',
        requireInteraction: true,
        renotify: true,
        data: event.data,
        actions: [
          { action: 'take', title: 'MARCAR COMO TOMADO' },
          { action: 'close', title: 'Cerrar Alerta' }
        ]
      })
    );
  }
});

