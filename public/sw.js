/* eslint-disable no-undef */
const CACHE_NAME = 'club-connect-v2';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/wce-logo.png',
  '/wce-campus.png',
  '/manifest.json'
];

// Initialize Firebase compat messaging inside the Service Worker
try {
  importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-messaging-compat.js');

  firebase.initializeApp({
    apiKey: "AIzaSyDJp1dIa3MxnFgtUTet0mGz4UToyL2pBps",
    authDomain: "club-connect-app-a5c51.firebaseapp.com",
    projectId: "club-connect-app-a5c51",
    storageBucket: "club-connect-app-a5c51.firebasestorage.app",
    messagingSenderId: "507618298940",
    appId: "1:507618298940:web:b715906390c2aa6ab54739"
  });

  const messaging = firebase.messaging();
  messaging.onBackgroundMessage((payload) => {
    console.log('[sw.js] Firebase background message received:', payload);
    const title = payload.notification?.title || payload.data?.title || 'Club Connect';
    const options = {
      body: payload.notification?.body || payload.data?.body || 'You have a new update from Club Connect.',
      icon: '/wce-logo.png',
      badge: '/wce-logo.png',
      tag: payload.data?.notificationId || 'club-connect-alert',
      renotify: true,
      data: {
        url: payload.data?.url || '/'
      }
    };
    return self.registration.showNotification(title, options);
  });
} catch (e) {
  console.warn('[sw.js] Firebase compat initialization notice:', e);
}

// Native Web Push event listener (guarantees delivery on iOS Safari APNs Web Push)
self.addEventListener('push', (event) => {
  let title = 'Club Connect';
  let options = {
    body: 'You have a new update from Club Connect.',
    icon: '/wce-logo.png',
    badge: '/wce-logo.png',
    data: { url: '/' }
  };

  if (event.data) {
    try {
      const payload = event.data.json();
      title = payload.notification?.title || payload.title || title;
      options.body = payload.notification?.body || payload.body || options.body;
      options.data = { url: payload.data?.url || payload.url || '/' };
      if (payload.data?.notificationId || payload.notificationId) {
        options.tag = payload.data?.notificationId || payload.notificationId;
        options.renotify = true;
      }
    } catch {
      options.body = event.data.text() || options.body;
    }
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

// Click listener to focus existing app window or open a new one
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const urlToOpen = event.notification.data?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});

// Cache installation & cleanup
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) return caches.delete(key);
        })
      )
    )
  );
  self.clients.claim();
});

// Fetch caching
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || event.request.url.includes('/api/')) {
    return;
  }
  event.respondWith(
    fetch(event.request)
      .then((response) => response)
      .catch(() => caches.match(event.request))
  );
});
